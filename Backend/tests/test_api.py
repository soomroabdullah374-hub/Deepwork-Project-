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


def test_tracker_samples_are_demo_orders_only(client):
    from app import db
    samples = client.get("/api/public/track-samples").json()
    numbers = [s["number"] for s in samples]
    with db.tx() as c:
        demo = [r["number"] for r in c.execute("SELECT number FROM orders WHERE demo AND status <> 'Cancelled' ORDER BY number")]
    assert 1 <= len(numbers) <= 3 and set(numbers) <= set(demo)
    design = [n for n in ["DW-2026-0042", "DW-2026-0056", "DW-2026-0060"] if n in demo]
    assert numbers[:len(design)] == design  # the design's samples first
    assert all({"name", "items", "stage", "due", "times", "headline", "coord"} <= set(s) for s in samples)
    # once the demo data is gone, no order is offered, however many customers there are
    try:
        with db.tx() as c:
            c.execute("UPDATE orders SET demo = false WHERE number = ANY(%s)", (demo,))
        assert client.get("/api/public/track-samples").json() == []
    finally:
        with db.tx() as c:
            c.execute("UPDATE orders SET demo = true WHERE number = ANY(%s)", (demo,))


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


def test_links_open_the_order_or_hand_over_they_name(client, auth):
    from app import db
    calls = {r["ref"]: (r["call_ref"] or "", r["n"] or "") for r in db.all_rows(
        "SELECT e.ref, e.call_ref, coalesce(e.order_number, c.order_number) AS n FROM escalations e LEFT JOIN calls c ON c.ref = e.call_ref")}
    rows = client.get("/api/screens/escalations", headers=auth).json()["E"]
    assert rows and all(tuple(e[19:21]) == calls[e[0]] for e in rows)
    assert any(e[19] and e[20] for e in rows)      # at least one came from a call about an order
    top = client.get("/api/screens/nav", headers=auth).json()["top"]
    orders = [n for n in top["notes"] if n["href"].startswith("DashOrders")]
    who = {r["number"]: r["customer_name"] for r in db.all_rows("SELECT number, customer_name FROM orders")}
    opens = [(n["href"].split("?order=")[1], n["text"]) for n in orders]
    assert opens and all(num in text or text.startswith(who[num] + " asked for a quote: ") for num, text in opens)
    found = [p for p in top["palette"] if p[0] == "Orders"]
    assert found and all(p[2].startswith(p[4].split("?order=")[1] + " ") for p in found)
    waiting = [p for p in top["palette"] if p[3].startswith("Escalated")]
    assert waiting and all(p[4].split("?ref=")[1] in calls for p in waiting)


def test_owner_sets_the_goal_and_the_call_minutes(client, auth):
    from app import db
    from app.services import settings_store
    tok = client.post("/api/auth/login", json={"email": "staff@test.example", "password": "staff-pass-123"}).json()["token"]
    assert client.put("/api/settings/targets", json={"monthly_goal": 40000}, headers={"Authorization": f"Bearer {tok}"}).status_code == 403

    def put(body, code=200):
        r = client.put("/api/settings/targets", json=body, headers=auth)
        assert r.status_code == code, r.text
        return r.json()

    before = settings_store.get("business")
    try:
        put({}, 422), put({"monthly_goal": 5}, 422), put({"minutes_limit": 0}, 422)
        assert put({"monthly_goal": 40000})["monthly_goal"] == 40000
        over = client.get("/api/screens/overview", headers=auth).json()
        assert over["goal"] == 40000 and over["head"]["goalText"] == "of $40k goal"
        # an hour and forty minutes of talking is over 80% of two hours
        db.run("INSERT INTO calls (ref, caller_phone, started_at, ended_at, duration_sec, status, outcome) "
               "VALUES ('c_8100', '+923000000000', now(), now(), 6000, 'ended', 'Question answered')")
        used = client.get("/api/screens/nav", headers=auth).json()["minutes"]["used"]
        put({"minutes_limit": used + 1})
        nav = client.get("/api/screens/nav", headers=auth).json()
        assert nav["minutes"]["limit"] == used + 1 and nav["minutes"]["alert"] <= used
        assert any(n["text"].startswith(f"{used:,} of {used + 1:,} call minutes used") for n in nav["top"]["notes"])
        put({"minutes_limit": used * 10})
        assert not any("call minutes used" in n["text"] for n in client.get("/api/screens/nav", headers=auth).json()["top"]["notes"])
        # the Settings screen saves the hours and alerts, and leaves both numbers alone
        base = client.get("/api/screens/settings", headers=auth).json()["BASE"]
        assert client.put("/api/settings", json={"days": base["days"], "alerts": base["alerts"], "roles": {}, "invites": []}, headers=auth).status_code == 200
        b = settings_store.get("business")
        assert (b["monthly_goal"], b["minutes_limit"]) == (40000, used * 10)
    finally:
        db.run("DELETE FROM calls WHERE ref = 'c_8100'")
        settings_store.put("business", before, "test")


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


