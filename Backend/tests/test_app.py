"""The phone app's endpoints: signing in, orders, requests, call backs, the chat, calls and the account."""
import base64
import hashlib
import json
import re
import time
from datetime import date, timedelta
from urllib.parse import parse_qs, urlsplit

import pytest


@pytest.fixture
def codes(client, monkeypatch):
    """The sign-in codes that would have been emailed."""
    from app.services import email as mail
    sent: dict[str, str] = {}
    monkeypatch.setattr(mail, "enabled", lambda: True)
    monkeypatch.setattr(mail, "send_code", lambda to, code: sent.update({to: code}) or True)
    return sent


class Phone:
    """The app on one phone."""

    def __init__(self, client, token, me):
        self.client, self.token, self.me = client, token, me

    def __call__(self, method, path, body=None, ok=200):
        r = self.client.request(method, "/api/app" + path, json=body, headers={"Authorization": "Bearer " + self.token})
        assert r.status_code == ok, (r.status_code, r.text[:400])
        return r.json()

    @property
    def id(self):
        from app import db
        return db.one_row("SELECT id FROM app_users WHERE email = %s", (self.me["email"],))["id"]


@pytest.fixture
def phone(client, codes):
    from app import db
    used = set()

    def sign_in(email="sara@bloom.example", name="Sara", device="iPhone 16"):
        used.add(email.lower())
        assert client.post("/api/app/auth/code", json={"email": email}).status_code == 200
        r = client.post("/api/app/auth/verify", json={"email": email, "code": codes[email.lower()], "name": name, "device": device})
        assert r.status_code == 200, r.text
        return Phone(client, r.json()["token"], r.json()["me"])
    yield sign_in
    for e in used:
        db.run("DELETE FROM inbox_messages WHERE email = %s", (e,))
        db.run("DELETE FROM callbacks WHERE email = %s", (e,))
        db.run("DELETE FROM calls WHERE user_id = (SELECT id FROM app_users WHERE email = %s)", (e,))
        db.run("DELETE FROM orders WHERE email = %s", (e,))
        db.run("DELETE FROM email_log WHERE to_email = %s", (e,))
        db.run("DELETE FROM app_codes WHERE email = %s", (e,))
        db.run("DELETE FROM app_users WHERE email = %s", (e,))


@pytest.fixture
def expo(monkeypatch):
    """Stands in for Expo's push service: keeps what was sent, and can refuse a phone."""
    import httpx

    from app.services import push

    class Expo:
        sent: list = []
        gone: set = set()
        receipts: dict = {}
        down = False

        def post(self, url, json=None, headers=None, timeout=None):
            if self.down:
                raise httpx.ConnectError("no route")
            if url.endswith("/getReceipts"):
                return httpx.Response(200, json={"data": {i: self.receipts.get(i, {"status": "ok"}) for i in json["ids"]}})
            out = []
            for m in json:
                if m["to"] in self.gone:
                    out.append({"status": "error", "message": "gone", "details": {"error": "DeviceNotRegistered"}})
                else:
                    self.sent.append(m)
                    out.append({"status": "ok", "id": f"ticket-{len(self.sent)}"})
            return httpx.Response(200, json={"data": out})
    e = Expo()
    e.sent, e.gone, e.receipts = [], set(), {}
    monkeypatch.setattr(push.httpx, "post", e.post)
    return e


TOKEN = "ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]"


# ---------------------------------------------------------------- signing in

def test_sign_in_with_a_code(client, codes, phone):
    from app import db
    r = client.post("/api/app/auth/code", json={"email": "Sara@Bloom.example"})
    assert r.status_code == 200 and r.json() == {"ok": True, "email": "sara@bloom.example", "minutes": 10}
    code = codes["sara@bloom.example"]
    assert re.fullmatch(r"\d{6}", code) and code not in r.text
    assert db.one_row("SELECT code_hash FROM app_codes WHERE email = 'sara@bloom.example'")["code_hash"] != code
    wrong = f"{(int(code) + 1) % 1_000_000:06d}"
    bad = client.post("/api/app/auth/verify", json={"email": "sara@bloom.example", "code": wrong})
    assert bad.status_code == 422 and "not the code" in bad.json()["detail"]
    # the first code still works after one slip, typed with a space, and makes the account
    r = client.post("/api/app/auth/verify", json={"email": "sara@bloom.example", "code": code[:3] + " " + code[3:], "name": " Sara ", "device": "iPhone"})
    assert r.status_code == 200, r.text
    me = r.json()["me"]
    assert me["name"] == "Sara" and me["email"] == "sara@bloom.example" and me["google"] is False
    assert me["settings"] == {"lang": "en", "speed": 1, "captions": True, "recordings": True, "updates": True, "news": False}
    head = {"Authorization": "Bearer " + r.json()["token"]}
    assert client.get("/api/app/me", headers=head).json()["name"] == "Sara"
    # a code works once
    assert client.post("/api/app/auth/verify", json={"email": "sara@bloom.example", "code": code}).status_code == 410
    # only the token's hash is stored
    assert not db.one_row("SELECT 1 AS x FROM app_sessions WHERE token_hash = %s", (r.json()["token"],))
    # the same person on a second phone: same account, and an empty name changes nothing
    two = phone(name="")
    assert two.me["name"] == "Sara" and db.one_row("SELECT count(*) AS n FROM app_users WHERE email = 'sara@bloom.example'")["n"] == 1
    # signing out ends this phone only
    assert client.post("/api/app/auth/signout", json={}, headers=head).status_code == 200
    assert client.get("/api/app/me", headers=head).status_code == 401
    assert two("GET", "/me")["name"] == "Sara"
    # a phone that has not opened the app for half a year signs in again
    db.run("UPDATE app_sessions SET last_used_at = now() - interval '181 days' WHERE user_id = %s", (two.id,))
    assert two("GET", "/me", ok=401)["detail"] == "Please sign in again."


