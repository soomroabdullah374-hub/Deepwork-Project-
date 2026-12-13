"""Phone calls. Twilio calls these URLs when someone rings the DeepWork number.

  POST /api/voice/incoming     a call comes in: answer with Fin (ConversationRelay) or, if Fin is paused, put it through
  WS   /api/voice/relay        the live conversation: caller's words in, Fin's words out
  POST /api/voice/after        the conversation ended: transfer to a person, take a message or hang up
  POST /api/voice/dial-done    the transfer finished (answered or not)
  POST /api/voice/voicemail    a voicemail was recorded
  POST /api/voice/recording    the recording of a call Fin answered is ready
  POST /api/voice/status       call status updates for the calls the server placed (alerts, call backs)
  POST /api/voice/busy-callback/answer   a caller who found every line busy picked up Fin's call back
  POST /api/voice/busy-callback/status   how that call back ended (ring again later, or hand it to a person)
  POST /api/voice/test-call/status   the Settings test call was answered or ended
  POST /api/voice/test-call/key      the owner pressed a key on the Settings test call

Every POST is checked against the X-Twilio-Signature header. Set PUBLIC_API_URL to the https address Twilio uses.
"""
import asyncio
import json
import logging
from html import escape
from urllib.parse import parse_qsl

from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import Response

from .. import db
from ..config import get_settings
from ..services import agent_setup, busy_line, callbacks, fin_voice, phone, settings_store
from ..services import email as mail
from ..timefmt import hhmm, now

log = logging.getLogger("deepwork.voice")
router = APIRouter(prefix="/api/voice", tags=["voice"])


def twiml(body: str) -> Response:
    return Response(content='<?xml version="1.0" encoding="UTF-8"?>' + body, media_type="application/xml")


async def signed_form(request: Request) -> dict:
    """The POSTed form, after checking that Twilio sent it."""
    s = get_settings()
    if not s.voice_enabled:
        raise HTTPException(503, "Phone calls are not set up")
    raw = (await request.body()).decode()
    params = dict(parse_qsl(raw, keep_blank_values=True))
    url = s.public_api_url.rstrip("/") + request.url.path + (("?" + request.url.query) if request.url.query else "")
    if not phone.valid_signature(url, params, request.headers.get("X-Twilio-Signature", "")):
        log.warning("voice: bad signature on %s", request.url.path)
        raise HTTPException(403, "Bad signature")
    return params


def _say(text: str) -> str:
    return f'<Say language="{escape(get_settings().voice_language)}">{escape(text)}</Say>'


def _voicemail(caller: str) -> str:
    cb = escape(phone.public_url("/api/voice/voicemail", {"from": caller}))
    return (_say("Sorry, nobody can take your call right now. Please leave your name, number and a short message after the tone, "
                 "and we will call you back within one working day.")
            + f'<Record maxLength="120" playBeep="true" timeout="5" recordingStatusCallback="{cb}" '
              f'recordingStatusCallbackMethod="POST"/>' + _say("Thank you. Goodbye.") + "<Hangup/>")


def _ws_url() -> str:
    base = get_settings().public_api_url.rstrip("/")
    if base.startswith("https://"):
        return "wss://" + base[len("https://"):] + "/api/voice/relay"
    return "ws://" + base.removeprefix("http://") + "/api/voice/relay"


def _known_name(number: str) -> str | None:
    digits = "".join(ch for ch in number if ch.isdigit())[-10:]
    if len(digits) < 10:
        return None
    row = db.one_row("""SELECT customer_name FROM orders WHERE right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 10) = %s
                        ORDER BY created_at DESC LIMIT 1""", (digits,))
    return row["customer_name"] if row else None


