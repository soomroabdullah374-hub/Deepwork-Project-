"""Call-back bookings: which times are free, booking one, and moving it ("Change the time")."""
import hashlib
import hmac
import logging
import re
from datetime import date, datetime, timedelta

from psycopg import errors

from .. import db
from ..config import get_settings
from ..timefmt import WEEKDAYS, MONTHS, at_local, local, now, today_local
from . import email as mail
from . import phone, settings_store

log = logging.getLogger("deepwork.callbacks")


ANON = "Website visitor"   # a booking made without a name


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


def booking_key(callback_id: int) -> str:
    """Kept by the page that made the booking, so it can move that booking later; nobody else can."""
    return hmac.new(get_settings().secret_key.encode(), f"callback:{callback_id}".encode(), hashlib.sha256).hexdigest()[:32]


IN_APP = "In the DeepWork app"   # shown where a phone number would be, for a call that rings in the app
BOOKED_BY = {"phone": "Fin, on a call", "app": "The DeepWork app", "app-call": "Fin, on a call in the app"}


def _texts(c, name: str, when: str, topic: str, source: str, was: str | None = None, way: str = "phone", note: str = "") -> tuple[list, list, str]:
    """The inbox message's facts, the replies drafted for the owner, and the caller's initials."""
    facts = [["About", topic or "Not given"], ["Booked by", BOOKED_BY.get(source, "Website")], ["Wants", when]]
    if way == "app":
        facts.append(["Call them", IN_APP])
    if note:
        facts.append(["Note", note])
    if was:
        facts.append(["Was", was])
    ini = "".join(w[0] for w in name.split()[:2]).upper() or "?"
    first = "" if name == ANON else " " + name.split()[0]
    me = settings_store.owner_first_name(c)
    replies = [
        f"Hi{first}, thanks for booking a call. I'll ring you on {when}. {me}, DeepWork",
        f"Hello{first}. Confirming our call on {when}. If another time suits better, reply with it. {me}",
        f"Hi{first}! Speak soon, {when}. {me}",
    ]
    return facts, replies, ini


def _body(when: str, topic: str, note: str, was: str | None = None) -> str:
    said = f"Moved their call back to {when} (was {was})." if was else f"Asked for a call back on {when}."
    return said + (f" Topic: {topic}." if topic else "") + (f" {note.strip()}" if note.strip() else "")