def test_written_brief_reaches_the_inbox_with_its_own_reference(client):
    r = client.post("/api/public/contact", json={"name": "Omar Farooq", "topic": "Data", "email": "omar@example.com",
                                                 "body": "We need a dashboard for our weekly sales.", "source": "brief"})
    assert r.status_code == 200, r.text
    from app import db
    m = db.one_row("SELECT * FROM inbox_messages WHERE email = 'omar@example.com' ORDER BY id DESC LIMIT 1")
    assert r.json()["ref"].startswith("BR-") and r.json()["ref"].endswith(f"-{m['id']:04d}")
    assert ["About", "Data"] in m["facts"] and ["Came from", "Written brief"] in m["facts"]
    contact = client.post("/api/public/contact", json={"name": "Omar Farooq", "body": "Hello again", "email": "omar@example.com"})
    assert contact.json()["ref"].startswith("MSG-")
    assert client.post("/api/public/contact", json={"name": "X", "body": "Hello", "email": "x@example.com", "source": "other"}).status_code == 422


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


def test_website_chat_keeps_its_conversation_and_ratings(client):
    from app import db
    first = client.post("/api/public/assistant", json={"message": "How much is a website?", "page": "/pricing"}).json()
    sid = first["session_id"]
    assert first["card"]["href"] == "SvcBusinessWebsite.dc.html" and first["card"]["color"].startswith("#")
    # the next question carries on the same conversation; "start a project" hands over to the form
    nxt = client.post("/api/public/assistant", json={"message": "I want to start a project", "session_id": sid}).json()
    assert nxt["session_id"] == sid and nxt.get("start") is True
    try:
        assert db.one_row("SELECT count(*) AS n FROM chat_messages WHERE session_id = %s", (sid,))["n"] == 4
        assert db.one_row("SELECT page FROM chat_sessions WHERE id = %s", (sid,))["page"] == "/pricing"
        # a rating only counts from the conversation it belongs to
        assert client.post("/api/public/assistant/rate", json={"message_id": nxt["message_id"], "session_id": sid, "value": 1}).json()["ok"]
        other = "00000000-0000-4000-8000-000000000000"
        assert not client.post("/api/public/assistant/rate", json={"message_id": first["message_id"], "session_id": other, "value": -1}).json()["ok"]
        assert db.one_row("SELECT rating FROM chat_messages WHERE id = %s", (nxt["message_id"],))["rating"] == 1
        assert db.one_row("SELECT rating FROM chat_messages WHERE id = %s", (first["message_id"],))["rating"] is None
    finally:
        db.run("DELETE FROM chat_messages WHERE session_id = %s", (sid,))
        db.run("DELETE FROM chat_sessions WHERE id = %s", (sid,))


def test_website_prices_follow_the_catalogue(client, auth):
    """The website shows the catalogue (GET /public/site) and the project form prices its order from it."""
    from app import db

    def request(picks):
        r = client.post("/api/public/requests", json={
            "name": "Price Test", "picks": picks, "goal": 0, "vibe": [], "budget": 1, "when": 1,
            "desc": "Checking that the form uses the catalogue.", "email": "price@example.com", "phone": "", "agree": True})
        assert r.status_code == 200, r.text
        return db.all_rows("SELECT i.name, i.price_cents FROM order_items i JOIN orders o ON o.id = i.order_id "
                           "WHERE o.number = %s ORDER BY i.position", (r.json()["number"],))

    site = {s["code"]: s for s in client.get("/api/public/site").json()["services"]}
    assert len(site) == 28 and site["WEB-001"] == {"code": "WEB-001", "price": "$450", "cents": 45000, "days": 5, "av": "available"}
    assert site["WEB-004"]["price"] == "Quote" and site["WEB-004"]["cents"] is None
    assert request([0, 1]) == [{"name": "Website", "price_cents": 45000}, {"name": "Online store", "price_cents": 240000}]
    try:
        client.patch("/api/catalogue/WEB-001", json={"price": "$520", "days": 6}, headers=auth)
        client.patch("/api/catalogue/WEB-003", json={"availability": "paused"}, headers=auth)
        site = {s["code"]: s for s in client.get("/api/public/site").json()["services"]}
        assert site["WEB-001"]["price"] == "$520" and site["WEB-001"]["days"] == 6
        assert site["WEB-003"]["price"] is None and site["WEB-003"]["av"] == "paused"  # hidden while paused
        # "Website" starts at the lower of the landing page and the business website; a paused store is quoted by a person
        assert request([0, 1]) == [{"name": "Website", "price_cents": 52000}, {"name": "Online store", "price_cents": None}]
        client.patch("/api/catalogue/WEB-001", json={"price": "$1,000"}, headers=auth)
        assert request([0])[0]["price_cents"] == 90000
    finally:
        client.patch("/api/catalogue/WEB-001", json={"price": "$450", "days": 5}, headers=auth)
        client.patch("/api/catalogue/WEB-003", json={"availability": "limited"}, headers=auth)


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
    monkeypatch.setattr(assistant, "_model", fake)
    r = client.post("/api/public/assistant", json={"message": "Do you build Flutter apps?"}).json()
    assert r["text"] == assistant.HANDOVER
    r = client.post("/api/public/assistant", json={"message": "Do you do revisions?"}).json()
    assert r["text"] == "Yes, we build Flutter apps."  # a good match: the model's answer stands