def test_a_code_can_not_be_guessed_or_asked_for_forever(client, codes, phone):
    from app import db, deps
    email = "guess@bloom.example"
    phone(email, "Guess")   # cleans up after the test
    db.run("DELETE FROM app_codes WHERE email = %s", (email,))
    deps.login_limit.hits.clear()
    client.post("/api/app/auth/code", json={"email": email})
    right = codes[email]
    wrong = [f"{(int(right) + i) % 1_000_000:06d}" for i in range(1, 6)]
    got = [client.post("/api/app/auth/verify", json={"email": email, "code": w}).status_code for w in wrong]
    assert got == [422, 422, 422, 422, 410]
    assert client.post("/api/app/auth/verify", json={"email": email, "code": right}).status_code == 410
    # a newer code cancels the older one
    deps.login_limit.hits.clear()
    client.post("/api/app/auth/code", json={"email": email})
    second = codes[email]
    client.post("/api/app/auth/code", json={"email": email})
    if codes[email] != second:
        assert client.post("/api/app/auth/verify", json={"email": email, "code": second}).status_code == 422
    db.run("UPDATE app_codes SET expires_at = now() - interval '1 second' WHERE email = %s", (email,))
    assert client.post("/api/app/auth/verify", json={"email": email, "code": codes[email]}).status_code == 410
    deps.login_limit.hits.clear()
    assert [client.post("/api/app/auth/code", json={"email": email}).status_code for _ in range(3)] == [200, 200, 409]


def test_signing_in_needs_a_way_to_send_the_code(client, monkeypatch, settings):
    from app.services import email as mail
    monkeypatch.setattr(mail, "enabled", lambda: False)
    r = client.post("/api/app/auth/code", json={"email": "someone@bloom.example"})
    assert r.status_code == 503 and "can't send emails" in r.json()["detail"]
    assert client.get("/api/app/auth/options").json() == {"email": False, "google": False}
    monkeypatch.setattr(mail, "enabled", lambda: True)
    monkeypatch.setattr(mail, "send_code", lambda to, code: False)
    r = client.post("/api/app/auth/code", json={"email": "someone@bloom.example"})
    assert r.status_code == 502 and "could not be sent" in r.json()["detail"]
    for path in ("/home", "/orders", "/chat", "/calls", "/callbacks", "/me", "/me/export"):
        assert client.get("/api/app" + path).status_code == 401
        assert client.get("/api/app" + path, headers={"Authorization": "Bearer made-up"}).status_code == 401


def test_google_sign_in(client, settings, monkeypatch, phone):
    import httpx

    from app import deps
    from app.services import app_auth
    phone("mira@bloom.example", "")     # an account made with a code first; Google with the same address joins it
    assert client.get("/api/app/auth/google", params={"challenge": "a" * 64, "return_to": "deepwork://auth"}, follow_redirects=False).status_code == 503
    settings.google_client_id, settings.google_client_secret = "client-1.apps.googleusercontent.com", "shh"
    assert client.get("/api/app/auth/options").json()["google"] is True
    verifier = "v" * 50
    challenge = hashlib.sha256(verifier.encode()).hexdigest()

    def start(return_to="deepwork://auth"):
        deps.login_limit.hits.clear()
        return client.get("/api/app/auth/google", params={"challenge": challenge, "return_to": return_to}, follow_redirects=False)
    assert start("https://evil.example/x").status_code == 400
    assert start("javascript:alert(1)").status_code == 400
    r = start()
    assert r.status_code == 302 and r.headers["location"].startswith("https://accounts.google.com/o/oauth2/v2/auth?")
    q = {k: v[0] for k, v in parse_qs(urlsplit(r.headers["location"]).query).items()}
    assert q["redirect_uri"] == "https://api.test.example/api/app/auth/google/callback" and q["scope"] == "openid email profile"
    claims = {"iss": "https://accounts.google.com", "aud": settings.google_client_id, "exp": time.time() + 600, "nonce": q["nonce"],
              "sub": "1122", "email": "Mira@Bloom.example", "email_verified": True, "given_name": "Mira", "name": "Mira Khan"}
    seen = {}

    def token(url, data=None, timeout=None):
        seen.update(data, url=url)
        part = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip("=")
        return httpx.Response(200, json={"id_token": f"x.{part}.y"})
    monkeypatch.setattr(app_auth.httpx, "post", token)
    back = client.get("/api/app/auth/google/callback", params={"state": q["state"], "code": "g-code"}, follow_redirects=False)
    assert back.status_code == 302 and back.headers["location"].startswith("deepwork://auth?code=")
    assert seen["url"] == "https://oauth2.googleapis.com/token" and seen["code"] == "g-code" and seen["client_secret"] == "shh"
    once = parse_qs(urlsplit(back.headers["location"]).query)["code"][0]
    # the link alone is not enough: it needs the secret this phone kept
    finish = lambda v: client.post("/api/app/auth/google/finish", json={"code": once, "verifier": v, "name": ""})
    out = finish(verifier)
    assert out.status_code == 200, out.text
    assert out.json()["me"]["name"] == "Mira" and out.json()["me"]["email"] == "mira@bloom.example" and out.json()["me"]["google"] is True
    assert finish(verifier).status_code == 410                 # once
    assert client.get("/api/app/auth/google/callback", params={"state": q["state"], "code": "again"}).status_code == 410

    def other(**change):
        x = parse_qs(urlsplit(start().headers["location"]).query)
        claims.update({"nonce": x["nonce"][0]} | change)
        r = client.get("/api/app/auth/google/callback", params={"state": x["state"][0], "code": "g"}, follow_redirects=False)
        return r.headers["location"]
    assert other(nonce="someone else's") == "deepwork://auth?error=google"
    assert other(aud="another-app") == "deepwork://auth?error=google"
    assert other(aud=settings.google_client_id, email_verified=False) == "deepwork://auth?error=google"
    good = other(email_verified=True)
    code = parse_qs(urlsplit(good).query)["code"][0]
    assert client.post("/api/app/auth/google/finish", json={"code": code, "verifier": "w" * 50}).status_code == 410
    state = parse_qs(urlsplit(start().headers["location"]).query)["state"][0]
    no = client.get("/api/app/auth/google/callback", params={"state": state, "error": "access_denied"}, follow_redirects=False)
    assert no.headers["location"] == "deepwork://auth?error=cancelled"


# ---------------------------------------------------------------- orders

def test_orders_from_before_join_the_account(client, phone):
    r = client.post("/api/public/requests", json={
        "name": "Sara Ahmed", "picks": [0], "goal": 0, "vibe": [], "budget": 1, "when": 1, "desc": "A website for a bakery in Lahore.",
        "email": "sara@bloom.example", "phone": "0300 1234567", "agree": True})
    assert r.status_code == 200, r.text
    sara, omar = phone(), phone("omar@bloom.example", "Omar")
    assert [o["number"] for o in sara("GET", "/orders")["orders"]] == [r.json()["number"]]
    assert sara.me["phone"] == "0300 1234567"          # nobody types it twice
    assert omar("GET", "/orders") == {"orders": [], "updates": [], "new": 0}


