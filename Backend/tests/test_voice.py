"""The phone agent, with Twilio and Claude replaced by fakes."""
import asyncio
import base64
import hashlib
import hmac
import json
from types import SimpleNamespace as NS
from urllib.parse import urlencode

import pytest

from app import db
from app.services import assistant, fin_voice, orders


# ---------------------------------------------------------------- fakes

def block(kind, **kw):
    return NS(type=kind, **kw)


class FakeStream:
    def __init__(self, message):
        self.message = message

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False

    def __aiter__(self):
        async def gen():
            for b in self.message.content:
                if b.type == "text":
                    for word in b.text.split(" "):
                        yield NS(type="text", text=word + " ")
                elif b.type == "tool_use":
                    yield NS(type="content_block_start", content_block=b)
        return gen()

    async def get_final_message(self):
        return self.message


class FakeClaude:
    """Plays back a list of assistant messages, one per request, and keeps every request."""

    def __init__(self, replies):
        self.replies = list(replies)
        self.requests = []
        self.beta = NS(messages=NS(stream=self.stream))

    def stream(self, **kw):
        self.requests.append(json.loads(json.dumps(kw["messages"], default=lambda o: o.__dict__)))
        return FakeStream(self.replies.pop(0))


class FakeSocket:
    def __init__(self):
        self.sent = []

    async def send_text(self, text):
        self.sent.append(json.loads(text))


def new_call(sid="CA_test_1", phone="+92 302 555 4696"):
    n = db.one_row("SELECT nextval('call_ref_seq') AS n")["n"]
    ref = f"c_{n:04d}"
    db.run("""INSERT INTO calls (ref, provider_sid, status, caller_phone, transcript) VALUES (%s, %s, 'live', %s, %s)""",
           (ref, sid, phone, db.jsonb([["00:00", "a", "Thanks for calling DeepWork."]])))
    return db.one_row("SELECT * FROM calls WHERE ref = %s", (ref,))


def session(monkeypatch, replies, sid):
    fake = FakeClaude(replies)
    monkeypatch.setattr(assistant, "client", lambda: fake)
    ws = FakeSocket()
    s = fin_voice.CallSession(ws, new_call(sid), {"rules": [{"code": "E3", "value": None}, {"code": "E8", "value": 5000}]})
    return s, ws, fake


def spoken(ws):
    return "".join(m["token"] for m in ws.sent if m["type"] == "text").strip()


@pytest.fixture(autouse=True)
def lines_free():
    """Each test starts with every phone line free: calls earlier tests left open would count as lines in use, and the
    sixth caller hears that every line is busy (services/busy_line.py)."""
    db.run("UPDATE calls SET status = 'ended', ended_at = now() WHERE status = 'live'")
    db.run("UPDATE busy_callbacks SET status = 'cancelled' WHERE status IN ('waiting', 'calling')")


# ---------------------------------------------------------------- tests

def test_order_taken_on_a_call(client, monkeypatch, settings):
    settings.anthropic_api_key = ""  # the summary at the end uses the plain fallback
    order_input = {"customer_name": "Sana Malik", "phone": "this number", "email": "sana@example.com",
                   "service_codes": ["WEB-001"], "business": "Malik Studio", "notes": "Wants it next week"}
    replies = [
        NS(stop_reason="end_turn", content=[block("text", text="One Landing Page, four hundred and fifty dollars. Shall I place this order?")]),
        NS(stop_reason="tool_use", content=[block("tool_use", id="tu_1", name="confirm_order", input=order_input)]),
        NS(stop_reason="end_turn", content=[block("text", text="Done. Your reference is ready.")]),
    ]
    s, ws, fake = session(monkeypatch, replies, "CA_order")

    async def run():
        await s.on_prompt("I want a landing page please, I'm Sana Malik.")
        await s.on_prompt("Yes, go ahead.")
        await s.finish()
    asyncio.run(run())

    assert s.order_number and s.order_number.startswith("DW-")
    o = db.one_row("SELECT * FROM orders WHERE number = %s", (s.order_number,))
    assert o["source"] == "Phone" and o["call_ref"] == s.ref and o["phone"] == "+92 302 555 4696"
    # every utterance ends with last=True, the filler is spoken while the tool runs
    assert [m for m in ws.sent if m.get("last")], ws.sent
    assert "One moment while I place that." in spoken(ws)
    # the tool result went back to Claude in the next request
    last_req = fake.requests[-1]
    assert last_req[-1]["role"] == "user" and last_req[-1]["content"][0]["type"] == "tool_result"
    # the first request carried the studio clock as a system message after the caller's words
    first = fake.requests[0]
    assert first[0]["role"] == "user" and first[1]["role"] == "system" and "Studio clock" in first[1]["content"]
    call = db.one_row("SELECT * FROM calls WHERE ref = %s", (s.ref,))
    assert call["status"] == "ended" and call["outcome"] == "Order taken" and call["order_number"] == s.order_number
    assert any(t[1] == "t" and t[2].startswith("confirm_order") for t in call["transcript"])