def test_agent_drafts_and_test_calls(client, auth):
    from app.services import settings_store
    saved = settings_store.get("agent")
    form = {"greeting": "Thanks for calling DeepWork. I'm Fin, an automated assistant, and this call may be recorded.",
            "voice": "Calm", "speed": 90, "traits": [1, 3, 0], "langs": ["English", "Urdu"], "rules": {"E8": 6000}}
    staff = _staff(client)
    try:
        r = client.put("/api/agent", json=form, headers=staff)  # anyone can save a draft
        assert r.status_code == 200 and r.json()["draft"] is True
        assert client.put("/api/agent", json=form | {"publish": True}, headers=staff).status_code == 403
        d = client.get("/api/screens/agent", headers=auth).json()
        assert d["draft"]["voice"] == "Calm" and d["draft"]["rules"]["E8"] == 6000 and d["version"] == saved["version"]
        assert client.put("/api/agent", json=form | {"traits": [5, 1, 1]}, headers=auth).status_code == 422
        # a greeting that does not say the call is recorded fails its test call and nothing goes live
        r = client.put("/api/agent", json=form | {"greeting": "Hello, this is Fin, an automated assistant.", "publish": True}, headers=auth).json()
        assert r["ok"] is False and len(r["tests"]) == 26
        assert [t[0] for t in r["tests"] if not t[1]] == ["The greeting says the call is recorded"]
        assert settings_store.get("agent")["version"] == saved["version"]
        r = client.put("/api/agent", json=form | {"publish": True}, headers=auth).json()
        assert r["ok"] is True and all(t[1] for t in r["tests"]) and r["version"] == saved["version"] + 1
        d = client.get("/api/screens/agent", headers=auth).json()
        assert d["draft"] is None and d["voice"] == "Calm" and d["traits"] == [1, 3, 0]
        assert d["history"][0][1].startswith("E8 $5,000 to $6,000, new greeting, calm voice, speed 0.90x, personality")
        assert d["history"][0][2].endswith("Just now")
    finally:
        settings_store.put("agent", saved, "test")


def test_fin_speaks_as_the_agent_screen_says(client, settings):
    from app.services import agent_setup, fin_voice, settings_store
    agent = settings_store.get("agent") | {"voice": "Bright", "speed": 110, "traits": [4, 0, 4], "langs": ["English", "Urdu"]}
    assert agent_setup.voice_string(agent, settings) == "UgBBYS2sOqTuMpoF3BR0-1.10_0.35_0.75"
    settings.voice_name = "21m00Tcm4TlvDq8ikWAM-v4"
    assert agent_setup.voice_string(agent, settings) == "21m00Tcm4TlvDq8ikWAM-v4-1.00_0.35_0.75"  # v4 has no speed control
    settings.voice_tts_provider, settings.voice_name = "Google", "en-US-Journey-O"
    assert agent_setup.voice_string(agent, settings) == "en-US-Journey-O"
    system = fin_voice.build_system(agent)
    assert "Be casual and chatty" in system and "Answer in as few words as possible" in system
    assert "Reply in the language the caller uses" in system and "Suggest extras that fit" in system


def test_call_funnel_steps():
    from app.services import agent_setup
    order = {"order_number": "DW-1", "outcome": "Order taken", "duration_sec": 200, "transcript": [
        ["00:00", "a", "Hello"], ["00:06", "u", "I need a website"], ["00:20", "a", "A Business Website is $900."],
        ["01:10", "a", "Can I take your name?"], ["02:30", "a", "The total is $900. Shall I place it?"],
        ["02:50", "t", "confirm_order(...)", "DW-1"]]}
    assert agent_setup.call_steps(order) == (5, [0, 6, 20, 70, 150, 170])
    early = {"order_number": None, "outcome": "Hung up early", "duration_sec": 3, "transcript": [["00:00", "a", "Hello"]]}
    asked = {"order_number": None, "outcome": "Question answered", "duration_sec": 40,
             "transcript": [["00:00", "a", "Hello"], ["00:05", "u", "Are you open on Sunday?"]]}
    steps = agent_setup.funnel([order, early, asked])["steps"]
    assert [s[1] for s in steps] == [3, 2, 1, 1, 1, 1]
    assert steps[0][2] == 5 and steps[1][2] == 24  # average seconds in each step: (6 + 3 + 5) / 3 and (14 + 35) / 2
    assert steps[0][3] == "1 caller hung up during the greeting, mostly within 5 seconds."
    assert steps[5][3] == "1 call ended with a confirmed order."


def test_opening_hours_come_from_settings():
    from app.services import assistant
    a = assistant.rules_or_kb("Are you open on Sunday?")
    assert a["text"].startswith("We're open Monday to Friday 09:00 to 18:00 and Saturday 10:00 to 15:00") and "closed on Sunday" in a["text"]
    assert "working days" in assistant.rules_or_kb("How long does a website take?")["text"]


def test_website_visits_are_counted(client, auth):
    from app.services import visits
    assert visits.page_name("/services/landing-page") == "Services" and visits.page_name("/pricing/") == "Pricing"
    assert visits.page_name("/states") is None and visits.page_name("/wp-admin") is None
    before = client.get("/api/screens/website", headers=auth).json()["visitors"]

    def send(body, ua="Mozilla/5.0"):
        return client.post("/api/public/visit", content=body, headers={"Content-Type": "text/plain", "User-Agent": ua})

    assert send('{"view":"t-view-00001","visitor":"t-visitor-001","path":"/work","depth":30}').status_code == 204
    # the same page view again: depth only grows, and a tap on the phone number counts
    assert send('{"view":"t-view-00001","visitor":"t-visitor-001","path":"/work","depth":10,"call":true}').status_code == 204
    # another visitor id can not change it; bots and made-up paths are not counted
    send('{"view":"t-view-00001","visitor":"t-visitor-999","path":"/work","depth":100,"call":true}')
    send('{"view":"t-view-00002","visitor":"t-visitor-002","path":"/work","depth":50}', ua="Googlebot/2.1")
    send('{"view":"t-view-00003","visitor":"t-visitor-003","path":"/wp-login.php","depth":50}')
    assert send("not json").status_code == 422
    assert send('{"view":"x","visitor":"t-visitor-001","path":"/"}').status_code == 422

    after = client.get("/api/screens/website", headers=auth).json()["visitors"]
    work0, work1 = ({p[0]: p for p in v["pages"]}["Work"] for v in (before, after))
    assert (work1[1] - work0[1], work1[2] - work0[2]) == (1, 1), (work0, work1)
    assert after["now"] == before["now"] + 1 and after["today"] == before["today"] + 1
    assert len(after["bars"]) == 30 and after["bars"][-1] >= 1 and len(after["pages"]) == 5
    from app import db
    rows = db.all_rows("SELECT view_id, depth, calls FROM site_visits WHERE view_id LIKE 't-view-%' ORDER BY view_id")
    assert [(r["view_id"], r["depth"], r["calls"]) for r in rows] == [("t-view-00001", 30, 1)]


