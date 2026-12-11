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


def test_voicemail_plays_from_the_inbox(client, auth, monkeypatch):
    from app import db
    from app.services import phone
    row = db.one_row("""INSERT INTO inbox_messages (kind, name, phone, contact, body, facts, replies, data)
                        VALUES ('Call back', 'Voicemail from +92 300 555 0102', '+92 300 555 0102', '+92 300 555 0102', 'Left a voicemail.',
                                '[]', '["Hi"]', '{"recording": "https://api.twilio.com/2010-04-01/Accounts/AC1/Recordings/RE1.mp3"}') RETURNING id""")
    asked = []
    monkeypatch.setattr(phone, "fetch_recording", lambda url: asked.append(url) or b"ID3audio")
    r = client.get(f"/api/inbox/m{row['id']}/voicemail", headers=auth)
    assert r.status_code == 200 and r.content == b"ID3audio" and r.headers["content-type"] == "audio/mpeg"
    assert asked == ["https://api.twilio.com/2010-04-01/Accounts/AC1/Recordings/RE1"]
    m = next(x for x in client.get("/api/screens/inbox", headers=auth).json()["M"] if x["id"] == f"m{row['id']}")
    assert m["voicemail"] is True and m["replies"] == ["Hi"]
    others = [x for x in client.get("/api/screens/inbox", headers=auth).json()["M"] if not x["voicemail"]]
    assert client.get(f"/api/inbox/{others[0]['id']}/voicemail", headers=auth).status_code == 404


def test_drafted_replies_use_the_owner_name(client):
    r = client.post("/api/public/contact", json={"name": "Nadia Ali", "topic": "Something else", "body": "Hello there", "email": "nadia@example.com"},
                    headers={"X-Requested-With": "deepwork"})
    assert r.status_code in (200, 201), r.text
    from app import db
    replies = db.one_row("SELECT replies FROM inbox_messages WHERE email = 'nadia@example.com' ORDER BY id DESC LIMIT 1")["replies"]
    owner = db.one_row("SELECT name FROM users WHERE role = 'Owner' ORDER BY id LIMIT 1")["name"].split()[0]
    assert all(owner in t for t in replies) and not any("Amina" in t for t in replies if owner != "Amina")


def test_inbox_puts_call_backs_first_and_remembers_what_was_seen(client, auth):
    d = client.get("/api/screens/inbox", headers=auth).json()
    still_open = [m for m in d["M"] if not m["done"]]
    kinds = [m["kind"] for m in still_open]
    assert kinds == sorted(kinds, key=lambda k: k != "Call back")
    assert d["canText"] is False
    mid = still_open[-1]["id"]
    assert client.post(f"/api/inbox/{mid}/read", headers=auth).status_code == 200
    m = next(x for x in client.get("/api/screens/inbox", headers=auth).json()["M"] if x["id"] == mid)
    assert m["read"] is True


def _staff(client):
    from app import db
    from app.security import hash_password
    db.run("INSERT INTO users (email, name, role, password_hash) VALUES ('staff@test.example', 'Staff Person', 'Staff', %s) "
           "ON CONFLICT (email) DO NOTHING", (hash_password("staff-pass-123"),))
    tok = client.post("/api/auth/login", json={"email": "staff@test.example", "password": "staff-pass-123"}).json()["token"]
    return {"Authorization": f"Bearer {tok}"}


def test_knowledge_search_weighs_what_the_documents_say():
    from app.services import knowledge
    flutter = knowledge.search("Do you build Flutter apps?")
    assert flutter and flutter[0][1] < 0.35  # "Flutter" is in nothing Fin knows, so the match is weak
    assert knowledge.search("Do you do revisions?")[0][1] >= 0.9  # the FAQ says "two rounds of revisions"
    assert knowledge.search("How much for an SEO audit?")[0][0] == "Price list"
    assert not any("Word files" in h[2] for h in knowledge.search("Do you do WordPress?"))
    assert knowledge.search("Do you sign NDAs?") == []


def test_offline_answers_follow_the_catalogue(client, auth):
    from app.services import assistant
    staff = _staff(client)
    assert client.patch("/api/catalogue/GFX-001", json={"price": "$320"}, headers=staff).status_code == 403
    assert client.patch("/api/catalogue/GFX-001", json={"price": "$320"}, headers=auth).status_code == 200
    try:
        assert "$320" in assistant.rules_answer("How much is a logo?")["text"]
    finally:
        client.patch("/api/catalogue/GFX-001", json={"price": "$300"}, headers=auth)
    assert "$1,200" not in assistant.rules_answer("Can I get it by email?")["text"]  # "ai" inside "email" is not AI
    assert assistant.rules_answer("Do you host websites?").get("unknown")  # not the price of a website
    assert "podcast" in assistant.rules_answer("How much is a podcast edit?")["text"]


