"""Every line busy: the caller hears a short message and Fin rings them back when a line is free.

The dashboard's Live screen promises it: "If all 5 lines are busy, new callers hear a short message and Fin calls them
back within 10 minutes." Fin tries up to three times, a few minutes apart. When nobody picks up, or no line comes free
within half an hour, the call back goes to the inbox for a person, and the owner hears about it as for any call back.

  POST /api/voice/incoming               counts the lines; a caller who finds them all busy is queued here (queue)
  main.py, every 30 seconds              rings the callers who have waited longest, one per free line (dial_due)
  POST /api/voice/busy-callback/answer   the caller picked up: Fin takes the call, as it does an incoming one (connect)
  POST /api/voice/busy-callback/status   the call back ended without reaching Fin: ring again later, or hand it over (ended)
"""
import logging
import re
from datetime import timedelta

from psycopg import Connection

from .. import db
from ..config import get_settings
from ..timefmt import hhmm
from . import email as mail
from . import phone, settings_store

log = logging.getLogger("deepwork.busy")

LINES = 5                                  # callers Fin talks to at once: the dashboard's switchboard has five lines
MAX_ATTEMPTS = 3
RETRY_AFTER = timedelta(minutes=3)
RING_SECONDS = 25
GIVE_UP_AFTER = timedelta(minutes=30)      # no line came free for this long: a person calls back instead
NO_REPORT_AFTER = timedelta(minutes=4)     # a call back Twilio never reported on counts as not answered
LOCK = 724_201                             # advisory lock: counting the lines and taking one happen one at a time

BUSY_MESSAGE = ("Thanks for calling DeepWork. All our lines are busy right now. Fin, our automated assistant, "
                "will call you back on this number within 10 minutes. Goodbye.")
BUSY_WITHHELD = ("Thanks for calling DeepWork. All our lines are busy right now, and your number is hidden, so we "
                 "can't call you back. Please call again in a few minutes. Goodbye.")
GREETING = ("Hi, this is Fin, the automated assistant at DeepWork, calling you back because our lines were busy when you rang. "
            "This call may be recorded. How can I help you today?")
VOICEMAIL = ("Hi, this is Fin, the automated assistant at DeepWork, returning your call. Our lines were busy when you rang. "
             "We will try you again shortly, or call us back any time. Goodbye.")
# Twilio's stand-ins for a caller who hid their number
WITHHELD = {"266696687", "86282452253", "7378742833", "2562533", "8656696"}
NOT_REACHED = {"busy": "Their line was busy.", "no-answer": "Nobody answered.", "failed": "The call could not be connected.",
               "canceled": "The call was cancelled.", "completed": "Their voicemail answered."}


def callable_number(raw: str) -> str:
    """The caller's number as Twilio dials it, or "" when they hid it."""
    text = (raw or "").strip()
    digits = re.sub(r"\D", "", text)
    if not text.startswith("+") or len(digits) < 8 or digits in WITHHELD:
        return ""
    return "+" + digits


def lines_in_use(c: Connection) -> int:
    """Calls Fin is on, and call backs that are ringing."""
    live = c.execute("SELECT count(*) AS n FROM calls WHERE status = 'live' AND NOT analysis ? 'team_call'").fetchone()["n"]
    ringing = c.execute("SELECT count(*) AS n FROM busy_callbacks WHERE status = 'calling'").fetchone()["n"]
    return live + ringing


def line_free(c: Connection) -> bool:
    """Inside the transaction that records a new call: is a line free for it? The lock is held until the transaction
    ends, so two calls arriving together can't both take the last line."""
    c.execute("SELECT pg_advisory_xact_lock(%s)", (LOCK,))
    return lines_in_use(c) < LINES


