"""What the dashboard says about what is going on: the Overview's feed, the bell, and the boxes beside an inbox message."""
import re
from datetime import datetime, timedelta

import pytest

from app import db
from app.routers import screens
from app.services import feed, zones
from app.timefmt import at_local, local_midnight, now, today_local, tz


@pytest.fixture
def quiet(client):
    """An hour from now, so that only what a test adds is at the top of the feed. Everything it adds is removed again."""
    yield now() + timedelta(hours=1)
    db.run("DELETE FROM calls WHERE ref LIKE 'c_desk%%'")
    db.run("DELETE FROM email_log WHERE to_email LIKE '%%@desk.example'")
    db.run("DELETE FROM inbox_messages WHERE email LIKE '%%@desk.example' OR name LIKE 'Desk %%'")
    db.run("DELETE FROM orders WHERE email LIKE '%%@desk.example'")
    db.run("DELETE FROM chat_messages WHERE content LIKE '%%(desk)%%'")


def plain(row: list) -> list:
    return [x.replace("\u2068", "").replace("\u2069", "") for x in row[:4]]


def live(ref: str, secs: int, said: list, **analysis) -> None:
    db.run("INSERT INTO calls (ref, status, caller_phone, caller_name, started_at, transcript, analysis) VALUES (%s, 'live', '+92 333 555 7710', 'Zara Hussain', %s, %s, %s)",
           (ref, now() - timedelta(seconds=secs), db.jsonb(said), db.jsonb(analysis)))


def test_the_feed_says_what_happens_on_the_lines(client, auth, quiet):
    live("c_desk1", 90, [[0, "a", "Hi"], [3, "u", "I want a website"]], stage=3, fields=[["Service", "Business Website"]], total="$900")
    live("c_desk2", 60, [[0, "a", "Hi"], [3, "u", "How long does a logo animation take?"], [5, "a", "Usually about four working days."], [6, "s", "note"]], stage=1, fields=[])
    live("c_desk3", 30, [[0, "a", "Hi"]], stage=0)
    rows = client.get("/api/screens/overview", headers=auth).json()["base"]
    assert [plain(r) for r in rows[:3]] == [
        ["order", "Line 1 started a draft: Business Website, $900", "Waiting for the caller to confirm", "now"],
        ["call", 'Line 2 asked "How long does a logo animation take?"', 'Fin: "Usually about four working days."', "now"],
        ["call", "Line 3 just picked up", "Fin is saying hello", "now"]]
    assert len(rows) == 6                       # three lines, and the three newest things that happened
    db.run("UPDATE calls SET analysis = analysis || '{\"joined_by\": \"Amina\"}' WHERE ref = 'c_desk2'")
    db.run("UPDATE calls SET transcript = transcript || %s WHERE ref = 'c_desk3'", (db.jsonb([[4, "u", "I have a question about prices"]]),))
    rows = client.get("/api/screens/overview", headers=auth).json()["base"]
    assert plain(rows[1])[1:3] == ["Amina is talking on line 2", "With Zara Hussain"]
    assert plain(rows[2])[1:3] == ['Line 3 said "I have a question about prices"', "Fin is answering"]
    db.run("UPDATE calls SET status = 'ended', outcome = 'Question answered' WHERE ref LIKE 'c_desk%%'")
    db.run("UPDATE calls SET started_at = %s, caller_name = '', caller_phone = 'Unknown', outcome = 'Hung up early' WHERE ref = 'c_desk3'", (quiet,))
    rows = client.get("/api/screens/overview", headers=auth).json()["base"]
    assert len(rows) == 5 and plain(rows[0])[1] == "Call from an unknown number missed"