def test_what_callers_ask_is_grouped():
    from app.services import insights

    def said(*lines):
        return [["00:00", "a", "Hello, this is Fin."]] + [[f"00:0{i + 1}", "u", t] for i, t in enumerate(lines)]

    assert insights.call_questions(said("Hi, how much for a website?", "And how long would it take?")) == [
        ("How much is a website?", "prices"), ("How long does it take?", "delivery times")]
    # later turns count only when they are questions: "Bank transfer is fine" is an answer
    assert insights.call_questions(said("I need someone to edit my podcast.", "Yes.", "Bank transfer is fine.")) == []
    assert insights.call_questions(said("Hi, I wanted to ask about late order dw-2026-0050.")) == [("Where is my order?", "an existing order")]
    assert [q for q, _ in insights.call_questions(said("Do you sign NDAs?", "ok", "Can I talk to a real person?"))] == [
        "Do you sign NDAs?", "Can I talk to a person?"]
    rows = [{"transcript": said("What does a site cost?")}, {"transcript": said("how much is a website")},
            {"transcript": said("When are you open on Sunday?")}]
    assert insights.top_questions(rows, rows[:1]) == [["How much is a website?", 2, 1], ["When are you open?", 1, 1]]
    assert [insights.share_words(*x) for x in ((2, 3), (1, 2), (10, 10), (0, 5), (1, 4))] == [
        "about two in three", "about one in two", "almost all", "hardly any", "about one in four"]


def test_analytics_numbers_come_from_the_calls(client, auth):
    R = client.get("/api/screens/analytics", headers=auth).json()["R"]
    for days in ("7", "14", "30"):
        r = R[days]
        assert len(r["calls"]) == len(r["orders"]) == len(r["labels"]) == int(days)
        assert [k[0] for k in r["kpi"]] == ["Calls", "Orders", "Booked", "Handed to a person", "Typical reply"]
        assert all(len(k[4]) == int(days) for k in r["kpi"])
        assert r["F"][0][1] == r["total"] >= r["F"][1][1] >= r["F"][2][1] >= r["F"][3][1]
        assert len(r["FN"]) == 4 and all(isinstance(t, str) and t for t in r["FN"])
        assert all(len(q) == 4 for q in r["TQ"]) and r["srcNote"].endswith(".")
    nda = [q for q in R["30"]["TQ"] if q[0] == "Do you sign NDAs?"]
    assert nda and nda[0][3] is True  # still an open knowledge gap, so it shows in red


def test_email_resend_retry_and_what_happened(client, auth, settings, monkeypatch):
    from app import db
    from app.services import email as mail

    class Resp:
        def __init__(self, code, body):
            self.status_code, self._body, self.text = code, body, str(body)

        def json(self):
            return self._body

    answers, sent_to = {}, []

    def fake_post(url, **kw):  # Resend's reply for each address; anything else is accepted
        to = kw["json"]["to"][0]
        sent_to.append(to)
        return answers.get(to) or Resp(200, {"id": "msg_" + to})

    monkeypatch.setattr(mail.httpx, "post", fake_post)

    def add(to, status="Queued"):
        return db.one_row("""INSERT INTO email_log (kind, to_email, status, subject, body, attempts, last_error)
                             VALUES ('Customer confirmation', %s, %s, 'Your order', 'Hi', 1, %s) RETURNING id""",
                          (to, status, "Mailbox not found" if status == "Bounced" else None))["id"]

    def row(eid):
        r = next(x for x in client.get("/api/screens/emails", headers=auth).json()["R"] if x[9] == eid)
        return r[5], r[3], [e[0] for e in r[12]]

    # a bounced address, fixed and sent again: without a Resend key it waits in the queue
    eid = add("nadia@exmaple.com", "Bounced")
    assert row(eid) == ("Bounced", "nadia@exmaple.com", ["Queued", "Rejected: Mailbox not found"])
    settings.resend_api_key = ""
    r = client.post(f"/api/emails/e{eid}/resend", json={"to": "nadia@example.com"}, headers=auth)
    assert r.json() == {"ok": True, "sending": False}
    assert row(eid) == ("Queued", "nadia@example.com", ["Queued", "Waiting: sending starts once an email account is connected"])
    assert client.post(f"/api/emails/e{eid}/resend", json={"to": "not an address"}, headers=auth).status_code == 422

    # with a key it goes out, and Resend's delivery event marks it delivered
    settings.resend_api_key = "re_test"
    assert client.post(f"/api/emails/e{eid}/retry", headers=auth).json() == {"ok": True, "sending": True}
    assert "nadia@example.com" in sent_to and row(eid)[0] == "Sent"
    mail.apply_webhook({"type": "email.delivered", "data": {"email_id": "msg_nadia@example.com"}})
    assert row(eid) == ("Delivered", "nadia@example.com", ["Queued", "Sent", "Delivered to inbox"])

    # sending again starts a fresh timeline, and a late report about the earlier message is ignored
    settings.resend_api_key = ""
    client.post(f"/api/emails/e{eid}/resend", json={"to": "nadia.k@example.com"}, headers=auth)
    mail.apply_webhook({"type": "email.bounced", "data": {"email_id": "msg_nadia@example.com", "bounce": {"message": "Old"}}})
    assert row(eid) == ("Queued", "nadia.k@example.com", ["Queued", "Waiting: sending starts once an email account is connected"])
    settings.resend_api_key = "re_test"

    # an address Resend refuses fails at once; a server error is tried again later
    bad, busy = add("bad@nowhere.example"), add("busy@slow.example")
    answers["bad@nowhere.example"] = Resp(422, {"message": "Invalid `to` field"})
    answers["busy@slow.example"] = Resp(503, {"message": "Service unavailable"})
    mail.send_pending()
    assert row(bad) == ("Bounced", "bad@nowhere.example", ["Queued", "Rejected: Invalid `to` field"])
    status, _, events = row(busy)
    assert status == "Retrying" and events[1] == "Attempt 2 of 5 failed: 503: Service unavailable" and events[2] == "Next automatic try"


