"""The dashboard's screens repeat their questions all day: what has not changed must not leave the database again."""
from datetime import timedelta

import pytest

from app import db
from app.timefmt import now


@pytest.fixture
def sent(monkeypatch, client):
    """Every question that is asked, in order."""
    import psycopg
    asked = []
    real = psycopg.Cursor.execute

    def execute(self, query, *args, **kw):
        asked.append(str(query))
        return real(self, query, *args, **kw)

    monkeypatch.setattr(psycopg.Cursor, "execute", execute)
    return asked


@pytest.fixture
def email():
    row = db.one_row("""INSERT INTO email_log (kind, to_email, subject, body, html, status) VALUES
                        ('Customer update', 'kept@bloom.example', 'Kept', 'As it was', '<p>As it was</p>', 'Queued') RETURNING id""")
    yield row["id"]
    db.run("DELETE FROM email_log WHERE id = %s", (row["id"],))


SQL = "SELECT id, subject, body FROM email_log WHERE to_email = %s ORDER BY id"


def test_rows_are_sent_again_only_when_one_of_them_changed(sent, email):
    def ask():
        sent.clear()
        with db.tx() as c:
            rows = db.kept(c, SQL, ("kept@bloom.example",))
        return rows, SQL in sent
    assert ask() == ([{"id": email, "subject": "Kept", "body": "As it was"}], True)
    rows, again = ask()
    assert not again                            # only the fingerprint was asked for
    rows[0]["body"] = "changed by whoever got the rows"
    assert ask()[0][0]["body"] == "As it was"   # what is kept stays as it is
    db.run("UPDATE email_log SET body = 'As it is now' WHERE id = %s", (email,))
    assert ask() == ([{"id": email, "subject": "Kept", "body": "As it is now"}], True)
    db.run("DELETE FROM email_log WHERE id = %s", (email,))
    assert ask() == ([], True)


def test_what_is_kept_does_not_grow(client, email):
    with db.tx() as c:
        for k in range(db.KEEP + 5):
            assert db.kept(c, f"SELECT {k} AS n") == [{"n": k}]
    assert len(db._kept) <= db.KEEP


def test_heavy_screens_ask_once_and_then_only_whether_something_changed(client, auth, sent, email):
    def rows_of(name, table):
        """How many of the screen's questions had the database send a list from this table."""
        client.get("/api/screens/" + name, headers=auth)
        sent.clear()
        assert client.get("/api/screens/" + name, headers=auth).status_code == 200
        lists = [q for q in sent if f"FROM {table}" in q and "sha256" not in q]
        return [q for q in lists if "body" in q or "transcript" in q or "content" in q or "e.*" in q]
    assert rows_of("emails", "email_log") == []
    assert rows_of("knowledge", "knowledge_docs") == rows_of("knowledge", "chat_messages") == []
    assert rows_of("calls", "calls c") == rows_of("agent", "calls") == rows_of("analytics", "calls") == []
    assert rows_of("escalations", "escalations e") == []
    assert not any("html" in q for q in sent)
    # a change is there at the next look
    db.run("UPDATE email_log SET subject = 'Changed since' WHERE id = %s", (email,))
    assert "Changed since" in [e[6] for e in client.get("/api/screens/emails", headers=auth).json()["R"]]


def test_a_repeat_leaves_out_the_menu_until_a_count_changes(client, auth):
    nav = client.get("/api/screens/live", headers=auth).json()["nav"]
    again = lambda name="live": client.get(f"/api/screens/{name}?seen={nav['mark']}", headers=auth).json()["nav"]
    assert again() is again("orders") is again("settings") is None
    assert client.get("/api/screens/live?seen=something-older", headers=auth).json()["nav"]["counts"] == nav["counts"]
    m = db.one_row("INSERT INTO inbox_messages (kind, name, contact, body) VALUES ('Message', 'Zara Khan', 'zara@x.example', 'Hello') RETURNING id")
    try:
        assert again()["counts"]["inbox"] == nav["counts"]["inbox"] + 1
    finally:
        db.run("DELETE FROM inbox_messages WHERE id = %s", (m["id"],))
    # the settings screen names the person, and nothing from the address of the request
    me = client.get(f"/api/screens/settings?seen={nav['mark']}", headers=auth).json()["me"]
    assert set(me) == {"id", "email", "name", "role"}


def test_the_overview_shows_what_a_live_call_is_about(client, auth):
    calls = [("c_live1", 90, "Hamza Tariq", {"stage": 2, "mood": 0.45, "fields": [["Service", "Business Website"]], "intents": ["Wants a website"]}),
             ("c_live2", 60, "", {"stage": 1, "mood": 0.1, "fields": [["Service", ""]], "intents": ["Timeline question"]}),
             ("c_live3", 30, "Noor", {"stage": 4, "mood": -0.4, "fields": [], "intents": []}),
             ("c_live4", 10, "Ali", {})]
    for ref, secs, name, a in calls:
        db.run("INSERT INTO calls (ref, status, caller_phone, caller_name, started_at, analysis) VALUES (%s, 'live', '+92 333 555 7710', %s, %s, %s)",
               (ref, name, now() - timedelta(seconds=secs), db.jsonb(a)))
    try:
        lines = client.get("/api/screens/overview", headers=auth).json()["L"]
        assert [(x["caller"], x["topic"], x["stage"], x["mood"]) for x in lines[:4]] == [
            ("Hamza Tariq", "Business Website", 2, "Pleased"), ("+92 333 555 7710", "Timeline question", 1, "Curious"),
            ("Noor", "Talking to Fin", 3, "Upset"), ("Ali", "Talking to Fin", 0, "Calm")]
        assert client.get("/api/screens/mobile", headers=auth).json()["live"]["topic"] == "Business Website"
        assert "Line 1 is taking an order for a Business Website" in client.get("/api/screens/nav", headers=auth).json()["top"]["ticker"]
    finally:
        db.run("DELETE FROM calls WHERE ref = ANY(%s)", ([c[0] for c in calls],))


def test_odd_measurements_do_not_break_a_screen(client, auth):
    """How fast Fin answered is read by the database: a value that is not a number counts as not measured."""
    kinds = [{"reply_ms": 1500}, {"reply_ms": 0, "lat": [1, 2, "x", None]}, {"reply_ms": "fast", "lat": "x"}, {}]
    for k, a in enumerate(kinds):
        db.run("INSERT INTO calls (ref, status, caller_phone, started_at, ended_at, duration_sec, outcome, analysis) VALUES (%s, 'ended', 'Unknown', %s, now(), 9, 'Question answered', %s)",
               (f"c_odd{k}", now(), db.jsonb(a)))
    try:
        from app.routers.screens import REPLY
        rows = db.all_rows(f"SELECT {REPLY} AS reply FROM calls WHERE ref LIKE 'c_odd%%' ORDER BY ref")
        assert [r["reply"] for r in rows] == [1.5, 1.5, None, None]
        for name in ("nav", "overview", "live", "analytics", "calls"):
            assert client.get("/api/screens/" + name, headers=auth).status_code == 200
    finally:
        db.run("DELETE FROM calls WHERE ref LIKE 'c_odd%%'")
