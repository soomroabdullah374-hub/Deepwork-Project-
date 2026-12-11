"""Call-back bookings: which times are free, and booking one."""
import re
from datetime import date, datetime, timedelta

from psycopg import errors

from .. import db
from ..timefmt import WEEKDAYS, MONTHS, at_local, local, now, today_local
from . import email as mail
from . import settings_store


class SlotTaken(Exception):
    pass


class BadSlot(Exception):
    pass


def availability(start: date | None = None, days: int = 14) -> dict:
    start = start or today_local()
    end = start + timedelta(days=days)
    rows = db.all_rows(
        "SELECT slot_at FROM callbacks WHERE status = 'booked' AND slot_at >= %s AND slot_at < %s",
        (at_local(start, "00:00"), at_local(end, "00:00")))
    t = local(now())
    return {
        "now": t.strftime("%Y-%m-%d %H:%M"),
        "weekday": t.weekday(),  # 0 Monday
        "taken": sorted(local(r["slot_at"]).strftime("%Y-%m-%d %H:%M") for r in rows),
        "days": settings_store.business_days(),  # Monday..Sunday: [open?, opens, closes]
    }


def _check(d: date, hhmm: str) -> datetime:
    if not re.fullmatch(r"\d\d:\d\d", hhmm):
        raise BadSlot("Pick a time.")
    slot = at_local(d, hhmm)
    if slot < now() + timedelta(minutes=30):
        raise BadSlot("That time has passed. Please pick a later one.")
    if d > today_local() + timedelta(days=60):
        raise BadSlot("Please pick a day in the next two months.")
    on, opens, closes = (settings_store.business_days() + [[0, "09:00", "18:00"]] * 7)[d.weekday()]
    if not on:
        raise BadSlot("The studio is closed that day. Please pick another.")
    if not (opens <= hhmm < closes):
        raise BadSlot(f"Please pick a time between {opens} and {closes}.")
    return slot


def label(slot: datetime) -> str:
    t = local(slot)
    return f"{WEEKDAYS[t.weekday()]} {t.day} {MONTHS[t.month - 1]} at {t:%H:%M}"


def book(*, name: str, phone: str, day: date, hhmm: str, topic: str = "", source: str = "website") -> dict:
    slot = _check(day, hhmm)
    when = label(slot)
    digits = re.sub(r"\D", "", phone)
    if len(digits) < 10:
        raise BadSlot("Enter a phone number with at least 10 digits.")
    name = (name or "").strip() or "Website visitor"
    try:
        with db.tx() as c:
            facts = [["About", topic or "Not given"], ["Booked by", "Website" if source != "phone" else "Fin, on a call"], ["Wants", when]]
            ini = "".join(w[0] for w in name.split()[:2]).upper() or "?"
            first = name.split()[0]
            me = settings_store.owner_first_name(c)
            replies = [
                f"Hi {first}, thanks for booking a call. I'll ring you on {when}. {me}, DeepWork",
                f"Hello {first}. Confirming our call on {when}. If another time suits better, reply with it. {me}",
                f"Hi {first}! Speak soon, {when}. {me}",
            ]
            inbox = c.execute(
                """INSERT INTO inbox_messages (kind, name, phone, contact, body, facts, replies, data)
                   VALUES ('Call back', %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
                (name, phone.strip(), phone.strip(), f"Asked for a call back on {when}." + (f" Topic: {topic}." if topic else ""),
                 db.jsonb(facts), db.jsonb(replies), db.jsonb({"ini": ini, "call": True, "slot": slot.isoformat()}))).fetchone()
            row = c.execute(
                "INSERT INTO callbacks (name, phone, topic, slot_at, source, inbox_id) VALUES (%s, %s, %s, %s, %s, %s) RETURNING id",
                (name, phone.strip(), topic, slot, source, inbox["id"])).fetchone()
            mail.callback_email(c, name, phone.strip(), when, topic)
    except errors.UniqueViolation:
        raise SlotTaken("That time was just booked. Please pick another.")
    return {"id": row["id"], "when": when, "slot": local(slot).strftime("%Y-%m-%d %H:%M")}
