SCREENS = ["nav", "orders", "calls", "call?ref=c_0102", "escalations", "inbox", "knowledge", "catalogue", "agent", "website",
           "settings", "emails", "overview", "mobile", "analytics", "live"]


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["ok"] is True


def test_screens_need_sign_in(client):
    assert client.get("/api/screens/orders").status_code == 401


def test_every_screen_loads(client, auth):
    for name in SCREENS:
        r = client.get(f"/api/screens/{name}", headers=auth)
        assert r.status_code == 200, (name, r.text[:300])
        assert "nav" in r.json() or name == "nav"


def test_top_bar(client, auth):
    top = client.get("/api/screens/nav", headers=auth).json()["top"]
    assert [s[0] for s in top["stats"]] == ["Calls", "Orders", "Booked", "Avg reply"]
    assert all(len(s[2]) == 7 for s in top["stats"])
    assert top["banner"]["name"] == "Ali Siddiqui"  # an angry caller waits before a promised call back
    assert any(p[0] == "Actions" for p in top["palette"])


def test_website_request_reaches_the_dashboard(client, auth):
    r = client.post("/api/public/requests", json={
        "name": "Nadia Test", "picks": [0], "goal": 0, "vibe": [], "budget": 1, "when": 1,
        "desc": "A landing page for a small bakery in Lahore.", "email": "nadia@example.com", "phone": "", "agree": True})
    assert r.status_code == 200, r.text
    number = r.json()["number"]
    rows = client.get("/api/screens/orders", headers=auth).json()["B"]
    assert any(b[0] == number for b in rows)
    track = client.get(f"/api/public/orders/{number}")
    assert track.status_code == 200 and track.json()["name"] == "Nadia"


def test_move_order_and_cancel_needs_a_reason(client, auth):
    number = client.get("/api/screens/orders", headers=auth).json()["B"][0][0]
    assert client.patch(f"/api/orders/{number}", json={"status": "Confirmed"}, headers=auth).status_code == 200
    assert client.patch(f"/api/orders/{number}", json={"status": "Cancelled"}, headers=auth).status_code == 422
    r = client.patch(f"/api/orders/{number}", json={"status": "Cancelled", "reason": "Test"}, headers=auth)
    assert r.status_code == 200


def test_order_by_hand_with_blank_email(client, auth):
    r = client.post("/api/orders", json={"name": "Walk In", "email": "", "items": [{"name": "Landing Page", "price": 450}]}, headers=auth)
    assert r.status_code == 200, r.text


def test_inbox_ids_from_the_screen_work(client, auth):
    m = client.get("/api/screens/inbox", headers=auth).json()["M"][0]
    assert client.post(f"/api/inbox/{m['id']}/done", json={"how": "Handled"}, headers=auth).status_code == 200
    assert client.post(f"/api/inbox/{m['id']}/reopen", headers=auth).status_code == 200


def test_sample_emails_are_never_sent(client, auth):
    rows = client.get("/api/screens/emails", headers=auth).json()["R"]
    sample = next(r for r in rows if r[5] == "Retrying")
    assert client.post(f"/api/emails/{sample[0]}/retry", headers=auth).status_code == 409


def test_staff_can_not_change_settings(client, auth):
    from app import db
    from app.security import hash_password
    db.run("INSERT INTO users (email, name, role, password_hash) VALUES ('staff@test.example', 'Staff Person', 'Staff', %s) "
           "ON CONFLICT (email) DO NOTHING", (hash_password("staff-pass-123"),))
    tok = client.post("/api/auth/login", json={"email": "staff@test.example", "password": "staff-pass-123"}).json()["token"]
    base = client.get("/api/screens/settings", headers=auth).json()["BASE"]
    r = client.put("/api/settings", json={"days": base["days"], "alerts": base["alerts"], "roles": {}, "invites": []},
                   headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 403


def test_escalation_reminder_comes_back_in_the_notifications(client, auth):
    from app import db
    ref = client.get("/api/screens/escalations", headers=auth).json()["E"][0][0]
    r = client.post(f"/api/escalations/{ref}/remind", headers=auth)
    assert r.status_code == 200 and len(r.json()["at"]) == 5
    notes = [n["text"] for n in client.get("/api/screens/nav", headers=auth).json()["top"]["notes"]]
    assert not any(t.startswith("Reminder:") for t in notes)  # not due yet
    db.run("UPDATE escalations SET data = data || jsonb_build_object('remind_at', (now() - interval '1 minute')::text) WHERE ref = %s", (ref,))
    top = client.get("/api/screens/nav", headers=auth).json()["top"]
    assert any(n["text"].startswith("Reminder:") and n["href"].endswith(ref) for n in top["notes"])


def test_fin_knows_how_an_earlier_escalation_was_settled():
    from app import db
    from app.services import fin_voice
    db.run("""INSERT INTO escalations (ref, rule, reason, customer_name, phone, status, resolved_at, resolution)
              VALUES ('e_test_hist', 'E7', 'Angry caller', 'Test Caller', '+92 300 555 0101', 'resolved', now(), 'Called back: new date Saturday')""")
    text = fin_voice.caller_history("+923005550101")
    assert "new date Saturday" in text and "<caller_history>" in text
    assert fin_voice.caller_history("+923005550199") == ""
    assert fin_voice.caller_history("Unknown") == ""
