"""Sending email from the Google account set up in the dashboard, what each email says, and the app download link."""
import json
from datetime import timedelta

import pytest

from .fake_smtp import FakeGmail

ACCOUNT = {"address": "orders.deepwork@gmail.com", "password": "abcd efgh ijkl mnop", "port": 587, "from_name": "DeepWork",
           "reply_to": "hello@deepwork.example"}


@pytest.fixture(scope="module")
def server(tmp_path_factory):
    g = FakeGmail(tmp_path_factory.mktemp("mail"))
    yield g
    g.close()


@pytest.fixture
def gmail(server, settings, monkeypatch, client):
    """The mail code talks to the stand-in server; the account and the emails of a test are removed afterwards."""
    from app import db
    from app.services import mail_account
    settings.smtp_host = "localhost"
    monkeypatch.setattr(mail_account, "_context", server.context)
    monkeypatch.setattr(mail_account, "_port", server.ports)
    server.limited, server.refuse, server.inbox, server.to, server.sign_ins = False, set(), [], [], 0
    first = db.one_row("SELECT coalesce(max(id), 0) AS n FROM email_log")["n"]
    db.run("UPDATE email_log SET demo = true WHERE status IN ('Queued', 'Retrying')")   # nothing left over from other tests goes out
    db.run("DELETE FROM app_settings WHERE key = 'mail'")
    yield server
    db.run("DELETE FROM app_settings WHERE key = 'mail'")
    db.run("DELETE FROM email_log WHERE id > %s", (first,))
    db.run("DELETE FROM app_links")


def run_test(client, auth, **change):
    r = client.post("/api/mail/test", json=ACCOUNT | {"to": "owner@test.example"} | change, headers=auth)
    assert r.status_code == 200, r.text
    return [json.loads(line) for line in r.text.splitlines()]


def connect(client, auth, **change):
    steps = run_test(client, auth, **change)
    r = client.put("/api/mail/setup", json=ACCOUNT | {"proof": steps[-1]["proof"]} | change, headers=auth)
    assert r.status_code == 200, r.text
    return r.json()["account"]


def last(kind_or_type):
    from app import db
    return db.one_row("SELECT * FROM email_log WHERE type = %s OR kind = %s ORDER BY id DESC LIMIT 1", (kind_or_type, kind_or_type))


@pytest.mark.parametrize("port", [587, 465])
def test_connect_test_and_save(client, auth, gmail, port):
    from app import db
    assert client.get("/api/mail/setup", headers=auth).json()["account"]["connected"] is False
    steps = run_test(client, auth, port=port)
    assert [(s["step"], s["ok"]) for s in steps[:-1]] == [(0, True), (1, True), (2, True), (3, True), (4, True)]
    assert all(s["ms"] >= 1 for s in steps[:-1]) and steps[-1]["done"] is True
    m = gmail.inbox[-1]
    assert gmail.to == ["owner@test.example"] and m["Subject"] == "Your DeepWork emails are connected"
    assert m["From"] == "DeepWork <orders.deepwork@gmail.com>" and m["Reply-To"] == "hello@deepwork.example"
    assert "customers will get their order confirmations" in m.get_body(("plain",)).get_content()
    assert "<h1" in m.get_body(("html",)).get_content()

    # nothing is saved by the test itself, and a made-up or changed proof does not save either
    assert client.get("/api/mail/setup", headers=auth).json()["account"]["connected"] is False
    assert client.put("/api/mail/setup", json=ACCOUNT | {"port": port}, headers=auth).status_code == 409
    other = ACCOUNT | {"port": port, "password": "ponmlkjihgfedcba", "proof": steps[-1]["proof"]}
    assert client.put("/api/mail/setup", json=other, headers=auth).status_code == 409

    r = client.put("/api/mail/setup", json=ACCOUNT | {"port": port, "proof": steps[-1]["proof"], "types": {"daily": True, "nonsense": True}}, headers=auth)
    acc = r.json()["account"]
    assert acc["connected"] and acc["address"] == ACCOUNT["address"] and acc["port"] == port and (acc["on"], acc["count"]) == (11, 11)
    assert "password" not in r.text and "abcdefghijklmnop" not in r.text
    kept = db.one_row("SELECT value FROM app_settings WHERE key = 'mail'")["value"]
    assert "abcdefghijklmnop" not in json.dumps(kept)   # stored encrypted

    # testing again without typing the password uses the saved one, but only for the same address
    assert run_test(client, auth, port=port, password="")[-1]["done"] is True
    r = client.post("/api/mail/test", json=ACCOUNT | {"password": "", "address": "other@gmail.com", "to": "owner@test.example"}, headers=auth)
    assert r.status_code == 422 and "app password" in r.json()["detail"]

    assert client.delete("/api/mail/setup", headers=auth).json()["account"]["connected"] is False
    assert "password" not in db.one_row("SELECT value FROM app_settings WHERE key = 'mail'")["value"]