def test_invalid_tool_input_is_sent_back_as_an_error(client, monkeypatch):
    replies = [
        NS(stop_reason="tool_use", content=[block("tool_use", id="tu_1", name="check_order", input={"order_number": 42})]),
        NS(stop_reason="end_turn", content=[block("text", text="Could you read me the order number again?")]),
    ]
    s, ws, fake = session(monkeypatch, replies, "CA_badjson")
    asyncio.run(s.on_prompt("Where is my order?"))
    result = fake.requests[-1][-1]["content"][0]
    assert result["is_error"] is True and "INVALID_JSON" in result["content"]


def test_refusal_is_answered_politely(client, monkeypatch):
    replies = [NS(stop_reason="refusal", content=[])]
    s, ws, fake = session(monkeypatch, replies, "CA_refusal")
    asyncio.run(s.on_prompt("Something Claude will not do"))
    assert "pass you to a person" in spoken(ws)
    assert s.messages == []  # the declined turn is left out of the history


def test_claude_failure_hands_over(client, monkeypatch, settings):
    import anthropic

    class Broken(FakeClaude):
        def stream(self, **kw):
            raise anthropic.APIConnectionError(request=NS(method="POST", url="https://api.anthropic.com"))

    monkeypatch.setattr(assistant, "client", lambda: Broken([]))
    ws = FakeSocket()
    s = fin_voice.CallSession(ws, new_call("CA_broken"), {"rules": []})
    asyncio.run(s.on_prompt("Hello?"))
    esc = db.one_row("SELECT * FROM escalations WHERE call_ref = %s", (s.ref,))
    assert esc and esc["rule"] == "E10"
    assert ws.sent[-1]["type"] == "end"  # Twilio gets the line back (transfer or hang up)


def test_hand_over_out_of_hours_promises_a_call_back(client, monkeypatch, settings):
    settings.twilio_account_sid, settings.twilio_auth_token, settings.owner_phone = "ACtest", "token", "+923001234567"
    monkeypatch.setattr(fin_voice.settings_store, "business_days", lambda: [[0, "09:00", "18:00"]] * 7)
    s = fin_voice.CallSession(FakeSocket(), new_call("CA_closed"), {"rules": []})
    out = s.escalate("E3", "Asked for a person", "Caller wants to talk to someone.", "Can I speak to a human?")
    assert "call them back" in out and s.handoff is None
    esc = db.one_row("SELECT * FROM escalations WHERE ref = %s", (s.escalation_ref,))
    assert esc["callback_promised"] is True and esc["data"]["sla_sec"] == 1800


def test_large_order_needs_review(client, monkeypatch):
    s = fin_voice.CallSession(FakeSocket(), new_call("CA_big", phone="+92 300 555 0000"), {"rules": [{"code": "E8", "value": 1000}]})
    out = s.tool_confirm_order("Big Buyer", "this number", "", ["WEB-003"], "", "")
    o = db.one_row("SELECT * FROM orders WHERE number = %s", (s.order_number,))
    assert o["status"] == "Needs review" and "limit" in o["review_reason"]
    assert "review" in out


def sign(token, url, params):
    data = url + "".join(k + params[k] for k in sorted(params))
    return base64.b64encode(hmac.new(token.encode(), data.encode(), hashlib.sha1).digest()).decode()


def test_incoming_call_is_answered_by_fin(client, settings):
    settings.twilio_account_sid, settings.twilio_auth_token, settings.anthropic_api_key = "ACtest", "token123", "test-key"
    params = {"CallSid": "CA_incoming_1", "From": "+923025554696", "To": "+922100000000"}
    url = "https://api.test.example/api/voice/incoming"
    bad = client.post("/api/voice/incoming", data=params, headers={"X-Twilio-Signature": "nope"})
    assert bad.status_code == 403
    r = client.post("/api/voice/incoming", content=urlencode(params),
                    headers={"X-Twilio-Signature": sign("token123", url, params), "Content-Type": "application/x-www-form-urlencoded"})
    assert r.status_code == 200, r.text
    assert "<ConversationRelay" in r.text and 'url="wss://api.test.example/api/voice/relay"' in r.text
    assert "this call may be recorded" in r.text
    call = db.one_row("SELECT * FROM calls WHERE provider_sid = 'CA_incoming_1'")
    assert call["status"] == "live" and call["caller_name"] == "Sana Malik"  # known from an earlier order


def test_paused_fin_goes_to_voicemail(client, settings):
    from app.services import settings_store
    settings.twilio_account_sid, settings.twilio_auth_token, settings.anthropic_api_key = "ACtest", "token123", "test-key"
    agent = settings_store.get("agent")
    settings_store.put("agent", {**agent, "paused_until": "2999-01-01T00:00:00+00:00"}, "test")
    try:
        params = {"CallSid": "CA_paused", "From": "+923000000000"}
        r = client.post("/api/voice/incoming", content=urlencode(params),
                        headers={"X-Twilio-Signature": sign("token123", "https://api.test.example/api/voice/incoming", params),
                                 "Content-Type": "application/x-www-form-urlencoded"})
        assert "<Record" in r.text and "<ConversationRelay" not in r.text
    finally:
        settings_store.put("agent", agent, "test")


