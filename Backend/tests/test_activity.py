"""The About page's "Happening now" list (GET /api/public/studio-feed): real events, nothing that names a customer."""
import re
from datetime import timedelta

from app import db
from app.services import orders
from app.timefmt import local, now


def _call(status, outcome=None, topics=None, fields=None, started=None, name="Caller Person", phone="+923001110000"):
    n = db.one_row("SELECT nextval('call_ref_seq') AS n")["n"]
    db.run("""INSERT INTO calls (ref, provider_sid, status, caller_phone, caller_name, outcome, topics, title, started_at, analysis)
              VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
           (f"c_{n:04d}", f"CA_feed_{n}", status, phone, name, outcome or "", topics or [], "Late order DW-2026-0050", started or now(),
            db.jsonb({"fields": fields or [], "intents": []})))


def test_happening_now_lists_real_events_without_naming_customers(client):
    _call("ended", "Question answered", ["Complaint", "Pricing"], name="Zubair Hasan", phone="+923001112222")
    _call("ended", "Handed to a person", ["Refund"], started=now() - timedelta(minutes=5))
    _call("ended", "Hung up early", ["No topic"], started=now() - timedelta(minutes=6))
    _call("ended", "Question answered", ["Hours"], started=now() - timedelta(days=4))       # too old to be "now"
    _call("live", fields=[["Service", "Logo and Brand Kit (GFX-001)"], ["Name", "Zubair Hasan"]])
    with db.tx() as c:
        o = orders.create_order(c, name="Rukhsana Javed", source="Website", items=[("Landing Page", 45000)],
                                email="rukhsana@example.com", phone="+923004443333")
        orders.move(c, o["number"], "Confirmed", "Amina Khan")
        slot = local(now() + timedelta(days=1)).replace(hour=17, minute=0, second=0, microsecond=0)
        c.execute("INSERT INTO callbacks (name, phone, slot_at, source) VALUES ('Rukhsana Javed', '+923004443333', %s, 'assistant')", (slot,))

    r = client.get("/api/public/studio-feed")
    assert r.status_code == 200 and "max-age" in r.headers["cache-control"]
    events = r.json()["events"]
    texts = [e["t"] for e in events]
    assert "Fin booked a call back for tomorrow at 5 pm" in texts
    assert "Fin is on a call about the Logo and Brand Kit" in texts
    assert "Amina confirmed an order for the Landing Page" in texts
    assert "A request for the Landing Page came in online" in texts
    assert "Fin answered a question about pricing" in texts            # the complaint topic is skipped
    assert "Fin put a caller through to the team" in texts
    assert not any("hours" in t for t in texts)                        # four days ago
    assert len(events) <= 8 and [e["at"] for e in events] == sorted((e["at"] for e in events), reverse=True)
    assert {e["kind"] for e in events} <= {"call", "order", "callback"}

    # nothing that names or reaches a customer, whatever is in the database
    blob = r.text
    assert not re.search(r"DW-\d{4}-\d{4}|@|\+92|\d{7,}", blob.replace(events[0]["at"], ""))
    people = {row["n"] for row in db.all_rows("""SELECT customer_name AS n FROM orders UNION SELECT caller_name FROM calls
                                                 WHERE caller_name IS NOT NULL UNION SELECT name FROM callbacks""")}
    assert not [p for p in people if p and p in blob]