@router.post("/incoming")
async def incoming(request: Request):
    p = await signed_form(request)
    s = get_settings()
    sid, caller = p.get("CallSid", ""), p.get("From", "") or "Unknown"
    await asyncio.to_thread(fin_voice.close_stale_calls)
    agent = await asyncio.to_thread(settings_store.get, "agent")
    if await asyncio.to_thread(fin_voice.is_paused) or not s.llm_enabled:
        # Fin is paused (or has no AI key): put the call through to the owner, else take a message
        if s.owner_phone and s.twilio_phone_number:
            dial_done = escape(phone.public_url("/api/voice/dial-done", {"vm": "1", "from": caller}))
            return twiml(f'<Response>{_say("Thanks for calling DeepWork. Putting you through now.")}'
                         f'<Dial timeout="25" callerId="{escape(s.twilio_phone_number)}" action="{dial_done}">{escape(s.owner_phone)}</Dial>'
                         f'</Response>')
        return twiml(f"<Response>{_voicemail(caller)}</Response>")

    greeting = agent.get("greeting") or "Thanks for calling DeepWork. I'm Fin, an automated assistant, and this call may be recorded. How can I help you today?"
    name = await asyncio.to_thread(_known_name, caller)

    def _answer() -> tuple[str | None, bool]:
        """The call's record, or None when every line is busy (and whether Fin can ring the caller back)."""
        with db.tx() as c:
            existing = c.execute("SELECT ref FROM calls WHERE provider_sid = %s", (sid,)).fetchone()
            if existing:   # Twilio asked again about the same call
                return existing["ref"], False
            if not busy_line.line_free(c):
                return None, busy_line.queue(c, caller, name, sid)
            busy_line.got_through(c, caller)
            return fin_voice.open_call(c, sid=sid, caller=caller, name=name, greeting=greeting, agent=agent), False

    ref, promised = await asyncio.to_thread(_answer)
    if ref is None:
        return twiml(f"<Response>{_say(busy_line.BUSY_MESSAGE if promised else busy_line.BUSY_WITHHELD)}<Hangup/></Response>")
    return _relay(ref, greeting, agent)


def _relay(ref: str, greeting: str, agent: dict) -> Response:
    """Fin takes the call: the recording starts (if RECORD_CALLS is on), then the ConversationRelay session."""
    s = get_settings()
    after = escape(phone.public_url("/api/voice/after", {"ref": ref}))
    voice = agent_setup.voice_string(agent, s)  # the style and speaking speed chosen on the Agent screen
    voice_attr = f' voice="{escape(voice)}"' if voice else ""
    record = ""
    if s.record_calls:
        rec_cb = escape(phone.public_url("/api/voice/recording", {"ref": ref}))
        record = f'<Start><Recording recordingStatusCallback="{rec_cb}" recordingStatusCallbackEvent="completed" trim="do-not-trim"/></Start>'
    return twiml(
        f'<Response>{record}<Connect action="{after}">'
        f'<ConversationRelay url="{escape(_ws_url())}" welcomeGreeting="{escape(greeting)}" language="{escape(s.voice_language)}" '
        f'ttsProvider="{escape(s.voice_tts_provider)}"{voice_attr} interruptible="any" dtmfDetection="true">'
        f'<Parameter name="ref" value="{escape(ref)}"/>'
        f'</ConversationRelay></Connect></Response>')


@router.post("/busy-callback/answer")
async def busy_callback_answer(request: Request, cb: int = 0):
    """Someone picked up Fin's call back (services/busy_line.py) and Fin takes the call. A voicemail gets a short
    message instead; Twilio's status update then counts that try as not answered."""
    p = await signed_form(request)
    answered_by = p.get("AnsweredBy", "")
    if answered_by.startswith("machine_end"):
        return twiml(f"<Response>{_say(busy_line.VOICEMAIL)}<Hangup/></Response>")
    if answered_by in ("fax", "machine_start"):
        return twiml("<Response><Hangup/></Response>")
    agent = await asyncio.to_thread(settings_store.get, "agent")
    ref = await asyncio.to_thread(busy_line.connect, cb, p.get("CallSid", ""), agent)
    if not ref:   # not the call back that is ringing (answered already, or handed to a person)
        return twiml("<Response><Hangup/></Response>")
    return _relay(ref, busy_line.GREETING, agent)


@router.post("/busy-callback/status")
async def busy_callback_status(request: Request, cb: int = 0):
    """How Fin's call back ended. One that never reached Fin is tried again later, or handed to a person."""
    p = await signed_form(request)
    status = p.get("CallStatus", "")
    if status in ("completed", "busy", "no-answer", "failed", "canceled"):
        await asyncio.to_thread(busy_line.ended, cb, p.get("CallSid", ""), status)
        await asyncio.to_thread(mail.send_pending)
    return Response(status_code=204)