def test_relay_rejects_unknown_calls(client, settings):
    settings.twilio_account_sid, settings.twilio_auth_token = "ACtest", "token123"
    with client.websocket_connect("/api/voice/relay") as ws:
        ws.send_text(json.dumps({"type": "setup", "callSid": "CA_nobody", "customParameters": {}}))
        with pytest.raises(Exception):
            ws.receive_text()


def test_calls_are_recorded_and_played_back(client, settings, auth, monkeypatch):
    from app.services import phone
    settings.twilio_account_sid, settings.twilio_auth_token, settings.anthropic_api_key = "ACtest", "token123", "test-key"
    params = {"CallSid": "CA_recorded", "From": "+923025554696", "To": "+922100000000"}
    r = client.post("/api/voice/incoming", content=urlencode(params),
                    headers={"X-Twilio-Signature": sign("token123", "https://api.test.example/api/voice/incoming", params),
                             "Content-Type": "application/x-www-form-urlencoded"})
    assert "<Start><Recording" in r.text and r.text.index("<Start>") < r.text.index("<Connect")
    ref = db.one_row("SELECT ref FROM calls WHERE provider_sid = 'CA_recorded'")["ref"]
    assert client.get(f"/api/calls/{ref}/recording", headers=auth).status_code == 404

    done = {"CallSid": "CA_recorded", "RecordingSid": "RE1", "RecordingStatus": "completed", "RecordingDuration": "42",
            "RecordingUrl": "https://api.twilio.com/2010-04-01/Accounts/ACtest/Recordings/RE1"}
    url = f"https://api.test.example/api/voice/recording?ref={ref}"
    r = client.post(f"/api/voice/recording?ref={ref}", content=urlencode(done),
                    headers={"X-Twilio-Signature": sign("token123", url, done), "Content-Type": "application/x-www-form-urlencoded"})
    assert r.status_code == 204
    rec = db.one_row("SELECT analysis->'recording' AS r FROM calls WHERE ref = %s", (ref,))["r"]
    assert rec == {"sid": "RE1", "url": done["RecordingUrl"], "secs": 42}

    asked = []
    monkeypatch.setattr(phone, "fetch_recording", lambda u: asked.append(u) or b"ID3audio")
    r = client.get(f"/api/calls/{ref}/recording", headers=auth)
    assert r.status_code == 200 and r.headers["content-type"] == "audio/mpeg" and r.content == b"ID3audio"
    assert asked == [done["RecordingUrl"]]
    assert client.get(f"/api/calls/{ref}/recording").status_code == 401


def test_recording_callback_ignores_other_hosts(client, settings):
    settings.twilio_account_sid, settings.twilio_auth_token = "ACtest", "token123"
    call = new_call("CA_rec_other")
    done = {"RecordingStatus": "completed", "RecordingUrl": "https://evil.example/x", "RecordingSid": "RE2"}
    url = f"https://api.test.example/api/voice/recording?ref={call['ref']}"
    client.post(f"/api/voice/recording?ref={call['ref']}", content=urlencode(done),
                headers={"X-Twilio-Signature": sign("token123", url, done), "Content-Type": "application/x-www-form-urlencoded"})
    assert db.one_row("SELECT analysis ? 'recording' AS has FROM calls WHERE ref = %s", (call["ref"],))["has"] is False


def test_call_back_rings_the_owner(client, settings, auth, monkeypatch):
    from app.routers import actions
    rang = []
    monkeypatch.setattr(actions, "_ring_and_connect", lambda number, name: rang.append((number, name)) or True)
    call = new_call("CA_cb", phone="+92 302 555 4696")
    r = client.post(f"/api/calls/{call['ref']}/call-back", headers=auth)
    assert r.status_code == 200 and r.json() == {"ringing": True, "phone": "+92 302 555 4696", "app": None}
    assert rang == [("+92 302 555 4696", "the caller")]
    hidden = new_call("CA_cb_hidden", phone="Unknown")
    assert client.post(f"/api/calls/{hidden['ref']}/call-back", headers=auth).status_code == 409