def test_a_service_request_and_its_order(client, auth, phone, expo):
    from app import db
    from app.services import push
    sara = phone()
    out = sara("POST", "/requests/service", {"code": "VID-002", "qty": 12, "addons": ["ANI-002", "VID-002"]})
    assert out["status"] == "New" and re.fullmatch(r"DW-\d{4}-\d{4}", out["number"])
    # a second tap on the button is the same request
    assert sara("POST", "/requests/service", {"code": "VID-002", "qty": 12, "addons": ["ANI-002", "VID-002"]}) == out
    o = sara("GET", "/orders")["orders"][0]
    assert o["name"] == "YouTube Video Edit and Logo Animation" and o["area"] == "Video" and o["code"] == "VID-002"
    assert o["items"] == [{"name": "YouTube Video Edit, 12 minutes", "cents": 48000}, {"name": "Logo Animation", "cents": 15000}]
    assert (o["total"], o["paid"], o["left"], o["step"], o["quote"]) == (63000, 0, 63000, 0, False)
    assert o["at"][0] and o["at"][1:] == [None] * 4 and o["due"] is None and o["files"] is None and o["mine"] is True
    mail = db.one_row("SELECT * FROM email_log WHERE to_email = 'sara@bloom.example' ORDER BY id DESC LIMIT 1")
    assert "YouTube Video Edit, 12 minutes" in mail["html"] and "$630" in mail["html"]
    assert sara("GET", "/orders")["updates"] == []

    # the team works on it: the due date keeps the promise on the page (5 + 11 x 0.25 = 8 working days), plus two for review
    sara("POST", "/me/push", {"token": TOKEN, "platform": "ios"})
    n = out["number"]
    patch = lambda **kw: client.patch(f"/api/orders/{n}", json=kw, headers=auth)
    assert patch(status="Confirmed").status_code == 200
    assert patch(paid=1).status_code == 200
    assert patch(status="In progress", note="The first cut is on its way").status_code == 200
    got = sara("GET", "/orders")
    o = got["orders"][0]
    from app.timefmt import today_local
    assert o["due"] == (today_local() + timedelta(days=10)).isoformat() and o["review"] == (today_local() + timedelta(days=8)).isoformat()
    assert (o["step"], o["paid"], o["left"], o["paid_state"]) == (2, 31500, 31500, 1) and o["at"][2] and not o["at"][3]
    assert o["note"]["text"] == "The first cut is on its way" and o["note"]["by"]
    assert [(u["kind"], u["text"]) for u in got["updates"]] == [
        ("note", "The first cut is on its way"), ("status", "The team has started work on it"),
        ("payment", "Half payment received, thank you"), ("status", "Your order is confirmed")]
    assert got["new"] == 4 and all(u["new"] for u in got["updates"])
    sara("POST", "/updates/seen")
    assert sara("GET", "/orders")["new"] == 0
    # and her phone heard about each step, once
    push.send_pending()
    assert [m["body"] for m in expo.sent] == ["Your order is confirmed", "Half payment received, thank you", "The team has started work on it",
                                              f"{o['note']['by'].split()[0]}: The first cut is on its way"]
    m = expo.sent[0]
    assert m["to"] == TOKEN and m["title"] == "YouTube Video Edit and Logo Animation" and m["channelId"] == "updates"
    assert m["data"] == {"link": f"/order/{n}", "kind": "update"} and m["priority"] == "high" and 0 < m["ttl"] <= 86400
    # a link in a note is the file to look at, from the review on
    patch(status="In review", note="Have a look: https://files.example.com/cut-1. Thanks!")
    assert sara("GET", "/orders")["orders"][0]["files"] == "https://files.example.com/cut-1"
    patch(status="Delivered", paid=2)
    o = sara("GET", "/orders")["orders"][0]
    assert o["step"] == 5 and o["left"] == 0 and o["at"][4] and o["review"] is None
    db.run("DELETE FROM app_push")


def test_quotes_paused_services_and_the_most_at_once(client, auth, phone):
    from app import db
    sara = phone()
    out = sara("POST", "/requests/service", {"code": "WEB-004"})
    assert out["status"] == "Needs review"
    o = sara("GET", "/orders")["orders"][0]
    assert o["quote"] is True and o["total"] == 0 and o["items"][0]["cents"] is None
    db.run("UPDATE services SET availability = 'paused' WHERE code = 'DS-001'")
    try:
        assert "not taking new orders" in sara("POST", "/requests/service", {"code": "DS-001"}, ok=409)["detail"]
    finally:
        db.run("UPDATE services SET availability = 'available' WHERE code = 'DS-001'")
    assert sara("POST", "/requests/service", {"code": "NOPE-1"}, ok=404)
    n = sara("POST", "/requests/service", {"code": "GFX-003", "qty": 99})["number"]    # three decks at most
    assert next(o for o in sara("GET", "/orders")["orders"] if o["number"] == n)["items"] == [{"name": "Pitch Deck Design, 3 decks", "cents": 105000}]
    assert sara("POST", "/requests/service", {"code": "GFX-001", "qty": 4})["status"] == "New"
    one = sara("GET", "/orders")["orders"][0]
    assert one["items"] == [{"name": "Logo and Brand Kit", "cents": 30000}]             # not sold by the piece


def test_start_a_project(client, auth, phone):
    from app import db
    sara = phone()
    body = {"services": ["WEB-003", "VID-002"], "business": "Bloom Bakery", "about": "An online shop for our cakes.", "budget": 2, "when": 1,
            "updates": ["app", "whatsapp"]}
    assert "WhatsApp number" in sara("POST", "/requests/project", body, ok=422)["detail"]
    out = sara("POST", "/requests/project", body | {"phone": "0300 1234567"})
    assert out["status"] == "Needs review"
    row = db.one_row("SELECT * FROM orders WHERE number = %s", (out["number"],))
    assert row["source"] == "App" and row["business"] == "Bloom Bakery" and row["phone"] == "0300 1234567"
    assert row["brief"] == {"making": ["E-commerce Store", "YouTube Video Edit"], "about": "An online shop for our cakes.",
                            "budget": "$2,000 to $5,000", "timing": "Within a month", "updates": "In the app, WhatsApp"}
    o = sara("GET", "/orders")["orders"][0]
    assert o["total"] == 240000 + 48000 and o["items"][1]["name"] == "YouTube Video Edit, 12 minutes"
    me = sara("GET", "/me")
    assert me["business"] == "Bloom Bakery" and me["phone"] == "0300 1234567"
    assert sara("POST", "/requests/project", body | {"services": []}, ok=422)
    assert any(b[0] == out["number"] for b in client.get("/api/screens/orders", headers=auth).json()["B"])