def queue(c: Connection, number: str, name: str | None, incoming_sid: str) -> bool:
    """Note a caller who found every line busy. False when Fin can't ring them back (they hid their number).
    Ringing again while they wait does not queue a second call back."""
    to = callable_number(number)
    if not to:
        return False
    if not c.execute("SELECT 1 AS x FROM busy_callbacks WHERE phone = %s AND status IN ('waiting', 'calling')", (to,)).fetchone():
        c.execute("INSERT INTO busy_callbacks (phone, name, incoming_sid) VALUES (%s, %s, %s) ON CONFLICT (incoming_sid) DO NOTHING",
                  (to, name, incoming_sid or None))
    return True


def got_through(c: Connection, number: str) -> None:
    """The caller rang again and Fin answered: their call back is no longer needed."""
    to = callable_number(number)
    if to:
        c.execute("UPDATE busy_callbacks SET status = 'cancelled' WHERE phone = %s AND status = 'waiting'", (to,))


def waiting() -> int:
    """Callers waiting for Fin to ring them back (the Live screen says how many)."""
    return db.one_row("SELECT count(*) AS n FROM busy_callbacks WHERE status IN ('waiting', 'calling')")["n"]


def _fin_can_ring() -> bool:
    from . import fin_voice   # here, not at the top: fin_voice loads the AI client
    s = get_settings()
    return s.voice_enabled and s.llm_enabled and bool(s.twilio_phone_number) and not fin_voice.is_paused()


def dial_due() -> int:
    """Ring the callers who have waited longest, one per free line. Runs every 30 seconds. Returns how many rang."""
    handed = False
    with db.tx() as c:
        c.execute("SELECT pg_advisory_xact_lock(%s)", (LOCK,))
        for r in c.execute("SELECT id FROM busy_callbacks WHERE status = 'calling' AND last_attempt_at < now() - %s",
                           (NO_REPORT_AFTER,)).fetchall():
            handed |= _not_reached(c, r["id"], "The call back did not connect.")
        if not _fin_can_ring():
            # Fin was paused or switched off after these callers were promised a call: a person rings them instead
            for r in c.execute("SELECT id FROM busy_callbacks WHERE status = 'waiting'").fetchall():
                handed |= _hand_over(c, r["id"], "Fin was switched off before it could ring them back.")
            due = []
        else:
            for r in c.execute("SELECT id FROM busy_callbacks WHERE status = 'waiting' AND created_at < now() - %s",
                               (GIVE_UP_AFTER,)).fetchall():
                handed |= _hand_over(c, r["id"], "No line came free within half an hour.")
            free = LINES - lines_in_use(c)
            due = c.execute("""SELECT id, phone FROM busy_callbacks WHERE status = 'waiting'
                                 AND (last_attempt_at IS NULL OR last_attempt_at < now() - %s)
                               ORDER BY created_at LIMIT %s""", (RETRY_AFTER, max(0, free))).fetchall()
            for r in due:
                c.execute("""UPDATE busy_callbacks SET status = 'calling', attempts = attempts + 1, last_attempt_at = now(),
                                    call_sid = NULL WHERE id = %s""", (r["id"],))
    rang = 0
    for r in due:
        sid = phone.place_call_url(r["phone"], phone.public_url("/api/voice/busy-callback/answer", {"cb": r["id"]}),
                                   status_url=phone.public_url("/api/voice/busy-callback/status", {"cb": r["id"]}),
                                   ring_seconds=RING_SECONDS, voicemail_check=True)
        with db.tx() as c:
            if sid:
                c.execute("UPDATE busy_callbacks SET call_sid = %s WHERE id = %s AND status = 'calling' AND call_sid IS NULL", (sid, r["id"]))
                rang += 1
            else:
                handed |= _not_reached(c, r["id"], "The call back could not be placed.")
    if handed:
        mail.send_pending()
    return rang