@router.websocket("/relay")
async def relay(ws: WebSocket):
    """Twilio opens this socket once per call. Only a call answered by /incoming (a live call row with Twilio's call id) is served."""
    await ws.accept()
    session: fin_voice.CallSession | None = None
    tasks: set[asyncio.Task] = set()
    silence = Silence()
    try:
        while True:
            msg = json.loads(await ws.receive_text())
            kind = msg.get("type")
            if kind == "setup":
                if not get_settings().voice_enabled:
                    break
                session = await fin_voice.start(ws, msg)
                if session is None:
                    break
                silence.start(session, tasks)
            elif session is None:
                continue
            elif kind == "prompt":
                if msg.get("last", True) is False:
                    continue  # partial speech; wait for the end of the sentence
                silence.heard()
                t = asyncio.create_task(session.on_prompt(str(msg.get("voicePrompt", ""))[:2000]))
                tasks.add(t)
                t.add_done_callback(tasks.discard)
            elif kind == "interrupt":
                silence.heard()
                session.on_interrupt(str(msg.get("utteranceUntilInterrupt", ""))[:500])
            elif kind == "dtmf":
                silence.heard()
                t = asyncio.create_task(session.on_dtmf(str(msg.get("digit", ""))))
                tasks.add(t)
                t.add_done_callback(tasks.discard)
            elif kind == "error":
                log.warning("relay error on %s: %s", session.ref, str(msg.get("description", ""))[:200])
    except WebSocketDisconnect:
        pass
    except Exception:
        log.exception("relay failed")
    finally:
        silence.stop()
        if tasks:
            await asyncio.wait(tasks, timeout=20)
        if session:
            await session.finish()
        try:
            await ws.close()
        except RuntimeError:
            pass


class Silence:
    """Rule E9: no clear speech for a while. Ask once if the caller is still there; the second time, end the call politely."""

    def __init__(self):
        self.task: asyncio.Task | None = None
        self.last = 0.0
        self.strikes = 0

    def start(self, session: "fin_voice.CallSession", tasks: set) -> None:
        rule = next((r for r in session.agent.get("rules", []) if r.get("code") == "E9"), None)
        limit = float(rule["value"]) if rule and isinstance(rule.get("value"), (int, float)) else 10.0
        self.last = asyncio.get_running_loop().time()
        self.task = asyncio.create_task(self._watch(session, limit + 6.0))  # + time for the greeting or reply to play

    def heard(self) -> None:
        self.last = asyncio.get_running_loop().time()
        self.strikes = 0

    async def _watch(self, session, limit: float) -> None:
        loop = asyncio.get_running_loop()
        while not session.finished:
            await asyncio.sleep(1)
            if session.busy or session.lock.locked():
                self.last = loop.time()  # count from the end of Fin's reply
                continue
            if loop.time() - self.last < limit:
                continue
            self.strikes += 1
            self.last = loop.time()
            if self.strikes == 1:
                await session.send("Are you still there?", last=True)
                session.line("a", "Are you still there?")
            else:
                bye = "I can't hear you, so I'll end the call now. Please call back any time. Goodbye."
                await session.send(bye, last=True)
                session.line("a", bye)
                await session.save_live()
                await asyncio.sleep(6)
                await session.ws.send_text(json.dumps({"type": "end", "handoffData": json.dumps({"action": "hangup"})}))
                return

    def stop(self) -> None:
        if self.task:
            self.task.cancel()


_background: set[asyncio.Task] = set()


def _later(fn, *args, delay: float = 15.0) -> None:
    async def run():
        await asyncio.sleep(delay)
        try:
            await asyncio.to_thread(fn, *args)
        except Exception:
            log.exception("voice: background job failed")
    t = asyncio.create_task(run())
    _background.add(t)
    t.add_done_callback(_background.discard)


