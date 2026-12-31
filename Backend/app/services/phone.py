"""Twilio over its REST API: texts and calls to the owner, transferring a live call, and checking webhook signatures.

Everything here is optional. Without TWILIO_* settings the functions return False and nothing is sent.
"""
import base64
import hashlib
import hmac
import logging
import re
import threading
from html import escape
from urllib.parse import urlencode

import httpx

from .. import db
from ..config import get_settings
from . import settings_store

log = logging.getLogger("deepwork.phone")
RECORDING_DAYS = 90     # "Keeps recordings for 90 days, then deletes them."
API = "https://api.twilio.com/2010-04-01/Accounts/{sid}/{path}.json"


def _post(path: str, data: dict) -> dict | None:
    s = get_settings()
    if not s.voice_enabled:
        return None
    try:
        r = httpx.post(API.format(sid=s.twilio_account_sid, path=path), data=data, timeout=15,
                       auth=(s.twilio_account_sid, s.twilio_auth_token))
    except httpx.HTTPError as e:
        log.warning("Twilio %s failed: %s", path, e.__class__.__name__)
        return None
    if r.status_code >= 300:
        try:
            msg = r.json().get("message", r.text[:200])
        except ValueError:
            msg = r.text[:200]
        log.warning("Twilio %s returned %s: %s", path, r.status_code, msg)
        return None
    return r.json()


def fetch_recording(url: str) -> bytes | None:
    """The audio of a call recording (MP3). Twilio asks for the account's credentials to hand it over."""
    s = get_settings()
    if not (s.voice_enabled and url.startswith("https://api.twilio.com/")):
        return None
    try:
        r = httpx.get(url.removesuffix(".json") + ".mp3", timeout=30, follow_redirects=True,
                      auth=(s.twilio_account_sid, s.twilio_auth_token))
    except httpx.HTTPError as e:
        log.warning("twilio recording fetch failed: %s", type(e).__name__)
        return None
    if r.status_code != 200:
        log.warning("twilio recording fetch: HTTP %s", r.status_code)
        return None
    return r.content


def delete_recording(url: str) -> bool:
    s = get_settings()
    r = httpx.delete(url.removesuffix(".json") + ".json", timeout=15, auth=(s.twilio_account_sid, s.twilio_auth_token))
    if r.status_code in (204, 404):     # 404: somebody deleted it at Twilio already
        return True
    log.warning("twilio recording delete: HTTP %s", r.status_code)
    return False


def prune_recordings() -> int:
    """Delete the recordings of phone calls after 90 days: first at Twilio, which keeps them, then the note of where they
    were. What can't be deleted today is tried again tomorrow."""
    if not get_settings().voice_enabled:
        return 0
    n = 0
    for r in db.all_rows("""SELECT ref, analysis->'recording'->>'url' AS url FROM calls
                            WHERE analysis->'recording'->>'url' LIKE 'https://api.twilio.com/%%' AND started_at < now() - make_interval(days => %s)
                            ORDER BY started_at LIMIT 500""", (RECORDING_DAYS,)):
        try:
            if delete_recording(r["url"]):
                n += db.run("UPDATE calls SET analysis = analysis - 'recording' WHERE ref = %s", (r["ref"],))
        except httpx.HTTPError as e:
            log.warning("twilio recording delete failed: %s", type(e).__name__)
            break
    return n


def say_twiml(text: str) -> str:
    s = get_settings()
    return f'<Response><Say language="{escape(s.voice_language)}">{escape(text)}</Say></Response>'


def to_e164(raw: str) -> str:
    """A number as people type it, in the form Twilio dials: "0300 123 4567" -> "+923001234567" (the studio's
    country, PHONE_COUNTRY_CODE), "+44 20 7946 0000" and "0044 20 7946 0000" -> "+442079460000"."""
    text = (raw or "").strip()
    digits = re.sub(r"\D", "", text)
    if not digits:
        return ""
    if text.startswith("+"):
        return "+" + digits
    if digits.startswith("00"):
        return "+" + digits[2:]
    cc = get_settings().phone_country_code.strip().lstrip("+") or "92"
    if digits.startswith("0"):
        return "+" + cc + digits[1:]
    if digits.startswith(cc) and len(digits) > 10:
        return "+" + digits
    return "+" + cc + digits


def sms_enabled() -> bool:
    s = get_settings()
    return s.voice_enabled and bool(s.twilio_phone_number)