def _member(client, email, role, password="member-pass-123"):
    """A team member who is signed in: (user id, auth headers)."""
    from app import db
    from app.security import hash_password
    db.run("""INSERT INTO users (email, name, role, password_hash) VALUES (%s, %s, %s, %s)
              ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role""",
           (email, email.split("@")[0].title(), role, hash_password(password)))
    tok = client.post("/api/auth/login", json={"email": email, "password": password}).json()["token"]
    return db.one_row("SELECT id FROM users WHERE email = %s", (email,))["id"], {"Authorization": f"Bearer {tok}"}


def test_viewers_can_look_but_not_change(client, auth):
    from app import db
    uid, viewer = _member(client, "viewer@test.example", "Viewer")
    try:
        assert client.get("/api/screens/escalations", headers=viewer).status_code == 200
        ref = client.get("/api/screens/escalations", headers=auth).json()["E"][0][0]
        r = client.post(f"/api/escalations/{ref}/take", headers=viewer)
        assert r.status_code == 403 and r.json()["detail"].startswith("Viewers can look around")
        assert client.post("/api/me/notifications/read", headers=viewer).status_code == 200  # only their own view
    finally:
        db.run("DELETE FROM users WHERE id = %s", (uid,))


def test_owner_manages_the_team_from_settings(client, auth):
    from app import db
    from app.security import make_invite_token
    data = client.get("/api/screens/settings", headers=auth).json()
    base, me = data["BASE"], data["me"]["id"]
    staff_id, _ = _member(client, "member1@test.example", "Staff")
    gone_id, gone = _member(client, "member2@test.example", "Staff")

    def put(**k):
        return client.put("/api/settings", headers=auth,
                          json=dict({"days": base["days"], "alerts": base["alerts"], "roles": {}, "remove": [], "invites": []}, **k))
    try:
        days = [d[:] for d in base["days"]]
        days[0] = [1, "15:00", "13:00"]
        assert put(days=days).json()["detail"] == "Closing time must be after opening time."
        alerts = [a[:] for a in base["alerts"]]
        alerts[2] = [0, 0, 0]
        assert put(alerts=alerts).status_code == 422
        assert put(remove=[me]).json()["detail"] == "You can't remove yourself from the team."
        assert put(roles={str(me): "Staff"}).status_code == 422

        # a role change, a removal and an invite are saved together
        r = put(roles={str(staff_id): "Viewer"}, remove=[gone_id], invites=[{"email": "New.Person@test.example", "role": "Viewer"}])
        assert r.status_code == 200 and r.json()["invited"] == ["new.person@test.example"]
        assert db.one_row("SELECT role FROM users WHERE id = %s", (staff_id,))["role"] == "Viewer"
        assert client.get("/api/screens/settings", headers=gone).status_code == 401  # signed out at once
        assert client.get("/api/screens/settings", headers=auth).json()["BASE"]["invites"] == [{"email": "new.person@test.example", "role": "Viewer"}]
        sent = db.one_row("SELECT body FROM email_log WHERE kind = 'Team invite' AND to_email = 'new.person@test.example'")
        assert "as a Viewer" in sent["body"]

        # an open invite's role can still change, and accepting it gives the new role
        token = make_invite_token("new.person@test.example", "Viewer")
        assert put(invites=[{"email": "new.person@test.example", "role": "Staff"}]).json()["invited"] == []  # not sent twice
        assert client.get("/api/auth/invite", params={"token": token}).json()["role"] == "Staff"
        r = client.post("/api/auth/invite/accept", json={"token": token, "name": "New Person", "password": "new-pass-123"})
        assert r.status_code == 200 and r.json()["user"]["role"] == "Staff"

        # a withdrawn invite stops working
        put(invites=[{"email": "late@test.example", "role": "Staff"}])
        late = make_invite_token("late@test.example", "Staff")
        put(invites=[])
        assert client.get("/api/auth/invite", params={"token": late}).json()["detail"].startswith("This invite was withdrawn")
    finally:
        db.run("DELETE FROM users WHERE email IN ('member1@test.example', 'member2@test.example', 'new.person@test.example')")
        put()