def test_track_any_order_by_its_number(client, auth, phone):
    from app import db
    sara = phone()
    mine = sara("POST", "/requests/service", {"code": "GFX-001"})["number"]
    assert sara("GET", f"/orders/{mine[-4:]}")["number"] == mine and sara("GET", f"/orders/{mine.lower()}")["mine"] is True
    other = sara("GET", "/orders/DW-2026-0042")
    assert other["mine"] is False and other["step"] == 2 and other["name"] == "Business Website"
    assert other["paid"] is None and other["left"] is None and other["files"] is None and other["call"] is None
    assert "Usman@" not in json.dumps(other) and "usman@mail.example" not in json.dumps(other)
    assert "No order with that number" in sara("GET", "/orders/0042", ok=404)["detail"]     # short numbers only find your own
    assert sara("GET", "/orders/DW-2026-9999", ok=404) and sara("GET", "/orders/hello", ok=404)
    client.patch(f"/api/orders/{mine}", json={"status": "Cancelled", "reason": "Asked us to"}, headers=auth)
    o = sara("GET", "/orders")
    assert o["orders"][0]["status"] == "Cancelled" and o["updates"] == []
    assert db.one_row("SELECT kind FROM order_events ORDER BY id DESC LIMIT 1")["kind"] == "cancelled"


def test_home(client, auth, phone):
    sara = phone()
    h = sara("GET", "/home")
    assert h["name"] == "Sara" and h["order"] is None and h["recent"] == [] and h["new"] == 0 and h["active"] == 0
    a = sara("POST", "/requests/service", {"code": "GFX-001"})["number"]
    b = sara("POST", "/requests/service", {"code": "WEB-002"})["number"]
    assert sara("GET", "/home")["order"]["number"] == b
    client.patch(f"/api/orders/{a}", json={"status": "Confirmed"}, headers=auth)
    h = sara("GET", "/home")
    assert h["order"]["number"] == a and h["active"] == 2 and h["new"] == 1        # the one that moved last
    sara("POST", "/chat", {"message": "How much is a logo?"})
    assert [r["kind"] for r in sara("GET", "/home")["recent"]] == ["chat"]


# ---------------------------------------------------------------- call backs

def free(p, n=0, keep=None):
    """The n-th free time in the app's list, a day from now or later."""
    out = p("GET", "/callbacks" + (f"?keep={keep}" if keep else ""))
    times = [(d["date"], s["t"]) for d in out["days"][1:] for s in d["slots"] if not s["taken"]]
    return times[n]


def test_call_back_times(client, phone, monkeypatch):
    from datetime import datetime

    from app import timefmt
    from app.services import callbacks
    assert callbacks.app_slots("09:00", "18:00") == ["09:00", "10:00", "11:00", "12:00", "14:00", "15:00", "16:00", "17:00"]
    assert callbacks.app_slots("10:30", "14:00") == ["11:00", "12:00", "13:00"]
    sara = phone()
    wed = datetime(2030, 1, 2, 11, 40, tzinfo=timefmt.tz())    # a Wednesday
    monkeypatch.setattr(callbacks, "now", lambda: wed)
    monkeypatch.setattr(callbacks, "today_local", lambda: wed.date())
    days = sara("GET", "/callbacks")["days"]
    assert [d["date"] for d in days] == ["2030-01-02", "2030-01-03", "2030-01-04", "2030-01-05", "2030-01-07"]   # closed on Sunday
    assert [s["t"] for s in days[0]["slots"] if s["taken"]] == ["09:00", "10:00", "11:00", "12:00"]   # 12:00 is less than half an hour away
    late = wed.replace(hour=16, minute=45)
    monkeypatch.setattr(callbacks, "now", lambda: late)
    assert sara("GET", "/callbacks")["days"][0]["date"] == "2030-01-03"       # nothing left today


def test_book_and_change_a_call_back(client, auth, phone, expo):
    from app import db
    from app.services import callbacks, push
    sara, omar = phone(), phone("omar@bloom.example", "Omar")
    day, at = free(sara)
    b = sara("POST", "/callbacks", {"date": day, "time": at, "topic": "A price", "note": "About the logo"})
    assert re.fullmatch(r"CB-\d{4,}", b["ref"]) and b["way"] == "app" and b["topic"] == "A price" and b["with"]
    assert sara("GET", "/callbacks")["booked"][0]["id"] == b["id"]
    m = db.one_row("SELECT * FROM inbox_messages WHERE id = (SELECT inbox_id FROM callbacks WHERE id = %s)", (b["id"],))
    assert m["kind"] == "Call back" and m["contact"] == "In the DeepWork app" and m["email"] == "sara@bloom.example"
    assert ["Booked by", "The DeepWork app"] in m["facts"] and ["Note", "About the logo"] in m["facts"]
    # taken for everybody else, and nobody else can move it
    assert next(s for d in omar("GET", "/callbacks")["days"] if d["date"] == day for s in d["slots"] if s["t"] == at)["taken"] is True
    assert omar("POST", "/callbacks", {"date": day, "time": at}, ok=409)["detail"] == "That time was just booked. Please pick another."
    other_day, other_at = free(omar)
    assert omar("POST", "/callbacks", {"date": other_day, "time": other_at, "replaces": b["id"]}, ok=404)
    # a normal phone call needs a number, and keeps it for next time
    assert "at least 10 digits" in sara("POST", "/callbacks", {"date": other_day, "time": other_at, "way": "phone", "phone": "123"}, ok=422)["detail"]
    # "Change the time": her own time stays free for her, and the booking moves
    assert free(sara, keep=b["id"]) == (day, at)
    moved = sara("POST", "/callbacks", {"date": other_day, "time": other_at, "way": "phone", "phone": "0300 1234567", "topic": "A price", "replaces": b["id"]})
    assert moved["id"] == b["id"] and moved["way"] == "phone" and moved["phone"] == "0300 1234567" and len(sara("GET", "/callbacks")["booked"]) == 1
    assert sara("GET", "/me")["phone"] == "0300 1234567"
    for i in range(2):
        d, t = free(sara)
        sara("POST", "/callbacks", {"date": d, "time": t})
    d, t = free(sara)
    assert "3 calls booked already" in sara("POST", "/callbacks", {"date": d, "time": t}, ok=422)["detail"]
    # the reminder on the phone, 15 minutes before
    sara("POST", "/me/push", {"token": TOKEN})
    from app.timefmt import now
    db.run("UPDATE callbacks SET slot_at = %s, created_at = now() - interval '1 day' WHERE id = %s", (now() + timedelta(minutes=14), b["id"]))
    assert callbacks.push_reminders() == 1 and callbacks.push_reminders() == 0
    push.send_pending()
    m = expo.sent[-1]
    assert m["title"].endswith("calls you in 15 minutes") and m["body"] == "A price. We will call 0300 1234567." and m["data"]["link"] == f"/callback?id={b['id']}"
    assert m["interruptionLevel"] == "time-sensitive"
    db.run("DELETE FROM app_push")