def book(*, name: str, phone: str, day: date, hhmm: str, topic: str = "", source: str = "website",
         replaces: int | None = None, key: str = "", email: str | None = None, user_id: int | None = None,
         way: str = "phone", note: str = "", call_ref: str | None = None) -> dict:
    """Book a call back. With `replaces` and its key (from the earlier booking's answer), that booking moves to the
    new time instead, so the team still has one call to make. way "app": it rings in the DeepWork app of `user_id`,
    so no phone number is needed. With an email address, the confirmation and a reminder go there."""
    slot = _check(day, hhmm)
    when = label(slot)
    digits = re.sub(r"\D", "", phone)
    if way == "app":
        if not user_id:
            raise BadSlot("Sign in to the app to book a call in the app.")
        phone = phone if len(digits) >= 10 else ""
    elif len(digits) < 10:
        raise BadSlot("Enter a phone number with at least 10 digits.")
    name = (name or "").strip() or ANON
    phone, note = phone.strip(), " ".join((note or "").split())
    if replaces and key and hmac.compare_digest(str(key), booking_key(replaces)):
        moved = _move(replaces, name=name, number=phone, slot=slot, when=when, topic=topic, source=source, way=way, note=note)
        if moved:
            return moved
    contact = IN_APP if way == "app" else phone
    try:
        with db.tx() as c:
            facts, replies, ini = _texts(c, name, when, topic, source, way=way, note=note)
            row = c.execute(
                """INSERT INTO callbacks (name, phone, topic, slot_at, source, email, user_id, way, note, call_ref)
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
                (name, phone, topic, slot, source, email, user_id, way, note, call_ref)).fetchone()
            inbox = c.execute(
                """INSERT INTO inbox_messages (kind, name, phone, email, contact, body, facts, replies, data)
                   VALUES ('Call back', %s, %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
                (name, phone or None, email, contact, _body(when, topic, note), db.jsonb(facts), db.jsonb(replies),
                 db.jsonb({"ini": ini, "call": True, "slot": slot.isoformat(), "way": way, "callback_id": row["id"]}))).fetchone()
            c.execute("UPDATE callbacks SET inbox_id = %s WHERE id = %s", (inbox["id"], row["id"]))
            mail.callback_email(c, name, contact, when, topic)
            if email:
                mail.callback_booked_email(c, email, "" if name == ANON else name, when, settings_store.owner_name(c))
    except errors.UniqueViolation:
        raise SlotTaken("That time was just booked. Please pick another.")
    return {"id": row["id"], "when": when, "slot": local(slot).strftime("%Y-%m-%d %H:%M"), "key": booking_key(row["id"])}


def _move(cid: int, *, name: str, number: str, slot: datetime, when: str, topic: str, source: str, way: str = "phone",
          note: str = "") -> dict | None:
    """Move a booking that is still to come: the same booking and the same inbox message, back on the open list.
    None when there is nothing to move (the call happened, or the team cancelled it): the caller then books afresh."""
    try:
        with db.tx() as c:
            old = c.execute("SELECT * FROM callbacks WHERE id = %s AND status = 'booked' AND NOT demo AND slot_at > now() FOR UPDATE",
                            (cid,)).fetchone()
            if not old:
                return None
            if name == ANON:
                name = old["name"]
            was = label(old["slot_at"])
            contact = IN_APP if way == "app" else number
            c.execute("""UPDATE callbacks SET slot_at = %s, topic = %s, phone = %s, name = %s, way = %s, note = %s, created_at = now(),
                                reminded_at = NULL, emailed_at = NULL, pushed_at = NULL WHERE id = %s""",
                      (slot, topic, number, name, way, note, cid))
            if old["inbox_id"]:
                facts, replies, ini = _texts(c, name, when, topic, source, was, way, note)
                c.execute(
                    """UPDATE inbox_messages SET name = %s, phone = %s, contact = %s, body = %s, facts = %s, replies = %s,
                              data = data || %s, status = 'open', handled_at = NULL, handled_by = NULL
                       WHERE id = %s""",
                    (name, number or None, contact, _body(when, topic, note, was), db.jsonb(facts), db.jsonb(replies),
                     db.jsonb({"ini": ini, "slot": slot.isoformat(), "way": way, "callback_id": cid}), old["inbox_id"]))
            mail.callback_email(c, name, contact, when, topic, was=was)
            if old["email"]:
                mail.callback_booked_email(c, old["email"], "" if name == ANON else name, when, settings_store.owner_name(c))
    except errors.UniqueViolation:
        raise SlotTaken("That time was just booked. Please pick another.")
    return {"id": cid, "when": when, "slot": local(slot).strftime("%Y-%m-%d %H:%M"), "key": booking_key(cid), "moved": True}


HOUR = timedelta(minutes=65)     # "You will get a reminder one hour before"


def send_reminders() -> int:
    """Remind people of the call back they booked: by email an hour before (when we know their address) and by text.
    Bookings made inside that window get no reminder: they were just told the time."""
    return email_reminders() + text_reminders()


def email_reminders() -> int:
    rows = db.all_rows("""SELECT id FROM callbacks WHERE status = 'booked' AND email IS NOT NULL AND emailed_at IS NULL AND NOT demo
                          AND slot_at > now() AND slot_at <= now() + %s AND created_at < slot_at - %s ORDER BY slot_at LIMIT 20""", (HOUR, HOUR))
    sent = 0
    for r in rows:
        with db.tx() as c:
            # claim it first, so two workers never write to the same person twice
            b = c.execute("UPDATE callbacks SET emailed_at = now() WHERE id = %s AND emailed_at IS NULL RETURNING *", (r["id"],)).fetchone()
            if b:
                mail.callback_reminder_email(c, b["email"], "" if b["name"] == ANON else b["name"], f"{local(b['slot_at']):%H:%M}",
                                             settings_store.owner_name(c))
                sent += 1
    return sent


def text_reminders() -> int:
    """Text each caller before their call back, once: the hour before ("You'll get a text the hour before"), or 15
    minutes before for times booked in the chat, which promises that. Without Twilio, nothing is sent."""
    if not phone.sms_enabled():
        return 0
    rows = db.all_rows(
        """SELECT id, name, phone, slot_at FROM (
             SELECT *, CASE WHEN source = 'assistant' THEN interval '15 minutes' ELSE interval '65 minutes' END AS lead
             FROM callbacks WHERE status = 'booked' AND way = 'phone' AND reminded_at IS NULL AND NOT demo AND slot_at > now()) b
           WHERE slot_at <= now() + lead AND created_at < slot_at - lead
           ORDER BY slot_at LIMIT 20""")
    sent = 0
    for r in rows:
        # claim it first, so two workers never text the same person twice
        if not db.one_row("UPDATE callbacks SET reminded_at = now() WHERE id = %s AND reminded_at IS NULL RETURNING id", (r["id"],)):
            continue
        me = settings_store.owner_first_name()
        body = (f"DeepWork: {me} will call you today at {local(r['slot_at']):%H:%M}, as booked. "
                "To change the time, reply to this text.")
        if phone.send_sms(r["phone"], body):
            sent += 1
        else:
            log.warning("call back reminder %s could not be sent", r["id"])
    return sent


def reply_by_text(number: str, text: str) -> dict:
    """A text to the studio's number, usually a caller answering their reminder: it goes to the inbox."""
    e164 = phone.to_e164(number)
    match = None
    for b in db.all_rows("""SELECT id, name, phone, slot_at FROM callbacks WHERE status = 'booked'
                            AND slot_at > now() - interval '2 hours' ORDER BY slot_at"""):
        if phone.to_e164(b["phone"]) == e164:
            match = b
            break
    name = match["name"] if match else number
    facts = [["Came from", "Text message"]]
    if match:
        facts.append(["Booked call", label(match["slot_at"])])
    with db.tx() as c:
        me = settings_store.owner_first_name(c)
        first = name.split()[0] if match and name != ANON else ""
        hi = f"Hi {first}," if first else "Hi,"
        replies = [f"{hi} no problem. What time suits you better? {me}, DeepWork",
                   f"Thanks for letting me know. I'll call you then. {me}"]
        row = c.execute(
            """INSERT INTO inbox_messages (kind, name, phone, contact, body, facts, replies, data)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
            ("Call back" if match else "Message", name, number, number, text.strip()[:2000], db.jsonb(facts), db.jsonb(replies),
             db.jsonb({"ini": "".join(w[0] for w in name.split()[:2]).upper() if match else "TX", "call": True,
                       "callback_id": match["id"] if match else None}))).fetchone()
        mail.message_email(c, name, number, "a text message", text.strip()[:2000])
    return {"id": row["id"], "callback": match["id"] if match else None}