def test_a_wrong_password_stops_at_the_sign_in(client, auth, gmail):
    steps = run_test(client, auth, password="aaaabbbbccccdddd")
    assert [s["ok"] for s in steps] == [True, True, False]
    assert steps[-1]["said"] == "Google said: 535 Username and Password not accepted"
    assert "2-Step Verification" in steps[-1]["hint"] and gmail.inbox == []


def test_other_test_failures_say_what_to_try(client, auth, gmail, monkeypatch):
    from app.services import mail_account
    gmail.refuse = {"nobody@test.example"}
    steps = run_test(client, auth, to="nobody@test.example")
    assert steps[-1]["step"] == 3 and "does not exist" in steps[-1]["said"] and "address the test goes to" in steps[-1]["hint"]
    gmail.limited = True
    steps = run_test(client, auth)
    assert steps[-1]["step"] == 3 and "limit" in steps[-1]["said"] and "Wait a few hours" in steps[-1]["hint"]
    monkeypatch.setattr(mail_account, "_port", lambda p: 1)   # nobody answers on this port
    steps = run_test(client, auth)
    assert steps == [{"step": 0, "ok": False, "said": steps[0]["said"], "hint": mail_account.HINT_NETWORK}]
    assert steps[0]["said"].startswith("Could not reach localhost")


def test_what_can_be_typed_in_the_form(client, auth, gmail):
    def why(**change):
        r = client.post("/api/mail/test", json=ACCOUNT | {"to": "owner@test.example"} | change, headers=auth)
        assert r.status_code == 422
        return r.json()["detail"]
    assert "16 letters" in why(password="abcd efgh ijkl mno")
    assert "16 letters" in why(password="abcd efgh ijkl mno1")
    why(address="not an address"), why(port=25), why(to="nobody"), why(address="a@b.example\r\nBcc: x@y.example")


def test_only_the_owner_sets_up_email(client, auth, gmail):
    from app import db
    from app.security import hash_password
    for role in ("Staff", "Viewer"):
        db.run("INSERT INTO users (email, name, role, password_hash) VALUES (%s, 'Team Member', %s, %s)",
               (f"{role.lower()}.mail@test.example", role, hash_password("member-pass-123")))
        tok = client.post("/api/auth/login", json={"email": f"{role.lower()}.mail@test.example", "password": "member-pass-123"}).json()["token"]
        h = {"Authorization": f"Bearer {tok}"}
        assert client.get("/api/mail/setup", headers=h).json()["owner"] is False
        assert client.post("/api/mail/test", json=ACCOUNT | {"to": "owner@test.example"}, headers=h).status_code == 403
        assert client.put("/api/mail/setup", json=ACCOUNT, headers=h).status_code == 403
        assert client.delete("/api/mail/setup", headers=h).status_code == 403
    assert client.get("/api/mail/setup").status_code == 401
    db.run("DELETE FROM users WHERE email LIKE '%.mail@test.example'")


def order(client, auth, **change):
    r = client.post("/api/orders", json={"name": "Nadia Ali", "email": "nadia@example.com", "source": "Email",
                                         "items": [{"name": "Landing Page", "price": 450}]} | change, headers=auth)
    assert r.status_code == 200, r.text
    return r.json()["number"]


