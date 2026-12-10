"""Twilio over its REST API: texts and calls to the owner, transferring a live call, and checking webhook signatures.

Everything here is optional. Without TWILIO_* settings the functions return False and nothing is sent.
"""
import base64
import hashlib
import hmac
import logging
import threading
from html import escape
from urllib.parse import urlencode

import httpx

from ..config import get_settings
from . import settings_store

log = logging.getLogger("deepwork.phone")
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


def say_twiml(text: str) -> str:
    s = get_settings()
    return f'<Response><Say language="{escape(s.voice_language)}">{escape(text)}</Say></Response>'


def send_sms(to: str, body: str) -> bool:
    s = get_settings()
    if not (s.voice_enabled and s.twilio_phone_number and to):
        return False
    return _post("Messages", {"To": to, "From": s.twilio_phone_number, "Body": body[:1500]}) is not None


def place_call(to: str, twiml: str) -> str | None:
    """Ring a phone and play TwiML. Returns the call id."""
    s = get_settings()
    if not (s.voice_enabled and s.twilio_phone_number and to):
        return None
    r = _post("Calls", {"To": to, "From": s.twilio_phone_number, "Twiml": twiml})
    return r.get("sid") if r else None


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