def test_the_website_can_not_book_call_backs(client):
    assert client.post("/api/public/callbacks", json={"phone": "0300 555 0199", "date": date.today().isoformat(), "time": "11:00"}).status_code == 404
    assert client.get("/api/public/callbacks/availability").status_code == 200


# ---------------------------------------------------------------- the chat

def say(p, text):
    out = p("POST", "/chat", {"message": text})["messages"]
    assert out[0]["who"] == "you" and out[0]["text"] == text
    return out[1]


def test_chat_answers_and_buttons(client, auth, phone):
    sara = phone()
    h = sara("GET", "/chat")
    assert h["messages"] == [] and h["greeting"].startswith("Hi Sara. Ask me about prices") and h["chips"][0] == "Track my order"
    a = say(sara, "Track my order")
    assert a["text"].startswith("You have no orders yet.") and a["link"] == {"t": "Start a project", "to": "/request"}
    n = sara("POST", "/requests/service", {"code": "WEB-002"})["number"]
    client.patch(f"/api/orders/{n}", json={"status": "In progress"}, headers=auth)
    a = say(sara, "Track my order")
    assert re.fullmatch(rf"Your Business Website \({n}\) is at step 3 of 5, the build\. \w+ updated it just now and expects to finish on \d+ \w+\.", a["text"])
    assert a["link"] is None and a["who"] == "fin"
    sara("POST", "/requests/service", {"code": "GFX-001"})
    a = say(sara, "track my order.")
    assert a["text"].startswith("You have 2 orders on the go.") and a["link"]["to"] == "/orders"
    assert "is at step 3 of 5" in say(sara, "Where is DW-2026-0042?")["text"]
    assert "can't find an order" in say(sara, "DW-2026-9999")["text"]
    a = say(sara, "How much is a logo?")
    assert "$300" in a["text"] and a["card"] == {"code": "GFX-001", "price": "$300", "days": 7}
    assert say(sara, "Book a call back")["link"] == {"t": "Book a call back", "to": "/callback"}
    assert say(sara, "Start a project")["link"]["to"] == "/request"
    assert say(sara, "Do you work weekends?")["text"] == "The team works Monday to Saturday. I answer calls and messages every day, at any hour."
    # kept on the server, newest page first
    sara("POST", "/chat", {"message": "  "}, ok=422)
    h = sara("GET", "/chat")
    assert len(h["messages"]) == 18 and h["more"] is False and h["messages"][-2]["text"] == "Do you work weekends?"
    older = sara("GET", f"/chat?before={h['messages'][4]['id']}")
    assert [m["id"] for m in older["messages"]] == [m["id"] for m in h["messages"][:4]]
    assert phone("omar@bloom.example", "Omar")("GET", "/chat")["messages"] == []


def test_what_fin_can_not_answer_goes_to_the_team_and_comes_back(client, auth, phone, expo):
    from app import db
    from app.services import push
    sara = phone(name="Sara Ahmed")
    say(sara, "How much is a logo?")
    a = say(sara, "Can you print my menus on seed paper?")
    assert re.match(r"I want to get that right, so I have passed it to the team\. \w+ will reply here, usually within an hour\.", a["text"])
    inbox = client.get("/api/screens/inbox", headers=auth).json()["M"]
    m = next(x for x in inbox if x["name"] == "Sara Ahmed")
    assert m["body"].startswith("Can you print my menus on seed paper?") and "Sara Ahmed: How much is a logo?" in m["body"] and "Fin: " in m["body"]
    # asking again adds to the same message instead of making a second one
    say(sara, "Talk to a person")
    rows = db.all_rows("SELECT * FROM inbox_messages WHERE email = 'sara@bloom.example' AND status = 'open'")
    assert len(rows) == 1 and rows[0]["body"].endswith("Asked for a person.")
    # a person answers from the dashboard: it lands in the chat, and the phone says so
    sara("POST", "/me/push", {"token": TOKEN})
    before = db.one_row("SELECT count(*) AS n FROM email_log WHERE to_email = 'sara@bloom.example'")["n"]
    r = client.post(f"/api/inbox/{m['id']}/reply", json={"text": "Yes, we can. I'll send you a sample."}, headers=auth)
    assert r.json()["via"] == "app"
    last = sara("GET", "/chat")["messages"][-1]
    assert last["who"] == "team" and last["text"] == "Yes, we can. I'll send you a sample." and last["by"]
    push.send_pending()
    assert expo.sent[-1]["title"] == f"{last['by'].split()[0]} from DeepWork" and expo.sent[-1]["data"]["link"] == "/chat"
    assert db.one_row("SELECT count(*) AS n FROM email_log WHERE to_email = 'sara@bloom.example'")["n"] == before
    # without a phone to notify, an email goes too
    db.run("DELETE FROM app_push")
    say(sara, "Is seed paper more expensive?")
    m2 = db.one_row("SELECT id FROM inbox_messages WHERE email = 'sara@bloom.example' AND status = 'open'")
    assert client.post(f"/api/inbox/m{m2['id']}/reply", json={"text": "A little."}, headers=auth).json()["via"] == "app"
    assert db.one_row("SELECT count(*) AS n FROM email_log WHERE to_email = 'sara@bloom.example'")["n"] == before + 1