def test_the_feed_has_answers_and_emails_too(client, auth, quiet):
    a = client.post("/api/public/assistant", json={"message": "How do I pay? (desk)"}).json()
    kept = db.one_row("SELECT extra FROM chat_messages WHERE id = %s", (a["message_id"],))["extra"]
    assert kept["src"] == "Payment policy" and kept["ms"] >= 0
    gap = client.post("/api/public/assistant", json={"message": "Can you ship snow to Dubai for a wedding? (desk)", "session_id": a["session_id"]}).json()
    assert db.one_row("SELECT extra FROM chat_messages WHERE id = %s", (gap["message_id"],))["extra"]["open"] is True
    human = client.post("/api/public/assistant", json={"message": "Can I talk to a person? (desk)", "session_id": a["session_id"]}).json()
    assert db.one_row("SELECT extra FROM chat_messages WHERE id = %s", (human["message_id"],))["extra"]["person"] is True
    db.run("UPDATE chat_messages SET created_at = %s + id * interval '1 second' WHERE session_id = %s", (quiet, a["session_id"]))
    o = db.one_row("SELECT number, customer_name FROM orders WHERE demo AND status <> 'Cancelled' ORDER BY id LIMIT 1")
    for k, (kind, ref, status) in enumerate([("Customer confirmation", o["number"], "Delivered"), ("Customer call summary", "c_0102", "Sent"), ("Owner: new order", o["number"], "Sent")]):
        db.run("INSERT INTO email_log (kind, to_email, ref, status, subject, body, created_at, sent_at) VALUES (%s, 'nida@desk.example', %s, %s, 'x', 'x', %s, %s)",
               (kind, ref, status, quiet - timedelta(minutes=k + 1), quiet - timedelta(minutes=k + 1)))
    with db.tx() as c:
        rows = [plain(r)[:3] for r in feed.rows(c)]
    assert rows[:4] == [["ok", 'Fin could not answer "Can you ship snow to Dubai for a wedding? (desk)"', "Website chat · a new knowledge gap"],
                        ["ok", 'Fin answered "How do I pay? (desk)" from the payment policy', rows[1][2]],
                        ["mail", f"Confirmation delivered for {o['number']}", f"To {o['customer_name']}"],
                        ["mail", "Call summary sent", "To nida@desk.example"]]
    assert re.fullmatch(r"Website chat · \d+\.\d s|Website chat", rows[1][2])     # the team's own alerts are left out
    db.run("DELETE FROM knowledge_gaps WHERE question LIKE '%%(desk)%%'")


def test_long_words_are_cut_between_words():
    assert feed.quoted("one  two\nthree") == '"\u2068one two three\u2069"'
    out = feed.quoted("word " * 30)
    assert out.endswith('word…\u2069"') and len(out) < 70


def test_the_bell_has_last_weeks_summary_and_what_a_quote_is_for(client, auth, quiet, monkeypatch):
    monday = today_local() - timedelta(days=today_local().weekday())
    with db.tx() as c:
        was = screens._last_week(c)
    ready = at_local(monday, "00:00") if was["ready"].astimezone(tz()).date() == monday else at_local(monday - timedelta(days=7), "00:00")
    mid = ready - timedelta(days=3)
    db.run("INSERT INTO calls (ref, status, caller_phone, started_at, ended_at, duration_sec, outcome) VALUES ('c_desk5', 'ended', 'Unknown', %s, %s, 9, 'Order taken')", (mid, mid))
    db.run("INSERT INTO orders (number, customer_name, email, status, source, call_ref, created_at) VALUES ('DW-2026-9901', 'Desk', 'a@desk.example', 'New', 'Phone', 'c_desk5', %s)", (mid,))
    with db.tx() as c:
        now_ = screens._last_week(c)
    assert (now_["calls"], now_["orders"]) == (was["calls"] + 1, was["orders"] + 1)
    assert now_["ready"] <= now() and now_["ready"] > now() - timedelta(days=8)
    db.run("INSERT INTO orders (number, customer_name, email, status, review_reason, source) VALUES ('DW-2026-9902', 'Desk', 'b@desk.example', 'Needs review', 'Includes a service that needs a quote', 'Website')")
    for k, (name, cents) in enumerate([("Landing Page", 45000), ("Custom Web App / MVP", None), ("SEO Audit", 25000)]):
        db.run("INSERT INTO order_items (order_id, name, price_cents, position) SELECT id, %s, %s, %s FROM orders WHERE number = 'DW-2026-9902'", (name, cents, k))
    notes = [n["text"] for n in client.get("/api/screens/nav", headers=auth).json()["top"]["notes"]]
    assert "Desk asked for a quote: Landing Page, Custom Web App / MVP and SEO Audit" in notes
    with db.tx() as c:
        monkeypatch.setattr(screens, "_last_week", lambda _: {"calls": 41, "orders": 1, "ready": now() + timedelta(minutes=5)})
        top = screens.top_data(c, {"id": 0}, {"live": 0, "inbox": 0}, {"used": 0, "alert": 9, "limit": 9, "renews": ""})
    assert top["notes"][0]["text"] == "Weekly call summary is ready: 41 calls, 1 order"
    assert [screens._times(n) for n in (1, 2, 3, 10, 11)] == ["once", "twice", "three times", "ten times", "11 times"]