def test_an_orders_emails_from_confirmation_to_receipt(client, auth, gmail):
    from app import db
    connect(client, auth)
    gmail.inbox.clear()
    num = order(client, auth)
    m = next(x for x in gmail.inbox if x["To"] == "nadia@example.com")
    assert m["Subject"] == f"Nadia, your order {num} is saved"
    text = m.get_body(("plain",)).get_content()
    assert "Hi Nadia, thanks for your order with DeepWork." in text
    assert f"Order {num}: Landing Page, $450. A person will confirm the details within one working day." in " ".join(text.split())
    e = last("confirm")
    assert (e["status"], e["provider"]) == ("Sent", "gmail") and e["provider_id"].endswith("@gmail.com>")
    alert = last("neworder")
    assert alert["subject"] == f"New order {num} from Nadia Ali" and "added by hand" in alert["body"]

    def move(status):
        assert client.patch(f"/api/orders/{num}", json={"status": status}, headers=auth).status_code == 200
        return last("Customer update")

    e = move("Confirmed")
    assert e["type"] == "status" and e["subject"] == f"Order {num}: Confirmed" and "Hi Nadia, your order has moved to Confirmed." in e["body"]
    e = move("In progress")
    assert e["subject"] == f"Order {num}: In progress" and "The team has started work on it." in e["body"]
    n = db.one_row("SELECT count(*) AS n FROM email_log WHERE ref = %s", (num,))["n"]
    move("Confirmed")                                       # a step back is not news
    move("In progress")
    assert db.one_row("SELECT count(*) AS n FROM email_log WHERE ref = %s", (num,))["n"] == n + 1

    # the first version: with a link in a note, the button opens it
    client.patch(f"/api/orders/{num}", json={"note": "First version: https://files.example.com/v1."}, headers=auth)
    e = move("In review")
    assert e["subject"] == "Your first version is ready to review" and "Leave notes right on it." in e["body"]
    assert "https://files.example.com/v1&quot;" not in e["html"] and 'href="https://files.example.com/v1"' in e["html"] and e["cta"] == "Review it now"

    client.patch(f"/api/orders/{num}", json={"paid": 1}, headers=auth)
    e = last("receipt")
    assert e["subject"] == "Receipt for $225" and f"we received $225 for order {num}." in e["body"]
    e = move("Delivered")
    assert e["subject"] == "Landing Page is delivered" and "Balance due: $225." in e["body"] and e["cta"] == "Download your files"
    client.patch(f"/api/orders/{num}", json={"paid": 2}, headers=auth)
    assert last("receipt")["subject"] == "Receipt for $225"
    n = last("receipt")["id"]
    client.patch(f"/api/orders/{num}", json={"paid": 0}, headers=auth)   # taking a payment back is not a receipt
    assert last("receipt")["id"] == n
    log = next(o for o in client.get("/api/screens/orders", headers=auth).json()["B"] if o[0] == num)[9]
    assert {"Receipt emailed to the customer", "Update emailed to the customer", "Confirmation emailed to the customer"} <= {x["text"] for x in log}


def test_without_a_link_the_emails_promise_no_download(client, auth, gmail):
    connect(client, auth)
    num = order(client, auth, items=[{"name": "SEO Audit", "price": 350}])
    for status in ("Confirmed", "In progress", "In review"):
        client.patch(f"/api/orders/{num}", json={"status": status}, headers=auth)
    assert "Reply to this email with your notes." in last("review")["body"]
    client.patch(f"/api/orders/{num}", json={"status": "Delivered"}, headers=auth)
    e = last("delivered")
    assert "will send you the files" in e["body"] and "12 months" not in e["body"] and e["cta"] == "Track your order"


def test_switched_off_emails_are_not_sent(client, auth, gmail):
    from app import db
    connect(client, auth)
    r = client.put("/api/mail/setup", json={"types": {"confirm": False, "neworder": False}}, headers=auth)
    assert r.json()["account"]["on"] == 8   # the two switched off, and the daily summary, which starts off
    before = db.one_row("SELECT count(*) AS n FROM email_log")["n"]
    num = order(client, auth)
    assert db.one_row("SELECT count(*) AS n FROM email_log")["n"] == before
    client.patch(f"/api/orders/{num}", json={"status": "Confirmed"}, headers=auth)
    assert last("status")["ref"] == num
    client.delete("/api/mail/setup", headers=auth)
    assert client.put("/api/mail/setup", json={"types": {"confirm": True}}, headers=auth).status_code == 409