def test_the_model_knows_the_customer_and_only_theirs(client, phone, settings, monkeypatch):
    from types import SimpleNamespace

    from app.services import assistant
    asked = []
    answer = {"reply": "It is with the team.", "service_code": "none", "source": "none", "action": "track", "suggestions": [], "unanswered": False}

    class Messages:
        async def create(self, **kw):
            asked.append(kw)
            return SimpleNamespace(stop_reason="end_turn", content=[SimpleNamespace(type="text", text=json.dumps(answer))])
    settings.anthropic_api_key = "test"
    monkeypatch.setattr(assistant, "client", lambda: SimpleNamespace(beta=SimpleNamespace(messages=Messages())))
    sara = phone()
    n = sara("POST", "/requests/service", {"code": "GFX-001"})["number"]
    a = say(sara, "Is my brand kit moving yet?")
    assert a["text"] == "It is with the team." and a["link"]["to"] == "/orders"
    kw = asked[-1]
    assert "phone app of DeepWork" in kw["system"] and "GFX-001" in kw["system"] and n not in kw["system"]     # the shared part can be cached
    last = kw["messages"][-1]["content"]
    assert "Their first name: Sara." in last and f"Order {n}: Logo and Brand Kit, status New" in last and last.endswith("Is my brand kit moving yet?")
    answer.update(action="person", reply="Let me get someone.")
    assert say(sara, "I want my money back")["text"].startswith("Sure. I have passed your chat to")
    answer.update(action="none", unanswered=True)
    assert say(sara, "Do you rent studios?")["text"].startswith("I want to get that right")
    # the buttons need no model
    k = len(asked)
    say(sara, "Track my order")
    assert len(asked) == k


# ---------------------------------------------------------------- calls

@pytest.fixture
def call(phone):
    from app import db

    def make(p, **cols):
        n = db.one_row("SELECT nextval('call_ref_seq') AS n")["n"]
        ref = f"c_{n:04d}"
        row = {"ref": ref, "status": "ended", "caller_phone": "In the app", "caller_name": "Sara", "duration_sec": 192, "outcome": "Question answered",
               "title": "Website for Bloom Bakery", "summary": "Wanted an online store for a bakery.", "channel": "app", "user_id": p.id,
               "transcript": db.jsonb([["00:00", "a", "Hi Sara, Fin here from DeepWork."], ["00:04", "u", "I need a website for my bakery."],
                                       ["00:06", "t", "get_service()", "WEB-003"], ["00:09", "a", "An online store suits that."]]),
               "draft": db.jsonb({})} | cols
        db.run(f"INSERT INTO calls ({', '.join(row)}) VALUES ({', '.join(['%s'] * len(row))})", tuple(row.values()))
        db.run("INSERT INTO call_audio (call_ref, mp3, secs) VALUES (%s, %s, 192)", (ref, b"ID3"))
        return ref
    yield make
    db.run("DELETE FROM call_audio WHERE mp3 = %s", (b"ID3",))


DRAFT = {"items": [{"code": "WEB-003", "qty": 1}], "business": "Bloom Bakery", "live_by": "27 February",
         "notes": "Logo ready, stock photos until yours arrive", "details": [["Payments in the shop", "Card and cash on delivery"]]}


def test_the_page_after_a_call(client, auth, phone, call):
    from app import db
    sara, omar = phone(), phone("omar@bloom.example", "Omar")
    ref = call(sara, draft=db.jsonb(DRAFT))
    s = sara("GET", f"/calls/{ref}")
    d = s["draft"]
    assert d["title"] == "E-commerce Store" and d["area"] == "Development" and d["cents"] == 240000 and d["quote"] is False
    assert [(r["l"], r["v"]) for r in d["rows"]] == [("For", "Bloom Bakery"), ("Delivery", "About 21 working days"), ("Live by", "27 February"),
                                                     ("Notes", "Logo ready, stock photos until yours arrive"), ("Payments in the shop", "Card and cash on delivery")]
    assert [x["who"] for x in s["lines"]] == ["fin", "you", "fin"] and s["order"] is None and s["recording"] is True and s["tag"] == "Order"
    assert omar("GET", f"/calls/{ref}", ok=404) and omar("POST", f"/calls/{ref}/send", ok=404) and omar("GET", "/calls")["calls"] == []
    assert sara("GET", "/calls")["calls"][0] | {"at": 0} == {"ref": ref, "title": "Website for Bloom Bakery", "at": 0, "secs": 192, "tag": "Order", "unsent": True}
    s = sara("PATCH", f"/calls/{ref}", {"rows": {"live_by": " 20  February ", "d0": "Card only"}})
    assert s["draft"]["rows"][2]["v"] == "20 February" and s["draft"]["rows"][4]["v"] == "Card only"
    assert sara("PATCH", f"/calls/{ref}", {"rows": {"items": "x"}}, ok=422) and sara("PATCH", f"/calls/{ref}", {"rows": {"d7": "x"}}, ok=422)
    n = sara("POST", f"/calls/{ref}/send")["number"]
    assert sara("POST", f"/calls/{ref}/send")["number"] == n       # once
    row = db.one_row("SELECT * FROM orders WHERE number = %s", (n,))
    assert row["source"] == "App" and row["call_ref"] == ref and row["business"] == "Bloom Bakery" and row["status"] == "New"
    assert row["brief"] == {"live_by": "20 February", "notes": DRAFT["notes"], "days": 21, "details": [["Payments in the shop", "Card only"]]}
    assert sara("GET", f"/calls/{ref}")["order"] == n and sara("GET", "/me")["business"] == "Bloom Bakery"
    assert "with the team already" in sara("PATCH", f"/calls/{ref}", {"rows": {"notes": "x"}}, ok=409)["detail"]
    assert db.one_row("SELECT outcome FROM calls WHERE ref = %s", (ref,))["outcome"] == "Order taken"


def test_a_changed_delivery_time_is_read_by_a_person(client, phone, call):
    from app import db
    sara = phone()
    ref = call(sara, draft=db.jsonb(DRAFT))
    sara("PATCH", f"/calls/{ref}", {"rows": {"delivery": "Next Friday"}})
    n = sara("POST", f"/calls/{ref}/send")["number"]
    row = db.one_row("SELECT status, review_reason FROM orders WHERE number = %s", (n,))
    assert row["status"] == "Needs review" and '"Next Friday"' in row["review_reason"]
    empty = call(sara)
    assert sara("GET", f"/calls/{empty}")["draft"] is None
    assert "no order" in sara("POST", f"/calls/{empty}/send", ok=409)["detail"]


