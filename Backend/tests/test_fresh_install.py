"""What a new studio sees: a database set up without --demo has no sample records or made-up history, and
scripts.clear_demo takes the design's samples away again. Also the values that used to be the design's: the order
coordinator, the large-order limit and the phone number on the website and in emails."""
import os
import pathlib
from datetime import datetime, timezone

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

HERE = pathlib.Path(__file__).resolve().parent.parent / "migrations"
SCHEMA = "fresh_install_test"


def _connect(**kw):
    conn = psycopg.connect(os.environ["TEST_DATABASE_URL"], autocommit=True, **kw)
    conn.execute(f"SET search_path TO {SCHEMA}")
    return conn


def test_a_fresh_install_starts_empty_and_clear_demo_restores_it(database):
    with psycopg.connect(os.environ["TEST_DATABASE_URL"], autocommit=True) as admin:
        admin.execute(f"DROP SCHEMA IF EXISTS {SCHEMA} CASCADE; CREATE SCHEMA {SCHEMA}")
    try:
        with _connect(row_factory=dict_row) as conn:
            for name in ("001_schema.sql", "002_seed.sql"):
                conn.execute((HERE / name).read_text())

            def state():
                docs = conn.execute("SELECT title, status, updated_by, demo FROM knowledge_docs ORDER BY id").fetchall()
                s = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM app_settings")}
                return docs, s["agent"], s["website"], s["business"]

            docs, agent, website, business = state()
            assert [d["title"] for d in docs] == ["Refund and payment policy v3", "Services FAQ", "Company profile", "Website FAQs (12)"]
            assert all(d["status"] == "Live" and d["updated_by"] == "" and not d["demo"] for d in docs)
            assert agent["version"] == 1 and len(agent["version_history"]) == 1
            assert agent["version_history"][0][0] == 1 and agent["version_history"][0][2:] == ["Set up", "Starting settings"]
            assert website["history"] == [] and business["team"] == [] and business["roles"] == ["Owner"]
            for t in ("orders", "calls", "escalations", "inbox_messages", "email_log", "callbacks", "knowledge_gaps", "chat_sessions"):
                assert conn.execute(f"SELECT count(*) AS n FROM {t}").fetchone()["n"] == 0, t
            assert conn.execute("SELECT count(*) AS n FROM services").fetchone()["n"] == 28
            seed = (HERE / "002_seed.sql").read_text()
            assert "Supplier terms" not in seed and "Raast" not in seed and "@deepwork.example" not in seed

            # --demo: the design's samples, its made-up history and the two documents that are not live
            conn.execute((HERE / "003_demo.sql").read_text())
            docs, agent, website, _ = state()
            assert [(d["title"], d["status"], d["demo"]) for d in docs[4:]] == [
                ("Supplier terms.pdf", "Needs approval", True), ("Pricing sheet (old)", "Archived", True)]
            assert agent["version"] == 7 and [h[0] for h in agent["version_history"]] == [7, 6, 5]
            assert [h[1] for h in website["history"]] == ["20 Nov, Amina Khan", "14 Nov, Laiba Noor", "2 Nov, Amina Khan"]
            assert conn.execute("SELECT count(*) AS n FROM orders WHERE demo").fetchone()["n"] > 0
            conn.execute((HERE / "003_demo.sql").read_text())   # safe to run again
            assert len(state()[0]) == 6 and [h[0] for h in state()[1]["version_history"]] == [7, 6, 5]

            from scripts import clear_demo
            with _connect() as plain:
                clear_demo.clear(plain)
            docs, agent, website, _ = state()
            assert len(docs) == 4 and agent["version"] == 1 and agent["version_history"][0][2:] == ["Set up", "Starting settings"]
            assert website["history"] == []
            assert conn.execute("SELECT count(*) AS n FROM orders").fetchone()["n"] == 0

            # a version activated after the samples were loaded stays when they go
            conn.execute((HERE / "003_demo.sql").read_text())
            agent = state()[1]
            agent["version"] = 8
            agent["version_history"] = [[8, datetime.now(timezone.utc).isoformat(), "Sana Malik", "New greeting"]] + agent["version_history"]
            conn.execute("UPDATE app_settings SET value = %s WHERE key = 'agent'", (Jsonb(agent),))
            website = state()[2]
            website["history"] = [["1 change published", "Sana Malik", datetime.now(timezone.utc).isoformat()]] + website["history"]
            conn.execute("UPDATE app_settings SET value = %s WHERE key = 'website'", (Jsonb(website),))
            with _connect() as plain:
                clear_demo.clear(plain)
            _, agent, website, _ = state()
            assert agent["version"] == 8 and [h[0] for h in agent["version_history"]] == [8]
            assert [h[0] for h in website["history"]] == ["1 change published"]
    finally:
        with psycopg.connect(os.environ["TEST_DATABASE_URL"], autocommit=True) as admin:
            admin.execute(f"DROP SCHEMA IF EXISTS {SCHEMA} CASCADE")