def send_sms(to: str, body: str) -> bool:
    s = get_settings()
    to = to_e164(to)
    if not (s.voice_enabled and s.twilio_phone_number and to):
        return False
    return _post("Messages", {"To": to, "From": s.twilio_phone_number, "Body": body[:1500]}) is not None


def place_call(to: str, twiml: str, status_url: str | None = None) -> str | None:
    """Ring a phone and play TwiML. Returns the call id. With status_url, Twilio reports when it is answered and ends."""
    s = get_settings()
    to = to_e164(to)
    if not (s.voice_enabled and s.twilio_phone_number and to):
        return None
    data = {"To": to, "From": s.twilio_phone_number, "Twiml": twiml}
    if status_url:
        data |= {"StatusCallback": status_url, "StatusCallbackMethod": "POST", "StatusCallbackEvent": ["answered", "completed"]}
    r = _post("Calls", data)
    return r.get("sid") if r else None


def place_call_url(to: str, url: str, status_url: str | None = None, ring_seconds: int = 25,
                   voicemail_check: bool = False) -> str | None:
    """Ring a phone; when someone picks up, Twilio asks `url` what to do. Returns the call id. The status URL hears
    how the call ended. With voicemail_check, Twilio tells `url` whether a person or a voicemail answered (AnsweredBy),
    after the voicemail's beep, so a message can be left there."""
    s = get_settings()
    to = to_e164(to)
    if not (s.voice_enabled and s.twilio_phone_number and to):
        return None
    data = {"To": to, "From": s.twilio_phone_number, "Url": url, "Method": "POST", "Timeout": str(ring_seconds)}
    if voicemail_check:
        data["MachineDetection"] = "DetectMessageEnd"
    if status_url:
        data |= {"StatusCallback": status_url, "StatusCallbackMethod": "POST", "StatusCallbackEvent": "completed"}
    r = _post("Calls", data)
    return r.get("sid") if r else None


def test_call_twiml() -> str:
    """Settings > Phone line > Send a test call: the owner presses 1 to show that hand-overs reach them."""
    s = get_settings()
    lang, key = escape(s.voice_language), escape(public_url("/api/voice/test-call/key"))
    ask = "This is a test call from DeepWork. Press 1 to confirm that hand-overs reach you."
    return (f'<Response><Gather numDigits="1" timeout="8" action="{key}" method="POST"><Say language="{lang}">{escape(ask)}</Say></Gather>'
            f'<Gather numDigits="1" timeout="6" action="{key}" method="POST"><Say language="{lang}">Press 1 now.</Say></Gather>'
            f'<Say language="{lang}">No key was pressed. Goodbye.</Say><Hangup/></Response>')


def redirect_call(call_sid: str, twiml: str) -> bool:
    """Replace what a live call is doing, for example to transfer it to the owner."""
    return _post(f"Calls/{call_sid}", {"Twiml": twiml}) is not None


def transfer_twiml(intro: str = "Connecting you to a person now. Please hold.") -> str:
    s = get_settings()
    return (f'<Response><Say language="{escape(s.voice_language)}">{escape(intro)}</Say>'
            f'<Dial timeout="25" callerId="{escape(s.twilio_phone_number)}">{escape(s.owner_phone)}</Dial>'
            f'<Say language="{escape(s.voice_language)}">Sorry, nobody could answer. We will call you back within one working day.</Say></Response>')


def alert(kind: str, text: str) -> None:
    """Text and/or ring the owner, as chosen in Settings > Alerts. Runs in the background."""
    s = get_settings()
    if not s.phone_alerts_enabled:
        return
    want_text = settings_store.alert_on(kind, 1)
    want_call = settings_store.alert_on(kind, 2)
    if not (want_text or want_call):
        return

    def run():
        if want_text:
            send_sms(s.owner_phone, "DeepWork: " + text)
        if want_call:
            place_call(s.owner_phone, say_twiml("This is DeepWork. " + text + " Open the dashboard for details."))

    threading.Thread(target=run, daemon=True).start()


def valid_signature(url: str, params: dict, signature: str) -> bool:
    """Check X-Twilio-Signature: base64(HMAC-SHA1(auth token, url + sorted params))."""
    token = get_settings().twilio_auth_token
    if not (token and signature):
        return False
    data = url + "".join(k + str(params[k]) for k in sorted(params))
    digest = base64.b64encode(hmac.new(token.encode(), data.encode(), hashlib.sha1).digest()).decode()
    return hmac.compare_digest(digest, signature)


def public_url(path: str, query: dict | None = None) -> str:
    base = get_settings().public_api_url.rstrip("/")
    return base + path + ("?" + urlencode(query) if query else "")
