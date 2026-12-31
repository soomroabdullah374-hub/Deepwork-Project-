"""What the server does by itself: send emails and notifications, remind people of their call back, ring back callers who found
every line busy, close what was left open, and delete what is only kept for a while.

While somebody uses the website, the app or the dashboard, it looks every 30 seconds. When nobody does, it stops asking the
database: Neon puts a database to sleep after five minutes without a question and only counts the hours it is awake (the free
plan has 400 of them a month, and a month has 720). The next look then comes when the next thing is due, or when somebody
is there again.
"""
import asyncio
import logging
import time
from datetime import datetime, timedelta

from . import db
from .services import app_auth, app_link, app_live, app_users, busy_line, callbacks, fin_voice, phone, push, visits
from .services import email as mail
from .timefmt import at_local, now, today_local

log = logging.getLogger("deepwork")

EVERY = 30          # seconds between two looks
QUIET = 240         # nobody needed the database for this long: leave it alone
AGAIN = timedelta(minutes=10)    # something is due but could not be done (Gmail's daily limit, Expo not reachable)


def clean_up() -> None:
    """Delete what is only kept for a while: website visits after 400 days, the sound of calls after 30 days in the app and 90
    on the phone line, old sign-in codes, and the log of notifications."""
    for prune in (visits.prune, app_users.prune_audio, app_auth.prune, push.prune, app_link.prune, phone.prune_recordings):
        _try(prune)


# (at most once in so many seconds, what to do)
JOBS = [
    (0, callbacks.send_reminders),
    (0, mail.daily_summary),
    (0, mail.send_pending),
    (0, push.send_pending),
    (0, busy_line.dial_due),
    (110, app_live.close_lost),
    (590, fin_voice.close_stale_calls),
    (590, push.check_receipts),
    (20 * 3600, clean_up),
]
_ran: dict = {}


def _try(job) -> bool:
    try:
        job()
        return True
    except Exception:   # one job that fails must not hold up the others; it is tried again by the next look
        log.exception("background work: %s", job.__name__)
        return False


def look() -> bool:
    """One round of all jobs. False when one of them failed."""
    ok = True
    for every, job in JOBS:
        t = time.monotonic()
        if t - _ran.get(job, float("-inf")) >= every:
            _ran[job] = t
            ok = _try(job) and ok
    return ok


def next_due() -> datetime:
    """When there is something to do again, if nobody needs the database until then: a reminder, an email or a notification to
    try once more, and in any case seven in the evening (the daily summary; and one look a day does the cleaning up)."""
    evening = f"{mail.DAILY_AT}:00"
    with db.tx() as c:
        r = c.execute(
            """SELECT now() AS now,
                 (SELECT min(t) FROM callbacks, unnest(ARRAY[slot_at - %s, slot_at - %s]) t
                   WHERE status = 'booked' AND NOT demo AND t > now()) AS reminder,
                 (SELECT min(coalesce(next_attempt_at, now())) FROM email_log WHERE status IN ('Queued', 'Retrying') AND NOT demo) AS email,
                 (SELECT min(next_try_at) FROM app_pushes WHERE sent_at IS NULL AND good_until > now() AND tries < %s) AS push,
                 (SELECT min(sent_at) + interval '15 minutes' FROM app_pushes
                   WHERE sent_at > now() - interval '1 day' AND tickets <> '[]'::jsonb) AS receipt,
                 EXISTS (SELECT 1 FROM busy_callbacks WHERE status IN ('waiting', 'calling')) AS ringing_back,
                 EXISTS (SELECT 1 FROM calls WHERE status = 'live' AND NOT demo) AS live""",
            (callbacks.HOUR, callbacks.QUARTER, push.TRIES)).fetchone()
        mail_works = mail.enabled(c)
    t = r["now"]
    tonight = at_local(today_local(), evening)
    due = [tonight if tonight > t else at_local(today_local() + timedelta(days=1), evening)]
    due += [x if x > t else t + AGAIN for x in (r["reminder"], r["email"] if mail_works else None, r["push"], r["receipt"]) if x]
    if r["ringing_back"]:
        due.append(t)
    if r["live"]:
        due.append(t + timedelta(minutes=3))    # a call the last server left behind counts as lost after three minutes
    return min(due)


async def _pause() -> None:
    await asyncio.sleep(EVERY)


async def run() -> None:
    """The loop beside the requests, until the server stops."""
    db.own_work.set(True)       # for this task and the threads it uses
    wake: datetime | None = None
    while True:
        somebody = db.quiet_for() < QUIET
        if somebody or wake is None or now() >= wake:
            ok = await asyncio.to_thread(look)
            wake = None
            if not somebody:    # everything they left behind is done: when is the next thing due?
                try:
                    wake = await asyncio.to_thread(next_due) if ok else now() + timedelta(minutes=5)
                except Exception:
                    log.exception("background work: next_due")
        await _pause()