def test_everybody_is_on_todays_list_once():
    """Who waits for a person comes first, then who was promised a call back: nobody twice, whether by name or by number."""
    def esc(ref, name, phone, promised, hours, short=""):
        return {"ref": ref, "customer_name": name, "phone": phone, "callback_promised": promised, "reason": "Knowledge gap", "short": short,
                "created_at": now() - timedelta(hours=hours)}

    def call(n, name, phone):
        return {"id": n, "name": name, "phone": phone, "body": "Wants a call. Any day is fine."}
    people = screens._to_call([esc("e1", "James Wright", "+92 311 555 2290", True, 30), esc("e2", "Ali Siddiqui", "+92 307 555 5951", False, 6, "Upset his reel pack is late. Abusive twice."),
                               esc("e3", "ali siddiqui", "", False, 2)], [call(1, "James Wright", "+44 20 7946 0321"), call(2, "Hamza", "0300 5552210")])
    assert [(p["title"], p["sub"], p["tag"]) for p in people] == [("Call back Ali Siddiqui", "Upset his reel pack is late, waiting 6 h", "Urgent"),
                                                                  ("Call back James Wright", "Knowledge gap, waiting 30 h", "Today"), ("Call back Hamza", "Wants a call", "Today")]
    strangers = screens._to_call([esc("e1", "Unknown caller", "Unknown", False, 0), esc("e2", "Unknown caller", "+92 300 1", False, 0)], [call(1, "Website visitor", "0300 5552210"), call(2, "Zara", "+92 300 555 2210")])
    assert [p["title"] for p in strangers] == ["Call back Unknown caller", "Call back Unknown caller", "Call back Website visitor"]
    assert [p["href"] for p in screens._to_call([], [call(1, "Website visitor", "0300 5552210"), call(2, "Zara", "+92 300 555 2210"), call(3, "Omar", None)])] == ["DashInbox.dc.html?m=m1", "DashInbox.dc.html?m=m3"]


def test_a_call_booked_for_next_week_is_not_on_todays_list(client, auth, quiet):
    others = [r["id"] for r in db.all_rows("SELECT id FROM inbox_messages WHERE kind = 'Call back' AND status = 'open'")]
    waiting = db.all_rows("SELECT id, status FROM escalations WHERE status IN ('open', 'taken')")
    db.run("UPDATE inbox_messages SET status = 'done' WHERE id = ANY(%s)", (others,))
    db.run("UPDATE escalations SET status = 'resolved' WHERE id = ANY(%s)", ([r["id"] for r in waiting],))
    for name, days in (("Desk Later", 7), ("Desk Today", 0)):
        db.run("INSERT INTO inbox_messages (kind, name, contact, body, data) VALUES ('Call back', %s, 'x', 'x', %s)",
               (name, db.jsonb({"slot": (now() + timedelta(days=days)).isoformat()})))
    try:
        titles = [t["title"] for t in client.get("/api/screens/overview", headers=auth).json()["TD"]]
        assert titles[0] == "Call back Desk Today" and "Call back Desk Later" not in titles
    finally:
        db.run("UPDATE inbox_messages SET status = 'open' WHERE id = ANY(%s)", (others,))
        for r in waiting:
            db.run("UPDATE escalations SET status = %s WHERE id = %s", (r["status"], r["id"]))


def message(**kw) -> dict:
    return {"kind": "Message", "email": None, "phone": None, "order_number": None, "contact": "x@y.example", "facts": [], "data": {}, "status": "open", "created_at": now()} | kw


def test_the_boxes_beside_a_message_say_what_helps(client, auth, quiet):
    d = client.get("/api/screens/inbox", headers=auth).json()
    box = {m["name"]: d["CTX"][m["id"]] for m in d["M"]}
    assert [b[:2] for b in box["James Wright"]] == [["Customer since", box["James Wright"][0][1]], ["Open order", "DW-2026-0056"], ["Time zone", "London"]]
    assert box["James Wright"][2][2] in ("4 h behind you", "5 h behind you")     # summer and winter time
    assert box["Maria Costa"][1] == ["Order value", "Quote needed", "3 services"]
    assert box["Hamza Raza"][1:] == [["Interested in", "Business Dashboard", "$850"], ["Best time", "After 14:00", box["Hamza Raza"][2][2]]]
    assert box["Lena Fischer"][1:] == [["Topic", "NDA", "Fin had no answer"], ["Fix for next time", "Add to knowledge", "Takes 1 minute", "DashKnowledge.dc.html"]]
    db.run("""INSERT INTO calls (ref, status, caller_phone, started_at, ended_at, duration_sec, outcome, sentiment) VALUES
              ('c_desk7', 'ended', '+92 300 111 7777', now(), now(), 60, 'Question answered', '{0,1,2}')""")
    db.run("INSERT INTO inbox_messages (kind, name, phone, email, contact, body, facts) VALUES ('Message', 'Desk Nida', '+92 300 111 7777', 'n@desk.example', 'n@desk.example', 'Hello', %s)",
           (db.jsonb([["About", "Custom AI or ML"], ["Came from", "Contact form"]]),))
    d = client.get("/api/screens/inbox", headers=auth).json()
    mine = next(d["CTX"][m["id"]] for m in d["M"] if m["name"] == "Desk Nida")
    assert mine[:2] == [["First contact", "New lead", "Contact form"], ["Interested in", "Custom AI or ML", "needs a quote"]]
    assert mine[2][:2] == ["Mood", "Pleased"] and mine[2][2].startswith("on the call of ")