def test_settings_test_call_passes_when_1_is_pressed(client, auth, monkeypatch, settings):
    from app.services import phone
    settings.twilio_account_sid, settings.twilio_auth_token = "ACtest", "token123"
    settings.twilio_phone_number, settings.owner_phone = "+922100000000", "+923001234567"
    placed = []
    monkeypatch.setattr(phone, "place_call", lambda to, twiml, status_url=None: placed.append((to, twiml, status_url)) or f"CA_test_{len(placed)}")

    def hook(path, params):
        return client.post(path, content=urlencode(params), headers={
            "X-Twilio-Signature": sign("token123", "https://api.test.example" + path, params), "Content-Type": "application/x-www-form-urlencoded"})

    def test():
        return client.get("/api/screens/settings", headers=auth).json()["phone"]["test"]

    assert client.post("/api/settings/test-call", headers=auth).json() == {"ok": True, "state": "ringing"}
    to, twiml, status_url = placed[0]
    assert to == "+923001234567" and 'numDigits="1"' in twiml and "/api/voice/test-call/key" in twiml
    assert status_url == "https://api.test.example/api/voice/test-call/status"
    assert test()["state"] == "ringing"
    hook("/api/voice/test-call/status", {"CallSid": "CA_someone_else", "CallStatus": "in-progress"})
    assert test()["state"] == "ringing"
    hook("/api/voice/test-call/status", {"CallSid": "CA_test_1", "CallStatus": "in-progress"})
    assert test()["state"] == "answer"
    r = hook("/api/voice/test-call/key", {"CallSid": "CA_test_1", "Digits": "1"})
    assert "Hand-overs will ring this phone" in r.text
    hook("/api/voice/test-call/status", {"CallSid": "CA_test_1", "CallStatus": "completed"})
    assert test() == {"state": "verified", "when": "just now", "why": ""}

    # a second test nobody answers fails, with the reason
    client.post("/api/settings/test-call", headers=auth)
    hook("/api/voice/test-call/status", {"CallSid": "CA_test_2", "CallStatus": "no-answer"})
    assert test()["state"] == "failed" and test()["why"] == "Nobody answered."
    # a different hand-over number has not been tested yet
    settings.owner_phone = "+923009999999"
    assert test()["state"] == "idle"
    assert hook("/api/voice/test-call/key", {"CallSid": "CA_test_2", "Digits": "1"}).status_code == 200  # late key: ignored
    settings.owner_phone = "+923001234567"
    assert test()["state"] == "failed"


# ---------------------------------------------------------------- call-back reminders and text replies

def test_numbers_are_dialled_in_full():
    from app.services import phone
    assert phone.to_e164("0300 123 4567") == "+923001234567"
    assert phone.to_e164("+44 20 7946 0000") == "+442079460000"
    assert phone.to_e164("0044 20 7946 0000") == "+442079460000"
    assert phone.to_e164("92 300 1234567") == "+923001234567"
    assert phone.to_e164("300-1234567") == "+923001234567"
    assert phone.to_e164("") == ""


def test_callers_get_a_text_the_hour_before_and_can_reply(client, settings, auth, monkeypatch):
    from datetime import timedelta

    from app.services import callbacks, phone
    from app.timefmt import now
    settings.twilio_account_sid, settings.twilio_auth_token, settings.twilio_phone_number = "AC1", "token123", "+922100000000"
    texts = []
    monkeypatch.setattr(phone, "_post", lambda path, data: texts.append((path, data)) or {"sid": "SM1"})
    soon = now() + timedelta(minutes=50)
    later = now() + timedelta(hours=5)
    db.run("INSERT INTO callbacks (name, phone, slot_at, created_at) VALUES ('Sana Mirza', '0300 555 0101', %s, now() - interval '1 day')", (soon,))
    db.run("INSERT INTO callbacks (name, phone, slot_at, created_at) VALUES ('Late Booker', '0300 555 0102', %s, now())", (soon + timedelta(minutes=1),))
    db.run("INSERT INTO callbacks (name, phone, slot_at, created_at) VALUES ('Next Week', '0300 555 0103', %s, now() - interval '1 day')", (later,))

    # booked in the chat, which promises a text 15 minutes before: not yet at 50 minutes, then at 15
    db.run("INSERT INTO callbacks (name, phone, slot_at, created_at, source) VALUES ('Chat Booker', '0300 555 0104', %s, now() - interval '1 day', 'assistant')", (soon + timedelta(minutes=2),))
    db.run("INSERT INTO callbacks (name, phone, slot_at, created_at, source) VALUES ('Chat Soon', '0300 555 0105', %s, now() - interval '1 hour', 'assistant')",
           (now() + timedelta(minutes=14),))

    assert callbacks.send_reminders() == 2          # the call within the hour booked earlier, and the chat one in 14 minutes
    assert callbacks.send_reminders() == 0          # and only once
    assert sorted(d["To"] for _, d in texts) == ["+923005550101", "+923005550105"]
    texts[:] = [t for t in texts if t[1]["To"] == "+923005550101"]
    (path, data), = texts
    assert path == "Messages" and data["To"] == "+923005550101" and data["From"] == "+922100000000"
    assert "will call you today at" in data["Body"] and "reply to this text" in data["Body"]

    # The caller answers the text: it lands in the inbox next to their booking
    sms = {"From": "+923005550101", "Body": "Can we make it 4 pm instead?"}
    r = client.post("/api/voice/sms", content=urlencode(sms),
                    headers={"X-Twilio-Signature": sign("token123", "https://api.test.example/api/voice/sms", sms),
                             "Content-Type": "application/x-www-form-urlencoded"})
    assert r.status_code == 200 and "<Response/>" in r.text
    m = db.one_row("SELECT * FROM inbox_messages WHERE body = 'Can we make it 4 pm instead?'")
    assert m["kind"] == "Call back" and m["name"] == "Sana Mirza"
    assert ["Came from", "Text message"] in m["facts"] and m["facts"][1][0] == "Booked call"
    assert m["replies"][0].startswith("Hi Sana, no problem.")
    # unsigned texts are refused
    assert client.post("/api/voice/sms", content=urlencode(sms), headers={"Content-Type": "application/x-www-form-urlencoded"}).status_code == 403
    db.run("DELETE FROM callbacks WHERE phone LIKE '0300 555 01%'")