def test_stars_and_recordings(client, auth, phone, call):
    from app import db
    from app.services import app_users
    sara = phone()
    a, b, c = call(sara), call(sara), call(sara)
    sara("POST", f"/calls/{a}/rating", {"stars": 5})
    assert db.one_row("SELECT count(*) AS n FROM inbox_messages WHERE email = 'sara@bloom.example'")["n"] == 0
    for stars in (2, 1):      # one message for the team, however often the stars change
        sara("POST", f"/calls/{a}/rating", {"stars": stars})
    m = db.one_row("SELECT * FROM inbox_messages WHERE email = 'sara@bloom.example'")
    assert "2 of 5 stars" in m["body"] and ["Call", a] in m["facts"] and sara("GET", f"/calls/{a}")["rating"] == 1
    assert sara("POST", f"/calls/{a}/rating", {"stars": 6}, ok=422)
    assert sara("GET", "/me")["recordings_kept"] == 3
    sara("DELETE", f"/calls/{a}/recording")
    assert sara("GET", f"/calls/{a}")["recording"] is False and sara("GET", "/me")["recordings_kept"] == 2
    db.run("UPDATE call_audio SET created_at = now() - interval '31 days' WHERE call_ref = %s", (b,))
    assert app_users.prune_audio() == 1                       # kept 30 days
    assert sara("DELETE", "/me/recordings") == {"deleted": 1} and sara("GET", "/me")["recordings_kept"] == 0
    assert sara("GET", f"/calls/{c}")["summary"]              # the written part stays


# ---------------------------------------------------------------- the account

def test_profile_settings_and_download(client, phone, call):
    from app import db
    sara = phone()
    me = sara("PATCH", "/me", {"name": "Sara Ahmed", "business": "Bloom Bakery", "settings": {"lang": "ur", "news": True}})
    assert me["name"] == "Sara Ahmed" and me["settings"]["lang"] == "ur" and me["settings"]["news"] is True and me["settings"]["speed"] == 1
    assert sara("PATCH", "/me", {"settings": {"speed": 2}})["settings"]["lang"] == "ur"
    assert sara("PATCH", "/me", {"settings": {"lang": "fr"}}, ok=422) and sara("PATCH", "/me", {"name": ""}, ok=422)
    n = sara("POST", "/requests/service", {"code": "GFX-001"})["number"]
    ref = call(sara, draft=db.jsonb(DRAFT))
    say(sara, "How much is a logo?")
    d, t = free(sara)
    sara("POST", "/callbacks", {"date": d, "time": t, "topic": "A price"})
    out = sara("GET", "/me/export")
    assert out["account"]["name"] == "Sara Ahmed" and out["orders"][0]["number"] == n and out["orders"][0]["services"][0]["price"] == "$300"
    assert out["account"]["sign_in"] == "With a code by email" and out["settings"]["language"] == "Urdu" and out["settings"]["how_fast_fin_speaks"] == "Faster"
    assert out["calls"][0]["reference"] == ref and [x["who"] for x in out["calls"][0]["what_was_said"]] == ["Fin", "You", "Fin"]
    assert out["call_backs"][0]["about"] == "A price" and [x["who"] for x in out["chat"]] == ["You", "Fin"] and out["phones"][0]["phone"] == "iPhone 16"
    assert "token" not in json.dumps(out).lower()


def test_delete_the_account(client, auth, codes, phone, call):
    """Whatever names them or repeats what they said goes, wherever it was written down. Their order stays."""
    from app import db
    from app.services import email as mail
    from app.services import fin_voice
    sara = phone(name="Zubeida Quraishi")
    email, uid = sara("GET", "/me")["email"], sara.id
    sara("PATCH", "/me", {"phone": "0300 7654321", "business": "Zubeida's Bakery"})
    n = sara("POST", "/requests/service", {"code": "GFX-001"})["number"]
    ref = call(sara)
    say(sara, "Talk to a person")
    say(sara, "Zubeida here, can your robots paint my bakery? Write to me@zubeida.example")
    assert db.one_row("SELECT question FROM knowledge_gaps WHERE question LIKE 'Zubeida here%%'")["question"] == "Zubeida here, can your robots paint my bakery? Write to …"
    d, t = free(sara)
    b = sara("POST", "/callbacks", {"date": d, "time": t, "way": "phone", "phone": "0300 7654321", "topic": "A price", "note": "For Zubeida"})
    past = db.one_row("""INSERT INTO inbox_messages (kind, name, email, contact, body, data) VALUES ('Message', 'Zubeida Quraishi', %s, %s, 'Zubeida wrote this', %s)
                         RETURNING id""", (email, email, db.jsonb({"app_user": uid})))["id"]
    with db.tx() as c:
        c.execute("UPDATE calls SET analysis = analysis || %s, escalation_ref = 'e_gone' WHERE ref = %s",
                  (db.jsonb({"fields": [["Name", "Zubeida Quraishi"]], "pins": [["Zubeida", "00:01", "#fff"]], "mood": 0.5}), ref))
        esc = c.execute("""INSERT INTO escalations (ref, rule, reason, customer_name, phone, call_ref, data) VALUES ('e_gone', 'E3', 'Asked for a person', 'Zubeida Quraishi',
                           '0300 7654321', %s, %s) RETURNING *""", (ref, db.jsonb({"quote": "Zubeida here", "summary": "Zubeida asked", "app_user": uid, "sla_sec": 1800}))).fetchone()
        mail.escalation_email(c, esc)
        mail.summary_email(c, email, c.execute("SELECT * FROM calls WHERE ref = %s", (ref,)).fetchone(), "Zubeida asked about a logo.")
        c.execute("INSERT INTO app_links (sent_to, way) VALUES (%s, 'email')", (email,))
    sara("DELETE", "/me")
    assert sara("GET", "/me", ok=401)

    order = db.one_row("SELECT * FROM orders WHERE number = %s", (n,))
    assert order["user_id"] is None and order["customer_name"] == "Zubeida Quraishi"        # the studio's sales record stays, with its emails
    with db.tx() as c:
        for (table,) in [tuple(r.values()) for r in c.execute("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'").fetchall()]:
            for word in ("Zubeida", "7654321", email):
                rows = c.execute(f"SELECT * FROM {table} t WHERE t::text ILIKE %s", (f"%{word}%",)).fetchall()
                left = [r for r in rows if n not in str(r) and not (table in ("orders", "order_items", "order_events") and order["id"] in (r.get("id"), r.get("order_id")))]
                assert not left, (table, word, left)
    c = db.one_row("SELECT * FROM calls WHERE ref = %s", (ref,))
    assert c["transcript"] == [] and c["analysis"]["mood"] == 0.5 and "fields" not in c["analysis"] and c["caller_phone"] == "Deleted account"
    assert not db.one_row("SELECT 1 AS x FROM call_audio WHERE call_ref = %s", (ref,)) and not db.one_row("SELECT 1 AS x FROM inbox_messages WHERE id = %s", (past,))
    e = db.one_row("SELECT * FROM escalations WHERE ref = 'e_gone'")
    assert e["status"] == "resolved" and e["resolution"] == "They deleted their account"
    # the team sees that the booked call is off, and every screen still opens
    booked = db.one_row("SELECT c.status, m.status AS message, m.data->>'how' AS how, m.name FROM callbacks c JOIN inbox_messages m ON m.id = c.inbox_id WHERE c.id = %s", (b["id"],))
    assert booked == {"status": "cancelled", "message": "done", "how": "Cancelled: they deleted their account", "name": "Deleted account"}
    for path in ("/api/screens/overview", "/api/screens/calls", f"/api/screens/call?ref={ref}", "/api/screens/escalations", "/api/screens/inbox", "/api/screens/analytics"):
        assert client.get(path, headers=auth).status_code == 200, path
    # a call that was still being written up when the account went leaves nothing behind either
    fin_voice.write_up(ref, [["00:01", "u", "Zubeida again"]], 20, [])
    assert "Zubeida" not in str(db.one_row("SELECT * FROM calls WHERE ref = %s", (ref,)))
    db.run("DELETE FROM calls WHERE ref = %s", (ref,))
    db.run("DELETE FROM escalations WHERE ref = 'e_gone'")