def test_close_to_the_daily_limit_customers_go_first(client, auth, gmail):
    from app import db
    from app.services import email as mail
    connect(client, auth)
    db.run("""INSERT INTO email_log (kind, to_email, status, subject, body, provider, sent_at)
              SELECT 'Customer update', 'x@example.com', 'Sent', 'Hi', 'Hi', 'gmail', now() - interval '1 hour' FROM generate_series(1, 400)""")
    acc = client.get("/api/mail/setup", headers=auth).json()["account"]
    assert acc["sent"] == 401 and acc["limit"] == 500 and acc["warn"] == 400
    num = order(client, auth)
    assert last("confirm")["status"] == "Sent" and last("neworder")["status"] == "Queued"
    R = client.get("/api/screens/emails", headers=auth).json()["R"]
    held = next(r for r in R if r[2] == "Owner: new order" and r[4] == num)
    assert held[12][-1][0] == "Waiting: customers' emails go first today"
    notes = client.get("/api/screens/nav", headers=auth).json()["top"]["notes"]
    assert any("of about 500 emails sent today" in n["text"] for n in notes)

    db.run("""INSERT INTO email_log (kind, to_email, status, subject, body, provider, sent_at)
              SELECT 'Customer update', 'x@example.com', 'Sent', 'Hi', 'Hi', 'gmail', now() FROM generate_series(1, 100)""")
    order(client, auth)
    assert last("confirm")["status"] == "Queued"       # the limit is reached: everything waits
    assert mail.send_pending() == 0
    db.run("UPDATE email_log SET sent_at = now() - interval '25 hours' WHERE to_email = 'x@example.com'")
    assert mail.send_pending() == 3                     # yesterday's emails no longer count
    assert last("neworder")["status"] == "Sent"


def test_a_password_google_turned_off_pauses_sending(client, auth, gmail):
    from app import db
    from app.services import email as mail
    connect(client, auth)
    gmail.password = "zzzzzzzzzzzzzzzz"     # revoked in the Google account
    try:
        num = order(client, auth)
        e = last("confirm")
        assert e["status"] == "Queued" and e["attempts"] == 0 and "535" in e["last_error"]
        wait = db.one_row("SELECT next_attempt_at - now() AS w FROM email_log WHERE id = %s", (e["id"],))["w"]
        assert timedelta(minutes=10) < wait < timedelta(minutes=16)
        assert mail.send_pending() == 0 and gmail.sign_ins == 1    # no hammering while it waits
        notes = client.get("/api/screens/nav", headers=auth).json()["top"]["notes"]
        assert any(n["text"].startswith("Emails are waiting. Google said: 535") and n["href"] == "DashEmailSetup.dc.html" for n in notes)
        assert client.get("/api/mail/setup", headers=auth).json()["account"]["problem"].startswith("Google said: 535")
    finally:
        gmail.password = "abcdefghijklmnop"
    connect(client, auth)                   # tested and saved again: what waited goes out at once, and the problem is gone
    for _ in range(50):
        if last("neworder")["status"] == "Sent":
            break
        import time
        time.sleep(0.1)
    assert last("confirm")["ref"] == num and last("confirm")["status"] == "Sent" and last("neworder")["status"] == "Sent"
    assert client.get("/api/mail/setup", headers=auth).json()["account"]["problem"] == ""


def test_a_refused_address_bounces_and_the_owner_hears(client, auth, gmail):
    connect(client, auth)
    gmail.refuse = {"nadia@exmaple.com"}
    num = order(client, auth, email="nadia@exmaple.com")
    e = last("confirm")
    assert e["status"] == "Bounced" and "does not exist" in e["last_error"]
    assert last("Owner: email failed")["ref"] == num
    assert last("neworder")["status"] == "Sent"      # one bad address does not hold up the rest


def test_a_changed_secret_key_asks_for_the_password_again(client, auth, gmail, settings):
    from app.services import mail_account
    connect(client, auth)
    old = settings.secret_key
    settings.secret_key = "another-secret-key-that-is-long-enough-012345"
    try:
        assert mail_account.account() is None and "Enter it again" in mail_account.view()["problem"]
    finally:
        settings.secret_key = old
    assert mail_account.account()["password"] == "abcdefghijklmnop"