def test_no_reminders_without_a_phone_line(settings):
    from app.services import callbacks
    assert callbacks.send_reminders() == 0


def test_website_hears_hours_owner_and_message_reference(client):
    site = client.get("/api/public/site").json()
    assert len(site["hours"]) == 7 and site["hours"][6][0] == 0
    assert site["tz"] == "Asia/Karachi" and site["tzLabel"] == "PKT"
    assert site["owner"] and site["email"]
    r = client.post("/api/public/contact", json={"name": "Ref Test", "topic": "Pricing", "body": "How much is a logo?", "email": "ref@test.example"})
    assert r.status_code == 200
    ref = r.json()["ref"]
    mid = db.one_row("SELECT id FROM inbox_messages WHERE email = 'ref@test.example'")["id"]
    assert ref.endswith(f"-{mid:04d}") and ref.startswith("MSG-")


def test_call_back_greeting_without_a_name(client):
    from datetime import date, timedelta
    day = date.today() + timedelta(days=1)
    while day.weekday() >= 5:
        day += timedelta(days=1)
    from app.services import callbacks
    callbacks.book(name="", phone="0300 555 0199", day=day, hhmm="11:00")
    m = db.one_row("SELECT name, replies FROM inbox_messages WHERE phone = '0300 555 0199'")
    assert m["name"] == "Website visitor" and m["replies"][0].startswith("Hi, thanks for booking a call.")


def test_change_the_time_moves_the_booking(client):
    from datetime import date, timedelta
    day = date.today() + timedelta(days=2)
    while day.weekday() >= 5:
        day += timedelta(days=1)
    from app.services import callbacks

    def book(hhmm, phone="0300 555 0177", **kw):
        return callbacks.book(name="", phone=phone, day=day, hhmm=hhmm, topic="Prices", source="assistant", **kw)
    one = book("10:00")
    assert one["key"] and "moved" not in one
    # "Change the time": the same booking moves, and its inbox message says so and goes back on the open list
    db.run("UPDATE inbox_messages SET status = 'done' WHERE phone = '0300 555 0177'")
    two = book("11:30", replaces=one["id"], key=one["key"])
    assert two["id"] == one["id"] and two["moved"] is True and two["slot"].endswith("11:30")
    rows = db.all_rows("SELECT status, slot_at FROM callbacks WHERE phone = '0300 555 0177'")
    assert len(rows) == 1 and rows[0]["status"] == "booked"
    m = db.one_row("SELECT * FROM inbox_messages WHERE phone = '0300 555 0177'")
    assert m["status"] == "open" and m["body"].startswith("Moved their call back to ") and "(was " in m["body"]
    assert m["facts"][-1][0] == "Was" and m["facts"][2] == ["Wants", two["when"]]
    assert db.one_row("SELECT 1 AS x FROM email_log WHERE subject = 'Call back moved: Website visitor'")
    # the old time is free again
    other = book("10:00", phone="0300 555 0178")
    # a wrong key, or someone else's booking, books afresh instead
    third = book("13:00", replaces=other["id"], key=one["key"])
    assert third["id"] not in (one["id"], other["id"])
    assert db.one_row("SELECT slot_at FROM callbacks WHERE id = %s", (other["id"],))["slot_at"] is not None
    # moving onto a taken time is refused, and the booking stays where it was
    with pytest.raises(callbacks.SlotTaken):
        book("10:00", replaces=one["id"], key=one["key"])
    assert db.one_row("SELECT count(*) AS n FROM callbacks WHERE id = %s AND status = 'booked'", (one["id"],))["n"] == 1
    db.run("DELETE FROM callbacks WHERE phone LIKE '0300 555 017%'")
    db.run("DELETE FROM inbox_messages WHERE phone LIKE '0300 555 017%'")


# ---------------------------------------------------------------- every line busy (services/busy_line.py)

@pytest.fixture
def line(settings):
    """A working phone line with its own number."""
    settings.twilio_account_sid, settings.twilio_auth_token, settings.anthropic_api_key = "ACtest", "token123", "test-key"
    settings.twilio_phone_number = "+922100000000"
    return settings


def twilio_post(client, path, params):
    return client.post(path, content=urlencode(params),
                       headers={"X-Twilio-Signature": sign("token123", "https://api.test.example" + path, params),
                                "Content-Type": "application/x-www-form-urlencoded"})