def test_notifications(client, auth, phone, expo):
    from app import db
    from app.services import push
    sara = phone()
    assert sara("POST", "/me/push", {"token": "not-a-token-at-all"}, ok=422)
    two = "ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]"
    for t in (TOKEN, two):
        sara("POST", "/me/push", {"token": t, "platform": "android"})
    n = sara("POST", "/requests/service", {"code": "GFX-001"})["number"]
    move = lambda to: client.patch(f"/api/orders/{n}", json={"status": to}, headers=auth)
    # Expo is down: tried again later, not lost
    expo.down = True
    move("Confirmed")
    assert expo.sent == []
    expo.down = False
    assert push.send_pending() == 0                       # not yet: it waits a little longer each time
    db.run("UPDATE app_pushes SET next_try_at = now()")
    assert push.send_pending() == 1 and [m["to"] for m in expo.sent] == [TOKEN, two]
    # a phone without the app any more is forgotten, straight away or from the receipt that comes later
    expo.gone = {two}
    move("In progress")
    assert [m["to"] for m in expo.sent[2:]] == [TOKEN] and not db.one_row("SELECT 1 AS x FROM app_push WHERE token = %s", (two,))
    expo.receipts = {"ticket-3": {"status": "error", "message": "x", "details": {"error": "DeviceNotRegistered"}}}
    db.run("UPDATE app_pushes SET sent_at = now() - interval '20 minutes' WHERE sent_at IS NOT NULL")
    push.check_receipts()
    assert not db.one_row("SELECT 1 AS x FROM app_push WHERE user_id = %s", (sara.id,))
    # "Order updates" off: the feed still has it, the phone stays quiet
    sara("POST", "/me/push", {"token": TOKEN})
    sara("PATCH", "/me", {"settings": {"updates": False}})
    k = len(expo.sent)
    move("In review")
    assert len(expo.sent) == k and sara("GET", "/orders")["updates"][0]["text"] == "The first version is ready for your review"
    # signing out takes this phone off the list
    sara("POST", "/auth/signout", {"push": TOKEN})
    assert not db.one_row("SELECT 1 AS x FROM app_push WHERE token = %s", (TOKEN,))


def test_limits_count_each_phone_on_its_own(client, phone):
    sara, omar = phone(), phone("omar@bloom.example", "Omar")
    for _ in range(20):
        sara("POST", "/chat", {"message": "Start a project"})
    assert "wait a minute" in sara("POST", "/chat", {"message": "Start a project"}, ok=429)["detail"]
    omar("POST", "/chat", {"message": "Start a project"})


def test_the_chat_in_the_app_answers_in_urdu(client, auth, phone, settings, monkeypatch):
    from app import db
    from app.services import assistant, settings_store
    settings.anthropic_api_key = "test-key"
    base = {"reply": "", "service_code": "none", "source": "none", "action": "none", "suggestions": [], "unanswered": False}
    answers = {
        "لوگو کتنے کا ہے؟": base | {"reply": "لوگو اور برانڈ کٹ $300 کی ہے۔", "service_code": "GFX-001", "source": "Price list", "language": "urdu", "in_english": "How much is a logo?"},
        "کسی انسان سے بات کرا دیں": base | {"reply": "ضرور۔", "action": "person", "language": "urdu", "in_english": "Let me talk to a person"},
        "Kya aap menu bhi chhaapte hain?": base | {"reply": "Pata nahi.", "unanswered": True, "language": "roman_urdu", "in_english": "Do you print menus too?"},
    }

    async def claude(told, history, asked, schema):
        return answers[asked.split("\n")[-1]]
    monkeypatch.setattr(assistant, "_claude", claude)
    sara, me = phone(name="Sara Ahmed"), settings_store.owner_first_name()
    a = say(sara, "لوگو کتنے کا ہے؟")
    assert a["text"] == "لوگو اور برانڈ کٹ $300 کی ہے۔" and a["card"]["code"] == "GFX-001"
    try:
        out = sara("POST", "/chat", {"message": "کسی انسان سے بات کرا دیں"})
        assert out["passed_on"] and out["messages"][1]["text"] == assistant.SAY["urdu"]["passed"].format(me=me)
        out = sara("POST", "/chat", {"message": "Kya aap menu bhi chhaapte hain?"})
        assert out["passed_on"] and out["messages"][1]["text"] == assistant.SAY["roman_urdu"]["asking"].format(me=me)
        # the team reads their own words in the inbox, and the list of open questions has it in English
        m = next(x for x in client.get("/api/screens/inbox", headers=auth).json()["M"] if x["name"] == "Sara Ahmed")
        assert "Kya aap menu bhi chhaapte hain?" in m["body"] and "کسی انسان سے بات کرا دیں" in m["body"]
        assert db.one_row("SELECT note FROM knowledge_gaps WHERE question = 'Do you print menus too?'")["note"] == "Asked in the app, in Urdu"
    finally:
        db.run("DELETE FROM knowledge_gaps WHERE question = 'Do you print menus too?'")
    # without a model Urdu script is still answered in Urdu
    settings.anthropic_api_key = ""
    assert say(sara, "کیا آپ مینو چھاپتے ہیں؟")["text"] == assistant.SAY["urdu"]["asking"].format(me=me)