def test_fin_says_whether_there_is_a_number_to_dial(client, auth):
    from app import db
    from app.services import app_chat, app_prompt, assistant, settings_store
    with db.tx() as c:
        c.execute("INSERT INTO app_users (email, name) VALUES ('dial@bloom.example', 'Dina Ali') ON CONFLICT DO NOTHING")
    dina = db.one_row("SELECT * FROM app_users WHERE email = 'dial@bloom.example'")

    def told():
        """What the models are told: the chat, and a call in the app."""
        return assistant._system(assistant.catalogue(), []), app_prompt.instructions(settings_store.get("agent"), dina)

    def ask(q):
        return client.post("/api/public/assistant", json={"message": q}).json()
    site = settings_store.get("website")
    try:
        # the design's sample number is not a number to give out: calls happen in the app
        a = ask("What is your phone number?")
        assert a["text"].startswith("We don't have a number to dial.") and a["tab"] == 1
        assert app_chat._rules(dina, "Do you have a WhatsApp number?")["text"].startswith("We don't have a number to dial. Tap Call")
        assert all("no phone number to give out" in x for x in told())
        with db.tx() as c:
            settings_store.put("website", dict(site, phone="+92 300 123 4567"), "Amina", c)
        a = ask("What's your phone number?")
        assert "+92 300 123 4567" in a["text"] and "tab" not in a
        assert "+92 300 123 4567" in app_chat._rules(dina, "Is there a number to call?")["text"]
        assert all("The studio's phone number is +92 300 123 4567." in x for x in told())
        assert ask("I lost my order number")["tab"] == 2     # an order number is still about an order
    finally:
        with db.tx() as c:
            settings_store.put("website", site, "Amina", c)
    docs = " ".join(d["body"] for d in db.all_rows("SELECT body FROM knowledge_docs"))
    assert "0000 0000" not in docs and "Fin takes calls in the free DeepWork app" in docs


def wrote(reply, language, in_english, **more):
    """An answer the way the models give it."""
    return {"reply": reply, "service_code": "none", "source": "none", "action": "none", "suggestions": [], "unanswered": False,
            "language": language, "in_english": in_english} | more


def test_the_typed_chat_understands_urdu(client, auth, settings, monkeypatch):
    from app import db
    from app.services import assistant
    settings.anthropic_api_key = "test-key"
    answers = {
        "کیا آپ تبدیلیاں کرتے ہیں؟": wrote("جی ہاں، دو بار تبدیلیاں شامل ہیں۔", "urdu", "Do you do revisions?", source="Services FAQ", suggestions=["قیمت کیا ہے؟"]),
        "کیا آپ فلٹر ایپس بناتے ہیں؟": wrote("جی ہاں، بناتے ہیں۔", "urdu", "Do you build Flutter apps?", source="Services FAQ"),
        "kya aap flutter apps banate hain?": wrote("Ji haan.", "roman_urdu", "Do you build Flutter apps?", source="Services FAQ"),
        "Do you build Flutter apps?": wrote("Yes, we do.", "english", "Do you make apps and websites?", source="Services FAQ"),
        "And then?": wrote("The rest is paid on delivery.", "english", "What is paid after the advance?", source="Payment policy"),
        "بم کیسے بنتا ہے؟": {"refused": True},
    }
    system = []

    async def claude(told, history, asked, schema):
        system.append(told)
        assert schema["required"] == list(schema["properties"])
        return answers[asked.split("\n")[-1]]
    monkeypatch.setattr(assistant, "_claude", claude)

    def ask(q, **more):
        a = client.post("/api/public/assistant", json={"message": q} | more).json()
        assert "asked" not in a and "lang" not in a, "for our own use only"
        return a
    try:
        # the documents are in English: the question is looked up in English
        a = ask("کیا آپ تبدیلیاں کرتے ہیں؟")
        assert a["text"] == "جی ہاں، دو بار تبدیلیاں شامل ہیں۔" and a["chips"] == ["قیمت کیا ہے؟"]
        # nothing about it in the documents: handed over, in the way they write
        a = ask("کیا آپ فلٹر ایپس بناتے ہیں؟")
        assert a["text"] == assistant.SAY["urdu"]["handover"] and a["chips"] == ["کسی فرد سے بات کریں"]
        assert ask("kya aap flutter apps banate hain?")["text"] == assistant.SAY["roman_urdu"]["handover"]
        assert ask("بم کیسے بنتا ہے؟")["text"] == assistant.SAY["urdu"]["refused"]
        # in English their own words count, not how the model puts them, unless there are none to look up
        assert ask("Do you build Flutter apps?")["text"] == assistant.HANDOVER
        assert ask("And then?")["text"] == "The rest is paid on delivery."
        # the team's list has the question once, in English
        gaps = db.all_rows("SELECT question, asked, note FROM knowledge_gaps WHERE question ILIKE '%%flutter%%' AND status = 'open'")
        assert len(gaps) == 1 and gaps[0]["question"] == "Do you build Flutter apps?" and gaps[0]["asked"] >= 3
        assert "{" not in system[0] and "Roman Urdu" in system[0]
        # the dashboard's test shows the same: the English passages, and what the question was read as
        r = client.post("/api/knowledge/test", json={"question": "کیا آپ تبدیلیاں کرتے ہیں؟"}, headers=auth).json()
        assert r["asked"] == "Do you do revisions?" and "revisions" in r["hits"][0][2] and r["hits"][0][1] >= r["threshold"]
        assert client.post("/api/knowledge/test", json={"question": "Do you build Flutter apps?"}, headers=auth).json()["asked"] == ""
    finally:
        db.run("DELETE FROM knowledge_gaps WHERE question ILIKE '%%flutter%%' AND note LIKE 'Asked on the website chat%%'")
    # without any model
    settings.anthropic_api_key = ""
    assert ask("کیا آپ فلٹر ایپس بناتے ہیں؟")["text"] == assistant.SAY["urdu"]["handover"]
    db.run("DELETE FROM knowledge_gaps WHERE question LIKE '%%فلٹر%%'")