def placed(monkeypatch, sids):
    """Fake Twilio: each call placed gets the next id."""
    from app.services import phone
    asked, left = [], list(sids)
    monkeypatch.setattr(phone, "_post", lambda path, data: asked.append((path, data)) or ({"sid": left.pop(0)} if left else None))
    return asked


def waiting_for(number):
    return db.one_row("SELECT * FROM busy_callbacks WHERE phone = %s ORDER BY id DESC LIMIT 1", (number,))


def test_every_line_busy_promises_a_call_back(client, line, auth):
    for i in range(5):
        new_call(f"CA_full_{i}")
    r = twilio_post(client, "/api/voice/incoming", {"CallSid": "CA_busy_in_1", "From": "+923001112233", "To": "+922100000000"})
    assert r.status_code == 200, r.text
    assert "will call you back on this number within 10 minutes" in r.text and "<Hangup/>" in r.text
    assert "<ConversationRelay" not in r.text
    assert db.one_row("SELECT 1 AS x FROM calls WHERE provider_sid = 'CA_busy_in_1'") is None
    cb = waiting_for("+923001112233")
    assert cb["status"] == "waiting" and cb["attempts"] == 0 and cb["incoming_sid"] == "CA_busy_in_1"

    # ringing again while waiting does not queue a second call back
    twilio_post(client, "/api/voice/incoming", {"CallSid": "CA_busy_in_2", "From": "+923001112233"})
    assert db.one_row("SELECT count(*) AS n FROM busy_callbacks WHERE phone = '+923001112233' AND status = 'waiting'")["n"] == 1

    # a hidden number can't be rung back, so the caller is told to try again
    r = twilio_post(client, "/api/voice/incoming", {"CallSid": "CA_busy_hidden", "From": "+266696687"})
    assert "your number is hidden" in r.text and "within 10 minutes" not in r.text
    assert db.one_row("SELECT count(*) AS n FROM busy_callbacks WHERE incoming_sid = 'CA_busy_hidden'")["n"] == 0

    live = client.get("/api/screens/live", headers=auth).json()
    assert live["waiting"] == 1 and len(live["calls"]) == 5


def test_fin_rings_back_when_a_line_is_free(client, line, monkeypatch):
    from app.services import busy_line
    with db.tx() as c:
        assert busy_line.queue(c, "+92 300 444 5566", "Hina Aslam", "CA_q_1")
    cb = waiting_for("+923004445566")
    asked = placed(monkeypatch, ["CA_back_1"])

    full = [new_call(f"CA_full2_{i}") for i in range(5)]
    assert busy_line.dial_due() == 0 and asked == []           # every line still busy
    db.run("UPDATE calls SET status = 'ended', ended_at = now() WHERE provider_sid = %s", (full[0]["provider_sid"],))
    assert busy_line.dial_due() == 1
    path, data = asked[0]
    assert path == "Calls" and data["To"] == "+923004445566" and data["From"] == "+922100000000"
    assert data["Url"] == f"https://api.test.example/api/voice/busy-callback/answer?cb={cb['id']}"
    assert data["StatusCallback"] == f"https://api.test.example/api/voice/busy-callback/status?cb={cb['id']}"
    assert data["MachineDetection"] == "DetectMessageEnd"
    cb = waiting_for("+923004445566")
    assert cb["status"] == "calling" and cb["attempts"] == 1 and cb["call_sid"] == "CA_back_1"
    assert busy_line.dial_due() == 0 and len(asked) == 1       # the ringing call back takes the free line

    # they pick up: Fin takes the call, as it does an incoming one
    answer = {"CallSid": "CA_back_1", "AnsweredBy": "human", "From": "+922100000000", "To": "+923004445566"}
    r = twilio_post(client, f"/api/voice/busy-callback/answer?cb={cb['id']}", answer)
    assert r.status_code == 200, r.text
    assert "<ConversationRelay" in r.text and "calling you back because our lines were busy" in r.text
    call = db.one_row("SELECT * FROM calls WHERE provider_sid = 'CA_back_1'")
    assert call["status"] == "live" and call["caller_phone"] == "+923004445566" and call["caller_name"] == "Hina Aslam"
    assert call["analysis"]["callback"] == "busy"
    cb = waiting_for("+923004445566")
    assert cb["status"] == "done" and cb["call_ref"] == call["ref"]
    # Twilio asking again about the same call gets the same answer
    assert f'value="{call["ref"]}"' in twilio_post(client, f"/api/voice/busy-callback/answer?cb={cb['id']}", answer).text
    assert "<Hangup/>" in twilio_post(client, f"/api/voice/busy-callback/answer?cb={cb['id']}", {**answer, "CallSid": "CA_other"}).text

    # Fin knows it is a call back
    s = fin_voice.CallSession(FakeSocket(), call, {"rules": []})
    assert "This is a call back" in s.system
    # the call ending after Fin took it changes nothing
    r = twilio_post(client, f"/api/voice/busy-callback/status?cb={cb['id']}", {"CallSid": "CA_back_1", "CallStatus": "completed"})
    assert r.status_code == 204 and waiting_for("+923004445566")["status"] == "done"