@router.post("/after")
async def after(request: Request, ref: str = ""):
    """The <Connect> ended: Fin asked for a transfer, the call should end, or the socket dropped."""
    p = await signed_form(request)
    s = get_settings()
    try:
        data = json.loads(p.get("HandoffData") or "{}")
    except ValueError:
        data = {}
    if not isinstance(data, dict):
        data = {}
    call = await asyncio.to_thread(db.one_row, "SELECT ref, status, provider_sid, caller_phone FROM calls WHERE ref = %s", (ref,)) if ref else None
    if call and call["status"] == "live" and p.get("CallSid") == call["provider_sid"]:
        _later(fin_voice.finalize, ref)  # normally the closing socket does this first; this catches a socket that never opened
    if data.get("action") == "transfer" and s.owner_phone and s.twilio_phone_number:
        esc = str(data.get("esc", ""))[:20]
        done = escape(phone.public_url("/api/voice/dial-done", {"ref": ref, "esc": esc}))
        return twiml(f'<Response><Dial timeout="25" callerId="{escape(s.twilio_phone_number)}" action="{done}">'
                     f'{escape(s.owner_phone)}</Dial></Response>')
    if data.get("action") == "voicemail":
        # the caller's number from the call record: on Fin's call back (busy_line.py) "From" is the studio's own number
        return twiml(f"<Response>{_voicemail((call or {}).get('caller_phone') or p.get('From', ''))}</Response>")
    if p.get("SessionStatus") == "failed" or p.get("ErrorCode"):
        log.warning("call %s: relay ended with %s %s", ref, p.get("SessionStatus"), p.get("ErrorCode"))
        return twiml(f"<Response>{_say('Sorry, something went wrong on our side. Please call back in a few minutes.')}<Hangup/></Response>")
    return twiml("<Response><Hangup/></Response>")


@router.post("/dial-done")
async def dial_done(request: Request, ref: str = "", esc: str = "", vm: str = ""):
    """The owner's phone rang. If nobody answered, promise a call back (or take a message when Fin was off)."""
    p = await signed_form(request)
    answered = p.get("DialCallStatus") == "completed"
    caller = request.query_params.get("from", "") or p.get("From", "")
    if esc:
        def _mark() -> None:
            with db.tx() as c:
                row = c.execute("SELECT * FROM escalations WHERE ref = %s FOR UPDATE", (esc,)).fetchone()
                if not row:
                    return
                data = row["data"] if isinstance(row["data"], dict) else {}
                tl = list(data.get("timeline", []))
                if answered:
                    tl.append(["Answered by the team", "The call was put through", hhmm(now()), "M5 12l5 5L20 7"])
                    c.execute("UPDATE escalations SET answered = true, status = 'taken', data = %s WHERE id = %s",
                              (db.jsonb({**data, "timeline": tl}), row["id"]))
                else:
                    tl.append(["Callback promised", "Nobody answered the transfer", hhmm(now()), "M12 6v6l4 2"])
                    c.execute("UPDATE escalations SET callback_promised = true, data = %s WHERE id = %s",
                              (db.jsonb({**data, "timeline": tl}), row["id"]))
        await asyncio.to_thread(_mark)
    if answered:
        return twiml("<Response><Hangup/></Response>")
    if vm:
        return twiml(f"<Response>{_voicemail(caller)}</Response>")
    return twiml(f"<Response>{_say('Sorry, nobody could answer right now. Someone from the team will call you back within one working day. Goodbye.')}"
                 f"<Hangup/></Response>")