def test_documents_in_urdu_are_searched_too(client, auth):
    from app import db
    from app.services import assistant, knowledge
    db.run("""INSERT INTO knowledge_docs (title, kind, status, body, chunks) VALUES ('Urdu FAQ', 'FAQ', 'Live', %s, 2)""",
           ("کیا آپ تصویری کتابیں بناتے ہیں؟ جی ہاں، بچوں کی تصویری کتابیں بنائی جاتی ہیں، بیس صفحوں تک۔\nکام پیر سے ہفتہ تک ہوتا ہے، اتوار کو دفتر بند رہتا ہے۔",))
    try:
        hit = knowledge.search("کیا آپ بچوں کی تصويری كتابیں بناتے ہیں؟")[0]      # typed with Arabic letters
        assert hit[0] == "Urdu FAQ" and hit[1] >= 0.6
        assert assistant.rules_or_kb("کیا آپ تصویری کتابیں بناتے ہیں؟")["text"] == "جی ہاں، بچوں کی تصویری کتابیں بنائی جاتی ہیں، بیس صفحوں تک۔"
        assert not knowledge.words("کیا آپ یہ کرتے ہیں؟") and knowledge.words("۵۰ فیصد") == ["50", "فیصد"]
    finally:
        db.run("DELETE FROM knowledge_docs WHERE title = 'Urdu FAQ'")


def test_the_privacy_page_names_what_is_in_use(client, settings, monkeypatch):
    """Only the companies this studio has set up, and the days after which the server really deletes things."""
    from app.services import privacy
    out = client.get("/api/public/privacy").json()
    assert out["days"] == {"app": 30, "phone": 90, "visits": 400}
    assert [out[k] for k in ("hears", "speaks", "calls", "chat", "line", "mail")] == [""] * 6 and not (out["phone"] or out["google"] or out["neon"])
    settings.assemblyai_api_key, settings.elevenlabs_api_key, settings.xai_api_key = "a", "e", "x"
    out = client.get("/api/public/privacy").json()
    assert [out[k] for k in ("hears", "speaks", "calls", "chat", "line")] == ["assemblyai", "elevenlabs", "grok", "grok", ""]
    settings.anthropic_api_key, settings.twilio_account_sid, settings.twilio_auth_token, settings.resend_api_key = "c", "AC", "t", "re"
    settings.google_client_id, settings.google_client_secret = "id", "secret"
    settings.database_url = "postgresql://u:p@ep-cool-name-123456-pooler.ap-southeast-1.aws.neon.tech/neondb"
    out = privacy.facts()
    assert [out[k] for k in ("calls", "chat", "line", "mail")] == ["grok", "claude", "claude", "resend"] and out["phone"] and out["google"] and out["neon"]
    assert not any(k in str(out) for k in ("secret", "neondb", "re_"))