def test_unanswered_call_backs_go_to_a_person(client, line, monkeypatch):
    from app.services import busy_line
    with db.tx() as c:
        busy_line.queue(c, "+923007778899", None, "CA_q_2")
    cb = waiting_for("+923007778899")
    placed(monkeypatch, ["CA_try_1", "CA_try_2", "CA_try_3"])
    status = f"/api/voice/busy-callback/status?cb={cb['id']}"

    assert busy_line.dial_due() == 1
    twilio_post(client, status, {"CallSid": "CA_try_1", "CallStatus": "no-answer"})
    cb = waiting_for("+923007778899")
    assert cb["status"] == "waiting" and cb["attempts"] == 1
    assert busy_line.dial_due() == 0                              # a few minutes between tries
    db.run("UPDATE busy_callbacks SET last_attempt_at = now() - interval '4 minutes' WHERE id = %s", (cb["id"],))

    # a voicemail answers: a short message, and the try counts as not answered
    assert busy_line.dial_due() == 1
    r = twilio_post(client, f"/api/voice/busy-callback/answer?cb={cb['id']}", {"CallSid": "CA_try_2", "AnsweredBy": "machine_end_beep"})
    assert "returning your call" in r.text and "<ConversationRelay" not in r.text
    twilio_post(client, status, {"CallSid": "CA_try_2", "CallStatus": "completed"})
    assert waiting_for("+923007778899")["status"] == "waiting"
    db.run("UPDATE busy_callbacks SET last_attempt_at = now() - interval '4 minutes' WHERE id = %s", (cb["id"],))

    assert busy_line.dial_due() == 1
    twilio_post(client, status, {"CallSid": "CA_try_3", "CallStatus": "busy"})
    cb = waiting_for("+923007778899")
    assert cb["status"] == "handed" and cb["attempts"] == 3
    msg = db.one_row("SELECT * FROM inbox_messages WHERE id = %s", (cb["inbox_id"],))
    assert msg["kind"] == "Call back" and msg["name"] == "Caller on +923007778899" and msg["phone"] == "+923007778899"
    assert "Fin rang 3 times. Their line was busy." in msg["body"] and ["Fin rang back", "3 times"] in msg["facts"]
    assert db.one_row("SELECT 1 AS x FROM email_log WHERE subject = 'Call back needed: Caller on +923007778899'")
    assert busy_line.dial_due() == 0


def test_call_backs_go_to_a_person_when_fin_is_off_or_no_line_frees(client, line, monkeypatch):
    from app.services import busy_line, settings_store
    asked = placed(monkeypatch, [])
    with db.tx() as c:
        busy_line.queue(c, "+923001000001", "Ali Raza", "CA_q_3")
    agent = settings_store.get("agent")
    settings_store.put("agent", {**agent, "paused_until": "2999-01-01T00:00:00+00:00"}, "test")
    try:
        assert busy_line.dial_due() == 0 and asked == []
    finally:
        settings_store.put("agent", agent, "test")
    cb = waiting_for("+923001000001")
    assert cb["status"] == "handed"
    assert "Fin was switched off" in db.one_row("SELECT body FROM inbox_messages WHERE id = %s", (cb["inbox_id"],))["body"]

    with db.tx() as c:
        busy_line.queue(c, "+923001000002", None, "CA_q_4")
    db.run("UPDATE busy_callbacks SET created_at = now() - interval '31 minutes' WHERE phone = '+923001000002'")
    assert busy_line.dial_due() == 0 and asked == []
    cb = waiting_for("+923001000002")
    assert cb["status"] == "handed"
    assert "No line came free within half an hour" in db.one_row("SELECT body FROM inbox_messages WHERE id = %s", (cb["inbox_id"],))["body"]

    # a call back Twilio never reported on counts as not answered
    with db.tx() as c:
        busy_line.queue(c, "+923001000003", None, "CA_q_5")
    db.run("""UPDATE busy_callbacks SET status = 'calling', attempts = 3, call_sid = 'CA_lost', last_attempt_at = now() - interval '5 minutes'
              WHERE phone = '+923001000003'""")
    busy_line.dial_due()
    assert waiting_for("+923001000003")["status"] == "handed"


def test_caller_who_gets_through_needs_no_call_back(client, line):
    from app.services import busy_line
    with db.tx() as c:
        busy_line.queue(c, "+923001231234", None, "CA_q_6")
    r = twilio_post(client, "/api/voice/incoming", {"CallSid": "CA_through", "From": "+923001231234"})
    assert "<ConversationRelay" in r.text
    assert waiting_for("+923001231234")["status"] == "cancelled"
    assert busy_line.callable_number("+92 300 123 1234") == "+923001231234"
    assert busy_line.callable_number("Unknown") == "" and busy_line.callable_number("+266696687") == ""


# ---------------------------------------------------------------- the summary the caller gets by email