def connect(bid: int, sid: str, agent: dict) -> str | None:
    """The caller picked up Fin's call back: a live call record for Fin to work on, as for an incoming call.
    None when this call back is not the one ringing (it was answered already, or handed to a person)."""
    from . import fin_voice
    with db.tx() as c:
        r = c.execute("SELECT * FROM busy_callbacks WHERE id = %s FOR UPDATE", (bid,)).fetchone()
        if r and r["status"] == "done" and r["call_ref"] and r["call_sid"] == sid:
            return r["call_ref"]   # Twilio asked again about the same call
        if not r or r["status"] != "calling" or (r["call_sid"] and r["call_sid"] != sid):
            return None
        ref = fin_voice.open_call(c, sid=sid, caller=r["phone"], name=r["name"], greeting=GREETING, agent=agent,
                                  extra={"callback": "busy"})
        c.execute("UPDATE busy_callbacks SET status = 'done', call_sid = %s, call_ref = %s WHERE id = %s", (sid, ref, bid))
    return ref


def ended(bid: int, sid: str, status: str) -> None:
    """Twilio's last word on a call back. If it never reached Fin (no answer, busy, a voicemail), ring again later."""
    with db.tx() as c:
        r = c.execute("SELECT status, call_sid FROM busy_callbacks WHERE id = %s FOR UPDATE", (bid,)).fetchone()
        if not r or r["status"] != "calling" or (r["call_sid"] and sid and r["call_sid"] != sid):
            return   # Fin is on the call (or was), or this is about an earlier try
        _not_reached(c, bid, NOT_REACHED.get(status, "Nobody answered."))


def _not_reached(c: Connection, bid: int, why: str) -> bool:
    """One try failed: back in the queue, or to a person after the last try. True when it went to a person."""
    r = c.execute("SELECT attempts FROM busy_callbacks WHERE id = %s", (bid,)).fetchone()
    if r and r["attempts"] >= MAX_ATTEMPTS:
        return _hand_over(c, bid, f"Fin rang {r['attempts']} times. {why}")
    c.execute("UPDATE busy_callbacks SET status = 'waiting' WHERE id = %s AND status = 'calling'", (bid,))
    return False


def _hand_over(c: Connection, bid: int, why: str) -> bool:
    """A person calls back instead: a call back to make in the inbox, and an alert as the owner chose in Settings."""
    r = c.execute("SELECT * FROM busy_callbacks WHERE id = %s FOR UPDATE", (bid,)).fetchone()
    if not r or r["status"] in ("done", "handed", "cancelled"):
        return False
    name = r["name"] or "Caller on " + r["phone"]
    rang = hhmm(r["created_at"])
    body = f"Rang at {rang} while every line was busy and was promised a call back. {why} Please call them back."
    me = settings_store.owner_first_name(c)
    first = " " + r["name"].split()[0] if r["name"] else ""
    replies = [f"Hi{first}, this is {me} from DeepWork returning your call. Sorry our lines were busy. When is a good time to talk?",
               f"Hello{first}, {me} from DeepWork here. You rang while we were busy. How can we help?",
               f"Hi{first}! Sorry we missed you earlier. {me}, DeepWork"]
    facts = [["About", "All lines were busy"], ["Rang at", rang], ["Fin rang back", f"{r['attempts']} time" + ("" if r["attempts"] == 1 else "s")]]
    ini = "".join(w[0] for w in (r["name"] or "").split()[:2]).upper() or "?"
    inbox = c.execute("""INSERT INTO inbox_messages (kind, name, phone, contact, body, facts, replies, data)
                         VALUES ('Call back', %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
                      (name, r["phone"], r["phone"], body, db.jsonb(facts), db.jsonb(replies),
                       db.jsonb({"ini": ini, "call": True}))).fetchone()
    c.execute("UPDATE busy_callbacks SET status = 'handed', inbox_id = %s WHERE id = %s", (inbox["id"], bid))
    mail.busy_line_email(c, name, r["phone"], body)
    log.info("busy call back %s handed to a person: %s", bid, why)
    return True