def test_a_question_without_an_answer_leads_to_the_knowledge_base():
    nothing = {"orders": [], "calls": [], "prices": {}}
    fix = ["Fix for next time", "Add to knowledge", "Takes 1 minute", "DashKnowledge.dc.html"]
    chat = message(facts=[["About", "A question Fin could not answer"], ["Came from", "Chat in the app"]])
    assert screens._inbox_ctx(chat, nothing) == [["First contact", "New lead", "Chat in the app"], ["Topic", "A new question", "Fin had no answer"], fix]
    call = message(kind="Call back", phone="+1 212 555 0199", facts=[["Escalation", "E5 Knowledge gap"], ["Booked by", "Fin, on a call"]])
    a = screens._inbox_ctx(call, nothing)
    assert a[1] == fix and a[2][:2] == ["Time zone", "US or Canada"]
    mail = screens._inbox_ctx(message(kind="Call back", facts=[["About", "Voicemail"]]), nothing)
    assert [b[0] for b in mail] == ["First contact", "Interested in", "Best time"]


@pytest.mark.parametrize("phone, says", [
    ("+44 20 7946 0321", ["London", "5 h behind you"]), ("0044 20 7946 0321", ["London", "5 h behind you"]), ("+971 50 123 4567", ["Dubai", "1 h behind you"]),
    ("+1 212 555 0199", ["US or Canada", "10 to 13 h behind you"]), ("+91 98765 43210", ["India", "0.5 h ahead of you"]), ("+81 3 1234 5678", ["Tokyo", "4 h ahead of you"]),
    ("+61 2 9999 0000", ["Australia", "3 to 6 h ahead of you"]), ("+7 495 123 4567", ["Russia or Kazakhstan", "2 h behind to 5 h ahead"]),
    ("+92 300 555 0101", None), ("0300 1234567", None), ("+999 1", None), ("Unknown", None), ("", None), (None, None)])
def test_what_time_it_is_for_a_caller(monkeypatch, phone, says):
    monkeypatch.setattr(zones, "now", lambda: datetime(2026, 12, 1, 9, tzinfo=tz()))
    assert zones.of_phone(phone) == says


def test_every_time_zone_exists():
    for place, *names in zones.CODES.values():
        assert place and all(isinstance(zones._hours(n, now()), float) for n in names)


def test_a_message_in_the_evening_is_due_when_work_starts(client, monkeypatch):
    days = [[True, "09:00", "18:00"]] * 6 + [[False, "09:00", "18:00"]]
    monkeypatch.setattr(screens.settings_store, "business_days", lambda: days)
    thursday = datetime(2026, 11, 26, tzinfo=tz())

    def due(came: datetime, looked: datetime) -> list:
        for mod in ("app.routers.screens.now", "app.timefmt.now"):
            monkeypatch.setattr(mod, lambda: looked)
        return screens._inbox_due(message(created_at=came))
    evening = thursday + timedelta(hours=20, minutes=33)
    assert due(evening, evening + timedelta(hours=2)) == ["Reply by 09:00", False]
    assert due(evening, thursday + timedelta(days=1, hours=10)) == ["Reply today", False]
    assert due(thursday + timedelta(hours=3), thursday + timedelta(hours=4)) == ["Reply by 09:00", False]
    assert due(thursday + timedelta(hours=11), thursday + timedelta(hours=12)) == ["Reply today", False]
    saturday = thursday + timedelta(days=2, hours=19)
    assert due(saturday, saturday + timedelta(hours=1)) == ["Reply by Mon 09:00", False]
    assert due(evening, evening + timedelta(hours=25)) == ["Reply today", True]
    assert due(evening, evening + timedelta(hours=73)) == ["3 days old", True]
    monkeypatch.setattr(screens.settings_store, "business_days", lambda: [[False, "09:00", "18:00"]] * 7)
    assert due(evening, evening + timedelta(hours=1)) == ["Reply today", False]
    assert local_midnight(thursday.date()) == thursday
