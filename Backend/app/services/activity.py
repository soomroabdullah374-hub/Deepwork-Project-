"""What Fin and the team did lately: "Happening now" on the website's About page (GET /api/public/studio-feed).

Public, so only what a stranger may read: the kind of work and when. Never a customer's name, phone number,
email or order number. Team members appear by first name, as they do on the About page.
"""
import re
from datetime import datetime, timedelta

from .. import db
from ..timefmt import local, now

HOURS = 72     # older events are not "happening now"
LIMIT = 8
# topics that are nobody else's business, or not news to share
PRIVATE_TOPIC = re.compile(r"complain|late|refund|cancel|angry|upset|problem|issue|wrong|no topic|personal", re.I)


def _short(name: str | None) -> str:
    """"Video edit (per minute)" -> "Video edit"."""
    return re.sub(r"\s*\(.*\)$", "", (name or "").strip())


def _first(actor: str | None) -> str:
    """A team member's first name; "" for Fin and the website."""
    a = (actor or "").strip()
    return "" if not a or a in ("Fin", "Website", "System") else a.split()[0]


def _clock(t: datetime) -> str:
    """17:00 -> "5 pm", 10:30 -> "10:30 am", as the design writes times."""
    h, half = t.hour % 12 or 12, "am" if t.hour < 12 else "pm"
    return f"{h} {half}" if t.minute == 0 else f"{h}:{t.minute:02d} {half}"


def _when(slot: datetime) -> str:
    """A call back's time: "5 pm" today, "tomorrow at 5 pm", or "Monday at 5 pm"."""
    t = local(slot)
    days = (t.date() - local(now()).date()).days
    if days == 0:
        return _clock(t)
    if days == 1:
        return "tomorrow at " + _clock(t)
    return t.strftime("%A") + " at " + _clock(t)


def recent() -> list[dict]:
    """The newest events of the last three days, newest first: {"t": text, "at": ISO time, "kind": call|order|callback}."""
    since = now() - timedelta(hours=HOURS)
    out: list[tuple[datetime, str, str]] = []
    with db.tx() as c:
        for r in c.execute("""SELECT started_at, status, outcome, topics, analysis FROM calls
                              WHERE started_at >= %s AND status IN ('live', 'ended') ORDER BY started_at DESC LIMIT %s""",
                           (since, LIMIT)).fetchall():
            if r["status"] == "live":
                fields = {f[0]: f[1] for f in (r["analysis"] or {}).get("fields", []) if isinstance(f, list) and len(f) > 1}
                topic = _short(fields.get("Service"))
                out.append((r["started_at"], "call", "Fin is on a call" + (" about the " + topic if topic else "")))
            elif r["outcome"] == "Handed to a person":
                out.append((r["started_at"], "call", "Fin put a caller through to the team"))
            elif r["outcome"] == "Question answered":
                # the summary's topic words ("Pricing", "Hours"); never a complaint, and never the title (it can hold an order number)
                topic = next((t for t in (r["topics"] or []) if t and not PRIVATE_TOPIC.search(t)), "")
                out.append((r["started_at"], "call", "Fin answered a question about " + topic.lower() if topic else "Fin answered a call"))
            # an order taken or a call back booked shows as that order or call back; a caller who hung up early is left out
        for r in c.execute("""SELECT e.created_at, e.kind, e.to_status, e.actor, o.source,
                                     (SELECT name FROM order_items i WHERE i.order_id = o.id ORDER BY position, id LIMIT 1) AS item
                              FROM order_events e JOIN orders o ON o.id = e.order_id
                              WHERE e.created_at >= %s AND o.status <> 'Cancelled'
                                AND (e.kind = 'created' OR (e.kind = 'status' AND e.to_status IN ('Confirmed', 'Delivered')))
                              ORDER BY e.created_at DESC LIMIT %s""", (since, LIMIT)).fetchall():
            item = _short(r["item"])
            what = "the " + item if item else "a project"
            who = _first(r["actor"])
            if r["kind"] == "created":
                text = (f"Fin took an order for {what} on the phone" if r["source"] == "Phone"
                        else f"A request for {what} came in online" if r["source"] == "Website"
                        else f"An order for {what} came in through the app" if r["source"] == "App"
                        else f"An order for {what} came in by email")
            elif r["to_status"] == "Confirmed":
                text = f"{who} confirmed an order for {what}" if who else f"An order for {what} was confirmed"
            else:
                text = f"{who} delivered {what}" if who else f"{what[0].upper()}{what[1:]} was delivered"
            out.append((r["created_at"], "order", text))
        for r in c.execute("""SELECT created_at, slot_at, source FROM callbacks WHERE created_at >= %s AND status <> 'cancelled'
                              ORDER BY created_at DESC LIMIT %s""", (since, LIMIT)).fetchall():
            by_fin = r["source"] in ("assistant", "phone", "app-call")
            out.append((r["created_at"], "callback",
                        ("Fin booked a call back for " if by_fin else "A call back was booked for ") + _when(r["slot_at"])))
    out.sort(key=lambda e: e[0], reverse=True)
    return [{"t": t, "at": at.isoformat(), "kind": k} for at, k, t in out[:LIMIT]]