@router.post("/voicemail")
async def voicemail(request: Request):
    """A recording is ready: put it in the inbox as a call back request."""
    p = await signed_form(request)
    if p.get("RecordingStatus", "completed") != "completed":
        return Response(status_code=204)
    caller = request.query_params.get("from", "") or "Unknown number"
    url = p.get("RecordingUrl", "")
    secs = int(p.get("RecordingDuration", "0") or 0)

    def _save() -> None:
        with db.tx() as c:
            if url and c.execute("SELECT 1 FROM inbox_messages WHERE data->>'recording' = %s", (url,)).fetchone():
                return
            body = f"Left a voicemail ({secs} seconds). Play it here, then call back."
            c.execute("""INSERT INTO inbox_messages (kind, name, phone, contact, body, facts, replies, data)
                         VALUES ('Call back', %s, %s, %s, %s, %s, %s, %s)""",
                      ("Voicemail from " + caller, caller, caller, body,
                       db.jsonb([["About", "Voicemail"], ["Length", f"{secs} s"], ["Booked by", "Phone line, after hours"]]),
                       db.jsonb([f"Hi, this is {settings_store.owner_first_name(c)} from DeepWork returning your call. When is a good time to talk?"]),
                       db.jsonb({"ini": "VM", "call": True, "recording": url + ".mp3" if url else ""})))
            mail.callback_email(c, "Voicemail", caller, "as soon as you can", "Voicemail left on the phone line")
    await asyncio.to_thread(_save)
    mail.send_pending()
    return Response(status_code=204)


@router.post("/sms")
async def sms(request: Request):
    """A text to the studio's number (set this URL as the number's Messaging webhook). Callers answer their call-back
    reminder this way ("To change the time, reply to this text"); every text lands in the inbox for a person."""
    p = await signed_form(request)
    number, text = p.get("From", ""), (p.get("Body") or "").strip()
    if number and text:
        await asyncio.to_thread(callbacks.reply_by_text, number, text)
        await asyncio.to_thread(mail.send_pending)
    return twiml("<Response/>")


@router.post("/recording")
async def recording(request: Request, ref: str = ""):
    """The recording of a call Fin answered is ready. It stays with Twilio; the dashboard plays it through the API."""
    p = await signed_form(request)
    url = p.get("RecordingUrl", "")
    if p.get("RecordingStatus") != "completed" or not ref or not url.startswith("https://api.twilio.com/"):
        return Response(status_code=204)
    rec = {"sid": p.get("RecordingSid", ""), "url": url, "secs": int(p.get("RecordingDuration", "0") or 0)}
    await asyncio.to_thread(db.run, "UPDATE calls SET analysis = analysis || %s WHERE ref = %s",
                            (db.jsonb({"recording": rec}), ref))
    return Response(status_code=204)


@router.post("/status")
async def status(request: Request):
    """Status updates for calls the server placed (owner alerts and ring-and-connect). Logged only."""
    p = await signed_form(request)
    log.info("outbound call %s: %s", p.get("CallSid", "")[:40], p.get("CallStatus", ""))
    return Response(status_code=204)


# ---------------------------------------------------------------- Settings > Phone line > Send a test call

FAILED = {"busy": "The line was busy.", "no-answer": "Nobody answered.", "failed": "The call could not be connected.",
          "canceled": "The call was cancelled.", "completed": "The call ended before 1 was pressed."}


def _move_test(sid: str, to: str, why: str = "", only_from: tuple = ("ringing", "answer")) -> None:
    """Move the test call on to its next state, if this update is about the test call still in progress."""
    with db.tx() as c:
        t = settings_store.get("phone_test", c)
        if not t or t.get("sid") != sid or t.get("state") not in only_from:
            return
        t.update({"state": to, "why": why, "at": now().isoformat()})
        settings_store.put("phone_test", t, "Phone line", c)


@router.post("/test-call/status")
async def test_call_status(request: Request):
    p = await signed_form(request)
    sid, st = p.get("CallSid", ""), p.get("CallStatus", "")
    if st == "in-progress":
        await asyncio.to_thread(_move_test, sid, "answer", "", ("ringing",))
    elif st in FAILED:
        await asyncio.to_thread(_move_test, sid, "failed", FAILED[st])
    return Response(status_code=204)


@router.post("/test-call/key")
async def test_call_key(request: Request):
    p = await signed_form(request)
    if p.get("Digits") == "1":
        await asyncio.to_thread(_move_test, p.get("CallSid", ""), "verified")
        return twiml("<Response>" + _say("Thank you. Hand-overs will ring this phone. Goodbye.") + "<Hangup/></Response>")
    await asyncio.to_thread(_move_test, p.get("CallSid", ""), "failed", "A key other than 1 was pressed.")
    return twiml("<Response>" + _say("That was not 1, so the test did not pass. Try again from the dashboard. Goodbye.") + "<Hangup/></Response>")