def _order(client, auth, dollars):
    """An order typed in on the dashboard: the one kind that goes live without a person unless it is over the limit."""
    r = client.post("/api/orders", json={"name": "Limit Test", "email": "", "source": "Email",
                                         "items": [{"name": "Business Website", "price": dollars}]}, headers=auth)
    assert r.status_code == 200, r.text
    from app import db
    return db.one_row("SELECT status, review_reason, coordinator FROM orders WHERE number = %s", (r.json()["number"],))


def test_new_orders_name_the_owner_and_follow_the_large_order_rule(client, auth):
    from app.services import settings_store
    owner = settings_store.owner_name()
    saved = settings_store.get("agent")

    def set_limit(dollars):
        a = settings_store.get("agent")
        for r in a["rules"]:
            if r["code"] == "E8":
                r["value"] = dollars
        settings_store.put("agent", a, "test")

    try:
        o = _order(client, auth, 4050)
        assert o["coordinator"] == owner and owner != "" and o["status"] == "New"
        set_limit(3000)   # the owner lowers Large order on the Agent screen
        o = _order(client, auth, 4050)
        assert o["status"] == "Needs review" and o["review_reason"] == "The total is over the $3,000 limit for automatic orders."
        assert o["coordinator"] == owner
        set_limit(None)   # no amount: the AUTO_ORDER_LIMIT_CENTS setting ($5,000)
        assert settings_store.order_limit_cents() == 500_000
        assert _order(client, auth, 4050)["status"] == "New" and _order(client, auth, 5001)["status"] == "Needs review"
        # the project form always waits for a person, and names the owner too
        r = client.post("/api/public/requests", json={
            "name": "Form Test", "picks": [0], "goal": 0, "vibe": [], "budget": 1, "when": 1,
            "desc": "Checking the coordinator on a website request.", "email": "form@example.com", "phone": "", "agree": True})
        from app import db
        assert db.one_row("SELECT coordinator FROM orders WHERE number = %s", (r.json()["number"],))["coordinator"] == owner
    finally:
        settings_store.put("agent", saved, "test")


def test_the_website_gives_the_studio_number_and_emails_the_app(client, auth, settings):
    from app.services import email as mail
    from app.services import settings_store
    saved = settings_store.get("website")
    try:
        assert saved["phone"] == settings_store.DESIGN_PHONE
        assert client.get("/api/public/site").json()["phone"] == ""   # no number of their own yet
        screen = client.get("/api/screens/website", headers=auth).json()
        assert screen["LIVE"]["phone"] == screen["sample"] == settings_store.DESIGN_PHONE   # the dashboard's field starts with the sample
        settings.twilio_phone_number = "+922134567890"
        assert client.get("/api/public/site").json()["phone"] == "+92 21 3456 7890"   # the number Fin answers
        assert client.get("/api/screens/website", headers=auth).json()["LIVE"]["phone"] == "+92 21 3456 7890"
        footer = mail.render_html("Hello", "Text")
        assert "Talk to Fin at any hour" in footer and "/get-app" in footer and "+92" not in footer   # calls happen in the app
        settings_store.put("website", saved | {"phone": "+92 300 1112223"}, "test")   # set on the Website screen
        assert client.get("/api/public/site").json()["phone"] == "+92 300 1112223"
        assert client.get("/api/screens/website", headers=auth).json()["host"] == "localhost:3000"
        assert settings_store.pretty_phone("+923005550101") == "+92 300 555 0101" and settings_store.pretty_phone("+14155550100") == "+14155550100"
    finally:
        settings_store.put("website", saved, "test")