def test_the_daily_summary(client, auth, gmail, monkeypatch):
    from app.services import email as mail
    connect(client, auth)
    t = mail.now().astimezone(mail.local(mail.now()).tzinfo)
    evening, noon = t.replace(hour=19, minute=1), t.replace(hour=12, minute=0)
    monkeypatch.setattr(mail, "now", lambda: evening)
    assert mail.daily_summary() is False                 # off until the owner switches it on
    client.put("/api/mail/setup", json={"types": {"daily": True}}, headers=auth)
    monkeypatch.setattr(mail, "now", lambda: noon)
    assert mail.daily_summary() is False                 # not before 7 pm
    monkeypatch.setattr(mail, "now", lambda: evening)
    order(client, auth)
    assert mail.daily_summary() is True and mail.daily_summary() is False   # once a day
    e = last("daily")
    assert e["subject"].startswith("Today at DeepWork: ") and "Here is how today went." in e["body"] and "orders are close to their date." in e["body"]


def test_a_call_back_is_confirmed_and_reminded_by_email(client, auth, gmail):
    from app import db
    from app.services import callbacks
    from app.timefmt import now
    connect(client, auth)
    days = client.get("/api/public/callbacks/availability?days=14").json()
    from datetime import date
    start = date.fromisoformat(days["now"][:10])
    day = next(start + timedelta(days=i) for i in range(2, 14) if days["days"][(start + timedelta(days=i)).weekday()][0])
    out = callbacks.book(name="Nadia Ali", phone="0300 1234567", day=day, hhmm="11:00", topic="A price", source="app", email="nadia@example.com")
    e = last("callback")
    assert e["subject"] == f"Your call back is booked for {out['when']}" and "will call you on" in e["body"] and "one hour before" in e["body"]
    assert "/get-app?open=callback" in e["html"] and e["cta"] == "Change the time"
    assert callbacks.email_reminders() == 0
    db.run("UPDATE callbacks SET slot_at = %s, created_at = now() - interval '1 day' WHERE id = %s", (now() + timedelta(minutes=62), out["id"]))
    assert callbacks.email_reminders() == 1 and callbacks.email_reminders() == 0
    assert last("callback")["subject"].startswith("Your call back is today at ")
    db.run("DELETE FROM callbacks WHERE id = %s", (out["id"],))


def test_the_app_link(client, auth, gmail, settings, monkeypatch):
    from app import db
    from app.services import phone
    say = lambda to: client.post("/api/public/app-link", json={"to": to})
    assert client.get("/api/public/site").json()["app"] == {"ios": "", "android": "", "page": settings.site_url + "/get-app", "scheme": "deepwork"}

    # nothing is promised while emails can't go out
    settings.resend_api_key = ""
    r = say("nadia@example.com")
    assert r.status_code == 503 and "QR code" in r.json()["detail"]
    connect(client, auth)
    assert say("Nadia@Example.com").json() == {"ok": True, "way": "email", "to": "nadia@example.com"}
    e = last("applink")
    assert e["status"] == "Sent" and e["subject"] == "Your DeepWork app link" and settings.site_url + "/get-app" in e["html"]
    assert say("nadia@example.com").status_code == 200 and say("nadia@example.com").status_code == 200
    full = say("nadia@example.com")     # three a day is enough (not a 429: the website words those as "wait a minute")
    assert full.status_code == 409 and full.json()["detail"] == "The link is already in that inbox. Check the spam folder too."
    assert say("hello").status_code == 422 and say("nadia@").status_code == 422

    # texts: only with a phone line set up
    r = say("0300 1234567")
    assert r.status_code == 503 and "email address" in r.json()["detail"]
    texts = []
    monkeypatch.setattr(phone, "sms_enabled", lambda: True)
    monkeypatch.setattr(phone, "send_sms", lambda to, body: texts.append((to, body)) or True)
    db.run("DELETE FROM app_links")
    from app import deps
    deps.forms_limit.hits.clear()
    assert say("0300 1234567").json() == {"ok": True, "way": "text", "to": "0300 1234567"}
    assert texts[0][0] == "+923001234567" and settings.site_url + "/get-app" in texts[0][1]


def test_urdu_in_an_email_starts_on_the_right():
    from app.services import email
    page = email.render_html("Your message", "Hi Sara,\nجی، ہم ابھی دیکھتے ہیں۔\nBusiness Website کی قیمت $900 ہے۔\nYou wrote: مجھے بات کرنی ہے")
    lines = [x for x in page.split("<p") if "font-size:16px" in x]
    assert [' dir="rtl"' in x and "text-align:right" in x for x in lines] == [False, True, True, False]
    assert "قیمت \u2066$900\u2069 ہے" in page