def summary_for(ref):
    return db.one_row("SELECT * FROM email_log WHERE type = 'summary' AND ref = %s", (ref,))


def test_caller_gets_what_was_agreed_by_email(client):
    """The caller's address comes from the order they placed. The words are Claude's note of what was agreed, or, when
    there is none, what was saved during the call."""
    call = new_call("CA_sum_1")
    with db.tx() as c:
        number = orders.create_order(c, name="Sana Malik", email="sana@example.com", items=[("Landing Page", 45000)], source="Phone",
                                     call_ref=call["ref"])["number"]
    db.run("UPDATE calls SET order_number = %s, caller_name = 'Sana Malik', duration_sec = 95, status = 'ended' WHERE ref = %s", (number, call["ref"]))
    db.run("INSERT INTO callbacks (name, phone, slot_at, status, call_ref) VALUES ('Sana Malik', '+923025554696', now() + interval '2 days', 'booked', %s)", (call["ref"],))
    fin_voice.email_summary(call["ref"])
    e = summary_for(call["ref"])
    assert e["to_email"] == "sana@example.com" and e["subject"].startswith("Your call with Fin, ")
    assert "Hi Sana, here is what you and Fin agreed on the call." in e["body"]
    assert f"Your order: Landing Page, $450. The order number is {number}." in e["body"] and "A person will call you on " in e["body"]
    assert "Reply to this email if anything is wrong." in e["body"]

    noted = new_call("CA_sum_2")
    db.run("UPDATE calls SET order_number = %s, duration_sec = 95, analysis = %s WHERE ref = %s",
           (number, db.jsonb({"agreed": "You asked for two photos of the shop front to be used."}), noted["ref"]))
    fin_voice.email_summary(noted["ref"])
    assert "two photos of the shop front" in summary_for(noted["ref"])["body"]


def test_no_summary_without_an_address_a_talk_or_anything_agreed(client):
    unknown = new_call("CA_sum_3")
    db.run("UPDATE calls SET duration_sec = 95 WHERE ref = %s", (unknown["ref"],))
    fin_voice.email_summary(unknown["ref"])
    assert summary_for(unknown["ref"]) is None
    with db.tx() as c:
        uid = c.execute("INSERT INTO app_users (email, name) VALUES ('sum@example.com', 'Sum') RETURNING id").fetchone()["id"]
    short, empty = new_call("CA_sum_4"), new_call("CA_sum_5")
    db.run("UPDATE calls SET user_id = %s, duration_sec = 6, analysis = %s WHERE ref = %s", (uid, db.jsonb({"agreed": "Something."}), short["ref"]))
    db.run("UPDATE calls SET user_id = %s, duration_sec = 60 WHERE ref = %s", (uid, empty["ref"]))
    fin_voice.email_summary(short["ref"])
    fin_voice.email_summary(empty["ref"])
    assert summary_for(short["ref"]) is None and summary_for(empty["ref"]) is None
    db.run("DELETE FROM app_users WHERE id = %s", (uid,))


def test_old_recordings_are_deleted_where_they_are_kept(client, settings, monkeypatch):
    """"Keeps recordings for 90 days, then deletes them": Twilio has them, so they are deleted there."""
    from app.services import phone
    base = "https://api.twilio.com/2010-04-01/Accounts/ACtest/Recordings/"
    refs = {}
    for sid, days in (("REnew", 89), ("REold", 91), ("REgone", 120), ("REstuck", 100)):
        refs[sid] = new_call("CA_" + sid)["ref"]
        db.run("UPDATE calls SET status = 'ended', started_at = now() - make_interval(days => %s), analysis = analysis || %s WHERE ref = %s",
               (days, db.jsonb({"recording": {"sid": sid, "url": base + sid, "secs": 42}}), refs[sid]))
    kept = lambda: {sid for sid, ref in refs.items() if db.one_row("SELECT analysis ? 'recording' AS has FROM calls WHERE ref = %s", (ref,))["has"]}
    asked, down = [], []

    def delete(url, **kw):
        asked.append((url, kw["auth"]))
        if down:
            raise phone.httpx.ConnectError("no route")
        return phone.httpx.Response({"REgone": 404, "REstuck": 500}.get(url.removeprefix(base).removesuffix(".json"), 204))
    monkeypatch.setattr(phone.httpx, "delete", delete)
    assert phone.prune_recordings() == 0 and asked == []            # no Twilio account here
    settings.twilio_account_sid, settings.twilio_auth_token = "ACtest", "token123"
    down.append(1)
    assert phone.prune_recordings() == 0 and len(asked) == 1 and len(kept()) == 4       # it cannot be reached: tomorrow again
    down.clear(), asked.clear()
    assert phone.prune_recordings() == 2 and kept() == {"REnew", "REstuck"}
    assert asked == [(base + sid + ".json", ("ACtest", "token123")) for sid in ("REgone", "REstuck", "REold")]
    db.run("DELETE FROM calls WHERE ref = ANY(%s)", (list(refs.values()),))