def test_catalogue_prices_are_written_one_way(client, auth):
    from app.routers.actions import parse_price
    assert parse_price("1200", "$450") == (120000, "$1,200")
    assert parse_price("$45.5", "$450") == (4550, "$45.50")
    assert parse_price("250", "$200 / pack") == (25000, "$250 / pack")  # the unit stays
    assert parse_price("$60/minute", "$40 / minute") == (6000, "$60 / minute")
    assert parse_price("quote", "$900") == (None, "Quote")
    assert client.patch("/api/catalogue/VID-001", json={"price": "about two hundred"}, headers=auth).status_code == 422
    r = client.patch("/api/catalogue/VID-001", json={"price": "210", "availability": "limited"}, headers=auth)
    try:
        assert r.status_code == 200
        row = next(c for c in client.get("/api/screens/catalogue", headers=auth).json()["C"] if c[0] == "VID-001")
        assert row[3] == "$210 / pack" and row[5] == "limited"
        assert client.get("/api/screens/catalogue", headers=auth).json()["log"][0][0].startswith("Short-form Reel Pack")
    finally:
        client.patch("/api/catalogue/VID-001", json={"price": "$200", "availability": "available"}, headers=auth)


def test_threshold_is_the_owners_and_decides_what_fin_answers(client, auth):
    from app.services import knowledge
    assert client.put("/api/knowledge/threshold", json={"value": 0.5}, headers=_staff(client)).status_code == 403
    assert client.put("/api/knowledge/threshold", json={"value": 0.7}, headers=auth).status_code == 422
    assert client.put("/api/knowledge/threshold", json={"value": 0.5}, headers=auth).json()["threshold"] == 0.5
    try:
        assert knowledge.threshold() == 0.5
        assert client.get("/api/screens/knowledge", headers=auth).json()["threshold"] == 0.5
        t = client.post("/api/knowledge/test", json={"question": "Do you build Flutter apps?"}, headers=auth).json()
        assert t["threshold"] == 0.5 and t["hits"][0][1] < 0.5  # the screen hands this one over
        t = client.post("/api/knowledge/test", json={"question": "Do you do revisions?"}, headers=auth).json()
        assert t["kb"] and t["hits"][0][1] >= 0.5 and "two rounds" in t["answer"]
    finally:
        client.put("/api/knowledge/threshold", json={"value": 0.35}, headers=auth)


def test_staff_uploads_wait_for_the_owner(client, auth):
    from app import db
    staff = _staff(client)
    up = client.post("/api/knowledge/upload", headers=staff,
                     files={"file": ("refund-terms.txt", b"Refunds after delivery are decided by the owner within five working days.")})
    assert up.status_code == 200, up.text
    doc = up.json()
    try:
        assert doc["status"] == "Needs approval" and doc["kind"] == "Policy"
        rows = client.get("/api/screens/knowledge", headers=auth).json()["D"]
        assert any(r[5] == doc["id"] and r[4] == "Needs approval" and r[6] == "Staff Person" for r in rows)
        assert client.post(f"/api/knowledge/docs/{doc['id']}/approve", headers=staff).status_code == 403
        assert client.post(f"/api/knowledge/docs/{doc['id']}/approve", headers=auth).status_code == 200
        assert db.one_row("SELECT status FROM knowledge_docs WHERE id = %s", (doc["id"],))["status"] == "Live"
        mine = client.post("/api/knowledge/upload", headers=auth, files={"file": ("about-us.md", b"# About\nWe are a small studio in Karachi.")}).json()
        assert mine["status"] == "Live" and mine["kind"] == "Company"
        db.run("DELETE FROM knowledge_docs WHERE id = %s", (mine["id"],))
        bad = client.post("/api/knowledge/upload", headers=auth, files={"file": ("setup.exe", b"MZ")})
        assert bad.status_code == 422
    finally:
        db.run("DELETE FROM knowledge_docs WHERE id = %s", (doc["id"],))


def test_answering_a_question_fin_missed(client, auth):
    from app import db
    from app.services import knowledge
    gaps = client.get("/api/screens/knowledge", headers=auth).json()["GAPS"]
    nda = next(g for g in gaps if g[0] == "Do you sign NDAs?")
    answer = {"answer": "Yes. We sign your NDA before a discovery call, usually within one working day."}
    assert client.post(f"/api/knowledge/gaps/{nda[4]}/answer", json=answer, headers=_staff(client)).status_code == 403
    assert client.post(f"/api/knowledge/gaps/{nda[4]}/answer", json=answer, headers=auth).status_code == 200
    try:
        gaps = client.get("/api/screens/knowledge", headers=auth).json()["GAPS"]
        assert next(g for g in gaps if g[4] == nda[4])[5] == "answered"  # stays on screen for the day, ticked
        hit = knowledge.search("Do you sign NDAs?")[0]
        assert hit[0] == "Answers from the team" and hit[1] >= 0.9
        assert db.one_row("SELECT answered_at FROM knowledge_gaps WHERE id = %s", (nda[4],))["answered_at"]
    finally:
        db.run("UPDATE knowledge_gaps SET status = 'open', answered_at = NULL WHERE id = %s", (nda[4],))
        db.run("DELETE FROM knowledge_docs WHERE title = 'Answers from the team'")


def test_model_answers_without_a_matching_passage_are_handed_over(client, settings, monkeypatch):
    from app.services import assistant
    settings.anthropic_api_key = "test-key"

    async def fake(history, question):
        return {"text": "Yes, we build Flutter apps.", "src": "Services FAQ", "chips": []}
    monkeypatch.setattr(assistant, "_claude", fake)
    r = client.post("/api/public/assistant", json={"message": "Do you build Flutter apps?"}).json()
    assert r["text"] == assistant.HANDOVER
    r = client.post("/api/public/assistant", json={"message": "Do you do revisions?"}).json()
    assert r["text"] == "Yes, we build Flutter apps."  # a good match: the model's answer stands