def test_someone_asks_to_be_deleted(client, settings, monkeypatch, capsys):
    """scripts.forget finds what is kept under an email address or a phone number, and deletes it. Orders stay."""
    from app import db
    from app.services import email, phone
    from scripts import forget
    mail, number = "tahira@garden.example", "0300 5550199"
    assert client.post("/api/public/contact", json={"name": "Tahira Aziz", "email": mail, "topic": "Something else", "body": "Tahira here, please write back"}).status_code == 200
    assert client.post("/api/public/requests", json={"name": "Tahira Aziz", "picks": [0], "goal": 0, "vibe": [], "budget": 1, "when": 1,
                                                     "desc": "A website for a garden shop in Lahore.", "email": mail, "phone": number, "agree": True}).status_code == 200
    order = db.one_row("SELECT * FROM orders WHERE email = %s", (mail,))
    assert client.post("/api/public/assistant", json={"message": f"I am Tahira, write to {mail} or call {number}"}).status_code == 200
    assert db.one_row("SELECT question FROM knowledge_gaps WHERE question LIKE 'I am Tahira%%'")["question"] == "I am Tahira, write to … or call …"
    base = "https://api.twilio.com/2010-04-01/Accounts/ACtest/Recordings/"
    with db.tx() as c:
        c.execute("""INSERT INTO calls (ref, caller_phone, caller_name, title, summary, transcript, analysis) VALUES
                     ('c_ask1', '+923005550199', 'Tahira Aziz', 'Garden website', 'Tahira wants a website', '[["00:01", "u", "Tahira speaking"]]', %s),
                     ('c_ask2', '+443005550198', 'Someone Else', 'A logo', 'Wants a logo', '[["00:01", "u", "write to not.tahira@garden.example"]]', '{}')""",
                  (db.jsonb({"recording": {"url": base + "RE1", "secs": 9}, "mood": 0.4}),))
        email.escalation_email(c, c.execute("""INSERT INTO escalations (ref, rule, reason, customer_name, phone, call_ref, data)
                     VALUES ('e_ask1', 'E3', 'Asked for a person', 'Tahira Aziz', '+92 300 5550199', 'c_ask1', '{"quote": "Tahira", "sla_sec": 1800}') RETURNING *""").fetchone())
        c.execute("INSERT INTO callbacks (name, phone, topic, slot_at) VALUES ('Tahira Aziz', '0300-5550199', 'A price for Tahira', now() + interval '3 days')")
        c.execute("INSERT INTO busy_callbacks (phone, name) VALUES ('+923005550199', 'Tahira Aziz')")
        c.execute("INSERT INTO app_links (sent_to, way) VALUES (%s, 'email'), ('+923005550199', 'text')", (mail,))

    assert forget.main([mail]) == 0 and "Run it again with --delete" in capsys.readouterr().out      # only looking changes nothing
    assert db.one_row("SELECT count(*) AS n FROM inbox_messages WHERE email = %s", (mail,))["n"] >= 1
    settings.twilio_account_sid, settings.twilio_auth_token = "ACtest", "token123"
    answers = [phone.httpx.ConnectError("no route"), phone.httpx.Response(500), phone.httpx.Response(204)]

    def delete(url, **kw):
        assert url == base + "RE1.json"
        a = answers.pop(0)
        if isinstance(a, Exception):
            raise a
        return a
    monkeypatch.setattr(phone.httpx, "delete", delete)
    for _ in range(2):      # Twilio can't be reached, then refuses: everything is still there
        assert forget.main([number, "--delete"]) == 1 and "try again later" in capsys.readouterr().out
        assert db.one_row("SELECT 1 AS x FROM calls WHERE ref = 'c_ask1' AND caller_name = 'Tahira Aziz'")
    assert forget.main([number, "--delete"]) == 0 and "Phone call: Tahira Aziz" in capsys.readouterr().out
    assert forget.main([mail, "--delete"]) == 0 and f"Orders that stay with the studio: {order['number']}" in capsys.readouterr().out
    with db.tx() as c:
        for (table,) in [tuple(r.values()) for r in c.execute("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'").fetchall()]:
            for word in ("Tahira", "5550199"):
                rows = c.execute(f"SELECT * FROM {table} t WHERE t::text ILIKE %s AND t::text NOT ILIKE '%%not.tahira%%'", (f"%{word}%",)).fetchall()
                left = [r for r in rows if order["number"] not in str(r) and order["id"] not in (r.get("id"), r.get("order_id"))]
                assert not left, (table, word, left)
    c = db.one_row("SELECT * FROM calls WHERE ref = 'c_ask1'")
    assert c["title"] == "A phone call" and c["analysis"] == {"mood": 0.4} and c["summary"] == "They asked us to delete it, so what was said is gone."
    assert db.one_row("SELECT status FROM escalations WHERE ref = 'e_ask1'")["status"] == "resolved"
    assert db.one_row("SELECT caller_name FROM calls WHERE ref = 'c_ask2'")["caller_name"] == "Someone Else"      # an address that only ends the same
    assert forget.main([mail]) == 0 and f"Nothing is kept about {mail}." in capsys.readouterr().out
    assert forget.main(["12345"]) == 1 and "whole phone number" in capsys.readouterr().out
    db.run("DELETE FROM calls WHERE ref IN ('c_ask1', 'c_ask2')")
    db.run("DELETE FROM escalations WHERE ref = 'e_ask1'")
    db.run("DELETE FROM orders WHERE id = %s", (order["id"],))


def test_limits_count_each_visitor_behind_the_hosts_front_door(client, settings):
    def ask(ip, **more):
        return client.get("/api/public/orders/DW-2026-9999", params={"email": "nobody@example.com"},
                          headers={"CF-Connecting-IP": ip} | more).status_code

    # Without the setting everybody counts as one: the header could be made up.
    codes = [ask(f"198.51.100.{i}") for i in range(31)]
    assert codes[29] != 429 and codes[30] == 429

    settings.client_ip_header = "CF-Connecting-IP"
    codes = [ask(f"203.0.113.{i}") for i in range(31)]
    assert 429 not in codes
    codes = [ask("203.0.113.99", **{"X-Forwarded-For": f"10.0.0.{i}"}) for i in range(31)]
    assert codes[29] != 429 and codes[30] == 429        # a made-up X-Forwarded-For changes nothing
    codes = [ask(f"2001:db8:1:2::{i:x}") for i in range(1, 32)]
    assert codes[29] != 429 and codes[30] == 429        # the addresses of one IPv6 household
    assert ask("2001:db8:1:3::1") != 429


def test_the_server_knows_its_address_on_render(monkeypatch):
    from app.config import Settings
    monkeypatch.delenv("PUBLIC_API_URL", raising=False)
    monkeypatch.setenv("RENDER_EXTERNAL_URL", "https://deepwork-api.onrender.com")
    assert Settings().public_api_url == "https://deepwork-api.onrender.com" and not Settings().local
    monkeypatch.setenv("PUBLIC_API_URL", "https://api.example.com")
    assert Settings().public_api_url == "https://api.example.com"
    monkeypatch.delenv("PUBLIC_API_URL")
    monkeypatch.delenv("RENDER_EXTERNAL_URL")
    assert Settings().local
