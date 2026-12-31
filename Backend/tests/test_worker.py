"""What the server does by itself, and that it leaves the database alone when nobody is there (so Neon can put it to sleep)."""
import asyncio
from contextvars import ContextVar
from datetime import datetime, timedelta, timezone

import pytest

from app import db, worker
from app.timefmt import at_local, now, today_local

START = datetime(2027, 1, 5, 3, 0, tzinfo=timezone.utc)
in_test: ContextVar[bool] = ContextVar("in_test", default=False)     # the server of the other tests has a loop of its own


def looks(monkeypatch, minutes: float, used: list[float], due: float | None = None, fails_until: float = -1) -> list[float]:
    """Runs the loop for so many pretended minutes and returns the minutes at which it looked. `used`: when somebody needed
    the database; `due`: when the next thing is due."""
    at, t = [], [0.0]
    real_quiet, real_now = db.quiet_for, worker.now

    def look():
        if in_test.get():
            at.append(t[0])
        return t[0] > fails_until

    async def pause():
        if not in_test.get():
            return await asyncio.sleep(worker.EVERY)
        t[0] += worker.EVERY / 60
        if t[0] > minutes:
            raise asyncio.CancelledError

    monkeypatch.setattr(worker, "look", look)
    monkeypatch.setattr(worker, "_pause", pause)
    monkeypatch.setattr(worker, "now", lambda: START + timedelta(minutes=t[0]) if in_test.get() else real_now())
    monkeypatch.setattr(worker, "next_due", lambda: START + timedelta(minutes=next(d for d in [due, 10_000] if d is not None and d > t[0])))
    monkeypatch.setattr(db, "quiet_for", lambda: (t[0] - max(u for u in used if u <= t[0])) * 60 if in_test.get() else real_quiet())

    async def go():
        in_test.set(True)
        with pytest.raises(asyncio.CancelledError):
            await worker.run()
    asyncio.run(go())
    return at


def test_it_looks_while_somebody_is_there_and_then_stops(monkeypatch):
    assert looks(monkeypatch, 60, used=[0]) == [i / 2 for i in range(9)]            # 4 minutes, and one last look


def test_it_starts_again_when_somebody_comes_back(monkeypatch):
    at = looks(monkeypatch, 60, used=[0, 30.2, 31])
    assert [x for x in at if x > 5] == [30.5 + i / 2 for i in range(10)]


def test_it_wakes_for_what_is_due(monkeypatch):
    assert [x for x in looks(monkeypatch, 90, used=[0], due=45) if x > 5] == [45.0]


def test_a_look_that_failed_is_repeated_soon(monkeypatch):
    assert [x for x in looks(monkeypatch, 30, used=[0], fails_until=11) if x >= 4] == [4, 9, 14]


def test_one_job_that_fails_does_not_stop_the_others(monkeypatch):
    done = []

    def broken():
        raise RuntimeError("no connection")

    monkeypatch.setattr(worker, "_ran", {})
    monkeypatch.setattr(worker, "JOBS", [(0, broken), (0, lambda: done.append("emails")), (600, lambda: done.append("clean up"))])
    assert worker.look() is False and worker.look() is False
    assert done == ["emails", "clean up", "emails"]     # the last one is not due again yet


def test_its_own_questions_do_not_count(client):
    db.one_row("SELECT 1 AS x")
    was = db._used
    mark = db.own_work.set(True)
    try:
        db.one_row("SELECT 1 AS x")
        assert db._used == was
    finally:
        db.own_work.reset(mark)
    db.one_row("SELECT 1 AS x")
    assert db._used > was


def test_the_hosts_check_leaves_the_database_alone(client, monkeypatch):
    def no(*a):
        raise AssertionError("the database was asked")
    monkeypatch.setattr(db, "open_pool", no)
    r = client.get("/api/up")
    assert r.status_code == 200 and r.json() == {"ok": True}


@pytest.fixture
def nothing_due(client):
    """Leftovers of other tests out of the way. (Demo rows never count.)"""
    db.run("UPDATE callbacks SET status = 'done' WHERE status = 'booked' AND NOT demo")
    db.run("UPDATE email_log SET demo = true WHERE status IN ('Queued', 'Retrying')")
    db.run("UPDATE busy_callbacks SET status = 'done' WHERE status IN ('waiting', 'calling')")
    db.run("UPDATE calls SET status = 'ended' WHERE status = 'live' AND NOT demo")
    db.run("DELETE FROM app_pushes")


def soon(t: datetime, minutes: float) -> bool:
    return abs((t - now()).total_seconds() - minutes * 60) < 20


def test_nothing_due_means_seven_in_the_evening(nothing_due):
    tonight = at_local(today_local(), "19:00")
    assert worker.next_due() in (tonight, tonight + timedelta(days=1)) and worker.next_due() > now()


def test_what_is_due_next(nothing_due, monkeypatch):
    seven = worker.next_due()
    slot = now() + timedelta(minutes=95)
    if (seven - now()).total_seconds() < 7200:
        pytest.skip("too close to seven in the evening")
    cb = db.one_row("INSERT INTO callbacks (name, phone, slot_at) VALUES ('Zed', '+92 300 7654321', %s) RETURNING id", (slot,))["id"]
    assert soon(worker.next_due(), 30)                                              # the reminder about an hour before
    db.run("UPDATE callbacks SET slot_at = now() + interval '40 minutes' WHERE id = %s", (cb,))
    assert soon(worker.next_due(), 25)                                              # and the one 15 minutes before
    db.run("UPDATE callbacks SET status = 'cancelled' WHERE id = %s", (cb,))
    assert worker.next_due() == seven

    # an email to try once more counts only when an account is connected: until then all of them wait
    mail = db.one_row("""INSERT INTO email_log (kind, to_email, status, subject, body, next_attempt_at)
                         VALUES ('Test', 'zed@example.com', 'Retrying', 's', 'b', now() + interval '8 minutes') RETURNING id""")["id"]
    assert worker.next_due() == seven
    monkeypatch.setattr(worker.mail, "enabled", lambda conn=None: True)
    assert soon(worker.next_due(), 8)
    db.run("UPDATE email_log SET next_attempt_at = now() - interval '1 hour' WHERE id = %s", (mail,))
    assert soon(worker.next_due(), 10)                                              # held back by Gmail's daily limit
    db.run("DELETE FROM email_log WHERE id = %s", (mail,))

    user = db.one_row("INSERT INTO app_users (email, name) VALUES ('zed.worker@example.com', 'Zed') RETURNING id")["id"]
    db.run("""INSERT INTO app_pushes (user_id, kind, title, body, link, next_try_at, good_until)
              VALUES (%s, 'message', 't', 'b', '/chat', now() + interval '2 minutes', now() + interval '1 hour')""", (user,))
    assert soon(worker.next_due(), 2)
    db.run("""UPDATE app_pushes SET sent_at = now(), tickets = '[["t1", "phone"]]' WHERE user_id = %s""", (user,))
    assert soon(worker.next_due(), 15)                                              # ask Expo whether it arrived
    db.run("DELETE FROM app_users WHERE id = %s", (user,))

    db.run("INSERT INTO busy_callbacks (phone, call_sid) VALUES ('+923007654321', 'CAworker')")
    assert soon(worker.next_due(), 0)                                               # Fin rings them back as soon as a line is free
    db.run("DELETE FROM busy_callbacks WHERE call_sid = 'CAworker'")
    assert worker.next_due() == seven
