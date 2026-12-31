"""Calls with Fin inside the phone app: the real server and real sockets, with stand-ins for AssemblyAI, Grok and
ElevenLabs (fake_voice.py). The caller's words and Grok's answers are given; everything in between is ours."""
import contextlib
import json
import re
import threading
import time
import warnings
from contextlib import contextmanager
from datetime import timedelta

import httpx
import pytest
from websockets.exceptions import ConnectionClosed
from websockets.sync.client import connect

from .fake_voice import SCRIPT, Server, Voices

SOUND = b"\x55" * 1600      # a tenth of a second from the phone's microphone


class Line:
    """One end of a call: the app, or a browser at the dashboard. Keeps everything it gets, in order."""

    def __init__(self, url: str, first: dict):
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", DeprecationWarning)     # it is closed by the fixture
            self.ws = connect(url, max_size=None, close_timeout=1)
        self.got: list = []
        self.more = threading.Condition()
        self.closed = False
        self.at: dict[str, int] = {}
        threading.Thread(target=self._read, daemon=True).start()
        self.send(**first)

    def _read(self) -> None:
        try:
            for m in self.ws:
                with self.more:
                    self.got.append(m if isinstance(m, bytes) else json.loads(m))
                    self.more.notify_all()
        except ConnectionClosed:
            pass
        with self.more:
            self.closed = True
            self.more.notify_all()

    def send(self, **m) -> None:
        self.ws.send(json.dumps(m, separators=(",", ":")))

    def wait(self, kind: str, timeout: float = 6, **like) -> dict:
        """The next message of this kind (after the last one asked for) with these values."""
        until = time.monotonic() + timeout
        with self.more:
            while True:
                for i in range(self.at.get(kind, 0), len(self.got)):
                    m = self.got[i]
                    if isinstance(m, dict) and m["type"] == kind and all(m.get(k) == v for k, v in like.items()):
                        self.at[kind] = i + 1
                        return m
                left = until - time.monotonic()
                if left <= 0 or self.closed:
                    seen = [f"{m['type']} {m.get('text') or m.get('state') or m.get('reason') or ''}" for m in self.got
                            if isinstance(m, dict) and m.get("done") is not False]
                    raise AssertionError(f"no {kind} {like or ''} ({'closed' if self.closed else 'time is up'}), but:\n" + "\n".join(seen[-14:]))
                self.more.wait(left)

    def heard(self, text: str, timeout: float = 6) -> dict:
        """Wait until Fin says a sentence that starts like this."""
        until = time.monotonic() + timeout
        while True:
            m = self.wait("say", max(0.01, until - time.monotonic()))
            if m["text"].startswith(text):
                return m

    def of(self, kind: str) -> list[dict]:
        with self.more:
            return [m for m in self.got if isinstance(m, dict) and m["type"] == kind]

    def sound(self) -> bytes:
        with self.more:
            return b"".join(m for m in self.got if isinstance(m, bytes))

    def gone(self, timeout: float = 5) -> bool:
        with self.more:
            return self.more.wait_for(lambda: self.closed, timeout)


def until(check, timeout: float = 6, what: str = ""):
    """Wait for something that happens in the background."""
    end = time.monotonic() + timeout
    while True:
        out = check()
        if out:
            return out
        assert time.monotonic() < end, what or "it did not happen"
        time.sleep(0.05)


class Studio:
    def __init__(self, server, voices, head):
        self.server, self.voices, self.head = server, voices, head
        self.base = f"127.0.0.1:{server.port}"
        self.lines: list[Line] = []
        self.users: set[int] = set()

    def http(self, method, path, body=None, head=None, ok=200):
        r = httpx.request(method, f"http://{self.base}{path}", json=body, headers=head or self.head, timeout=20)
        assert r.status_code == ok, (r.status_code, r.text[:400])
        return r.json() if r.headers["content-type"].startswith("application/json") else r.content

    def customer(self, name="Sara Ahmed", email="sara@bloom.example", **more) -> "Customer":
        from app import db
        from app.services import app_auth
        with db.tx() as c:
            user = app_auth._account(c, email, name)
            if more:
                c.execute("UPDATE app_users SET settings = settings || %s WHERE id = %s", (db.jsonb(more), user["id"]))
            user = c.execute("SELECT * FROM app_users WHERE id = %s", (user["id"],)).fetchone()
            token = app_auth._session(c, user, "test")["token"]
        self.users.add(user["id"])
        return Customer(self, user["id"], token)

    def line(self, path: str, first: dict) -> Line:
        out = Line(path if path.startswith("ws") else f"ws://{self.base}{path}", first)
        self.lines.append(out)
        return out

    def desk(self, ref: str, talk: bool = True) -> Line:
        """The dashboard's browser follows a call, or talks in it."""
        t = self.http("POST", f"/api/live/{ref}/ticket", {"talk": talk})
        return self.line(t["url"], {"ticket": t["ticket"]})

    def say(self, text: str, now: bool = False, **more) -> None:
        """The caller says something once Fin has finished, or right now."""
        if not now:
            self.quiet()
        self.voices.say(text, **more)

    def quiet(self) -> None:
        """Wait until Fin has finished: it is heard a little after it is sent."""
        until(lambda: time.monotonic() > self.voices.quiet_at + 0.35)

    def grok(self) -> list[dict]:
        """What Grok was asked during calls."""
        return [b for b in self.voices.asked if b.get("stream")]


class Customer:
    def __init__(self, studio: Studio, uid: int, token: str):
        self.studio, self.id, self.token = studio, uid, token

    def __call__(self, method, path, body=None, ok=200):
        return self.studio.http(method, "/api/app" + path, body, {"Authorization": "Bearer " + self.token}, ok)

    def call(self, **more) -> Line:
        return self.studio.line("/api/app/call", {"type": "start", "token": self.token} | more)

    def talk(self, **more) -> tuple[Line, str]:
        """A call that Fin has just answered."""
        line = self.call(**more)
        ref = line.wait("ready")["ref"]
        line.wait("said")
        return line, ref


@pytest.fixture(scope="module")
def voices():
    v = Voices()
    s = Server(v.app)
    v.loop, v.port = s.loop, s.port
    yield v
    s.stop()


@pytest.fixture(scope="module")
def server(client):
    from app.main import app
    from app.services import app_live, llm
    llm._http = None
    s = Server(app)         # `client` keeps the database open
    yield s
    s.run(app_live.shut_down(), 20)
    if llm._http:
        s.run(llm._http.aclose())
    llm._http = None
    s.stop()


@pytest.fixture
def studio(server, voices, settings, auth, monkeypatch):
    from app import db
    from app.services import app_live, app_prompt
    settings.assemblyai_api_key, settings.xai_api_key, settings.elevenlabs_api_key = "aai-key", "xai-key", "el-key"
    settings.assemblyai_url = f"ws://127.0.0.1:{voices.port}"
    settings.xai_url = settings.elevenlabs_url = f"http://127.0.0.1:{voices.port}/v1"
    settings.public_api_url = f"http://127.0.0.1:{server.port}"
    voices.pace, voices.voice_fails, voices.deaf = 0.004, 0, False
    voices.replies, voices.asked, voices.spoken, voices.ears = [], [], [], []
    monkeypatch.setattr(app_prompt, "open_now", lambda days: True)
    s = Studio(server, voices, auth)
    yield s
    for line in s.lines:
        line.ws.close()
    for uid in s.users:
        for c in app_live.of(uid):
            server.run(c.end("restart"))
    time.sleep(0.1)
    for uid in s.users:
        email = db.one_row("SELECT email FROM app_users WHERE id = %s", (uid,))["email"]
        db.run("DELETE FROM escalations WHERE call_ref IN (SELECT ref FROM calls WHERE user_id = %s)", (uid,))
        db.run("DELETE FROM inbox_messages WHERE email = %s OR data->>'app_user' = %s", (email, str(uid)))
        db.run("DELETE FROM callbacks WHERE user_id = %s", (uid,))
        db.run("DELETE FROM calls WHERE user_id = %s", (uid,))
        db.run("DELETE FROM orders WHERE email = %s", (email,))
        db.run("DELETE FROM email_log WHERE to_email = %s", (email,))
        db.run("DELETE FROM app_users WHERE id = %s", (uid,))


def row(ref: str) -> dict:
    from app import db
    return db.one_row("SELECT * FROM calls WHERE ref = %s", (ref,))


@contextmanager
def colleague(name: str, role: str):
    """Someone else from the team, signed in to the dashboard."""
    from app import db
    from app.security import make_token
    email = name.split()[0].lower() + "@test.example"
    uid = db.one_row("INSERT INTO users (email, name, role, password_hash) VALUES (%s, %s, %s, '') RETURNING id", (email, name, role))["id"]
    yield {"Authorization": "Bearer " + make_token(uid, email, role)}
    db.run("DELETE FROM users WHERE id = %s", (uid,))


# ---------------------------------------------------------------- the call in the design

def test_the_call_from_the_design(studio):
    from app import db
    sara = studio.customer()
    line = sara.call()
    ready = line.wait("ready")
    ref = ready["ref"]
    assert ready == {"type": "ready", "ref": ref, "name": "Sara", "lang": "en", "resumed": False} and re.fullmatch(r"c_\d{4,}", ref)
    first, second = line.wait("say"), line.wait("say")
    assert (first["text"], second["text"]) == ("Hi Sara, Fin here from DeepWork.", "How can I help today?")
    assert (first["n"], first["at"], second["n"], second["id"]) == (0, 0, 1, first["id"]) and second["at"] > 0 and not first["silent"]
    line.wait("said", id=first["id"])
    # a sample is one byte, 24,000 a second; the fake voice takes 4 ms for a character
    assert abs(len(line.sound()) - len(first["text"] + second["text"]) * 0.004 * 24_000) < 100

    # AssemblyAI is told which languages, which names to expect and what Fin has just said; it gets pieces of 50 ms
    ear = studio.voices.ear()
    assert ear.auth == "aai-key" and ear.query["encoding"] == "pcm_mulaw" and json.loads(ear.query["language_codes"]) == ["en", "ur"]
    assert {"DeepWork", "E-commerce Store", "Sara"} <= set(json.loads(ear.query["keyterms_prompt"]))
    until(lambda: {"type": "UpdateConfiguration", "agent_context": "Hi Sara, Fin here from DeepWork. How can I help today?"} in ear.told)
    for _ in range(3):
        line.ws.send(SOUND)
    until(lambda: ear.bytes == 4800)

    # the three questions and answers, with the card that fills in
    want = [[["Service", "E-commerce Store"], ["Price", "$2,400, 21 days"], ["Photos and logo", ""], ["Live by", ""]],
            [["Service", "E-commerce Store"], ["Price", "$2,400, 21 days"], ["Photos and logo", "Logo ready, photos later"], ["Live by", ""]],
            [["Service", "E-commerce Store"], ["Price", "$2,400, 21 days"], ["Photos and logo", "Logo ready, photos later"], ["Live by", "27 February"]]]
    studio.voices.replies = [(reply, [tool]) for _, reply, tool in SCRIPT]
    for i, (said, reply, _) in enumerate(SCRIPT):
        studio.say(said)
        assert line.wait("you", done=True)["text"] == said
        card = line.wait("order")
        assert card["fields"] == want[i] and card["n"] == i + 2 and card["full"] == (i == 2)
        utt = line.wait("said")["id"]
        assert " ".join(m["text"] for m in line.of("say") if m["id"] == utt) == reply
    assert [m["text"] for m in line.of("you") if m["id"] == 1][:3] == ["I", "I need", "I need a"]    # the words appear while they are spoken

    # what Grok was asked: the same beginning every time, so it can be cached, and one request for each answer
    asked = studio.grok()
    assert len(asked) == 3 and all(b["key"] == ref and b["auth"] == "Bearer xai-key" and b["model"] == "grok-4.3" for b in asked)
    system = asked[0]["messages"][0]
    assert system["role"] == "system" and "WEB-003: E-commerce Store" in system["content"] and "Their first name: Sara." in system["content"]
    assert asked[0]["reasoning_effort"] == "none" and {t["function"]["name"] for t in asked[0]["tools"]} >= {"note_order", "hand_to_person", "end_call"}
    user = asked[0]["messages"][1]["content"]
    assert "Studio clock: " in user and 'You said: "Hi Sara, Fin here from DeepWork. How can I help today?"' in user and user.endswith(SCRIPT[0][0])
    assert asked[2]["messages"][:len(asked[1]["messages"])] == asked[1]["messages"]
    assert asked[1]["messages"][-2]["role"] == "tool" and "Still missing: photos and logo, live by." in asked[1]["messages"][-2]["content"]
    # and how it is read out
    voice = next(s for s in studio.voices.spoken if "suits" in s["text"] or "dollars" in s["text"])
    price = next(s for s in studio.voices.spoken if "dollars" in s["text"])
    assert price["text"] == "It is two thousand four hundred dollars and takes about twenty-one working days." and price["previous_text"] == "An online store suits that."
    assert voice["model_id"] == "eleven_flash_v2_5" and voice["format"] == "pcm_24000" and voice["key"] == "el-key" and voice["language_code"] == "en"

    # the dashboard sees it live
    live = next(c for c in studio.http("GET", "/api/screens/live")["calls"] if c["id"] == ref)
    assert live["app"] and live["here"] and live["asking"] is None and live["caller"] == "Sara Ahmed"
    until(lambda: next(c for c in studio.http("GET", "/api/screens/live")["calls"] if c["id"] == ref)["total"] == "$2,400")

    studio.quiet()
    line.send(type="end")
    assert line.wait("end") == {"type": "end", "reason": "you", "ref": ref, "said": True}
    assert line.gone()
    call = sara("GET", f"/calls/{ref}")     # the order is there at once
    assert [(r["l"], r["v"]) for r in call["draft"]["rows"]] == [
        ("For", "Bloom Bakery"), ("Delivery", "About 21 working days"), ("Live by", "27 February"),
        ("Notes", "Stock photos first, swap in the bakery's own later"), ("Photos and logo", "Logo ready, photos later"),
        ("Payments in the shop", "Card and cash on delivery")]
    assert call["draft"]["cents"] == 240000 and [x["who"] for x in call["lines"]] == ["fin", "you"] * 3 + ["fin"]
    # the notes and the recording follow
    until(lambda: sara("GET", f"/calls/{ref}")["title"] == "Online store", what="no notes")
    call = sara("GET", f"/calls/{ref}")
    assert call["summary"] == "Sara wants an online store for a bakery." and call["recording"] and call["tag"] == "Order"
    notes = next(b for b in studio.voices.asked if b.get("response_format"))
    assert "This call was made inside the studio's phone app" in notes["messages"][0]["content"] and "Caller: Before the end of February." in notes["messages"][1]["content"]
    assert notes["response_format"]["json_schema"]["strict"] is True
    mp3 = studio.http("GET", f"/api/calls/{ref}/recording")
    assert mp3[:2] in (b"\xff\xf3", b"\xff\xf2", b"\xff\xfb") and len(mp3) > 2000
    page = studio.http("GET", f"/api/screens/call?ref={ref}")
    assert page["call"]["recording"] and page["call"]["app"] and page["score"] == 100
    home = sara("GET", "/home")
    assert home["recent"][0]["ref"] == ref and home["fin"]["on"] is True
    # and sending it makes the order
    number = sara("POST", f"/calls/{ref}/send")["number"]
    o = db.one_row("SELECT * FROM orders WHERE number = %s", (number,))
    assert (o["source"], o["business"], o["call_ref"], o["brief"]["live_by"]) == ("App", "Bloom Bakery", ref, "27 February")
    # what was agreed goes to them by email, unless the call was over in a few seconds like this one
    from app.services import fin_voice
    mails = "SELECT html, body FROM email_log WHERE to_email = 'sara@bloom.example' AND kind = 'Customer call summary'"
    assert not db.one_row(mails)
    db.run("UPDATE calls SET duration_sec = 60 WHERE ref = %s", (ref,))
    fin_voice.email_summary(ref)
    sent = db.one_row(mails)
    assert f"/get-app?open=call/{ref}" in sent["html"] and "Fin quoted $2,400." in sent["body"]


def test_urdu(studio):
    line, ref = studio.customer(lang="ur").talk()
    assert json.loads(studio.voices.ear().query["language_codes"]) == ["ur", "en"]
    assert line.of("say")[0]["text"].startswith("السلام علیکم")
    body = studio.voices.spoken[0]
    assert body["model_id"] == "eleven_v4_turbo" and body["language_code"] == "ur" and body["inputs"][0]["voice_id"]
    studio.voices.replies = ["ای کامرس اسٹور $2,400 کا ہے۔"]
    studio.say("مجھے اپنی بیکری کے لیے ویب سائٹ چاہیے")
    line.heard("ای کامرس")
    assert studio.voices.spoken[-1]["inputs"][0]["text"] == "ای کامرس اسٹور 2400 ڈالر کا ہے۔"
    # they switch to English: so do the sentences that are always the same
    studio.voices.replies = [""]
    studio.say("Can we speak English please")
    line.heard("Sorry, could you say that again?")


# ---------------------------------------------------------------- talking over each other

LONG = "An online store suits that. It is $2,400 and takes about 21 working days. Do you have a logo and product photos?"


def test_cutting_in(studio):
    line, ref = studio.customer().talk()
    studio.voices.pace = 0.05
    studio.voices.replies = [LONG, "A logo kit is $300."]
    studio.say("I need a website for my bakery")
    line.heard("Do you have a logo")
    time.sleep(1.6)
    before = len(line.sound())
    studio.say("Wait, how much is a logo?", now=True)
    clear = line.wait("clear")
    assert clear["heard"] and LONG.startswith(clear["heard"]) and 20 < len(clear["heard"]) < 80
    line.heard("A logo kit")
    asked = studio.grok()[-1]["messages"]
    assert asked[-1]["content"].endswith("Wait, how much is a logo?") and f'They heard this much: "{clear["heard"]}"' in asked[-1]["content"]
    until(lambda: len(line.sound()) > before)
    assert row(ref)["status"] == "live"
    until(lambda: any(t[1] == "a" and t[2] == clear["heard"] + " …" for t in row(ref)["transcript"]))


def test_going_on_before_fin_said_a_word(studio):
    """"I need a website." (a pause) "For my bakery." is one question."""
    line, _ = studio.customer().talk()
    studio.voices.replies = [{"text": "Sure.", "wait": 3}, "A bakery site, lovely."]
    studio.say("I need a website.")
    until(lambda: len(studio.grok()) == 1)
    studio.say("For my bakery.")
    line.heard("A bakery site")
    messages = studio.grok()[-1]["messages"]
    assert [m["role"] for m in messages] == ["system", "user"] and messages[-1]["content"].endswith("I need a website. For my bakery.")


def test_nods_and_echoes_are_not_answered(studio):
    line, _ = studio.customer().talk()
    studio.voices.pace = 0.03
    studio.voices.replies = [LONG, "Great, a logo helps."]
    studio.say("I need a website for my bakery")
    line.heard("Do you have a logo")
    n = len(line.of("you"))
    studio.say("mm-hmm okay", now=True)
    studio.say("an online store suits that it is two thousand four hundred dollars", now=True)   # Fin's own voice, from the loudspeaker
    time.sleep(0.4)
    assert len(line.of("you")) == n and not line.of("clear") and len(studio.grok()) == 1
    studio.say("yes")                     # now it is an answer
    line.heard("Great, a logo helps.")


def test_goodbye(studio):
    line, ref = studio.customer().talk()
    studio.voices.replies = [("Thanks for calling. Goodbye.", [("end_call", {})])]
    studio.say("No, that is all, thank you. Bye.")
    line.heard("Goodbye.")
    studio.say("Bye", now=True)
    assert line.wait("end")["reason"] == "fin"
    assert row(ref)["analysis"]["ended_by"] == "fin" and "taken_by" not in row(ref)["analysis"]
    # Fin hung up without a word: a goodbye is said anyway
    line, _ = studio.customer().talk()
    studio.voices.replies = [("", [("end_call", {})]), ""]
    studio.say("Goodbye then")
    line.heard("Thanks for calling.")
    assert line.wait("end")["reason"] == "fin"


def test_one_more_thing_after_the_goodbye(studio):
    line, ref = studio.customer().talk()
    studio.voices.pace = 0.04
    studio.voices.replies = [("Thanks for calling. Goodbye.", [("end_call", {})]), "Yes, a logo kit is $300."]
    studio.say("That is all for today")
    line.heard("Goodbye.")
    studio.say("Oh thanks, and one more thing, do you make logos as well?", now=True)
    line.heard("Yes, a logo kit")
    time.sleep(0.6)
    assert not line.of("end") and row(ref)["status"] == "live"


def test_silence(studio, monkeypatch):
    from app.services import app_live
    setup = app_live._setup

    def hurried():
        out = setup()
        out["agent"] = {**out["agent"], "rules": [{**r, "value": 0.4} if r["code"] == "E9" else r for r in out["agent"]["rules"]]}
        return out
    monkeypatch.setattr(app_live, "_setup", hurried)
    line, ref = studio.customer().talk()
    line.heard("Are you still there?")
    line.heard("I can't hear you, so I'll end the call here.")
    assert line.wait("end") == {"type": "end", "reason": "fin", "ref": ref, "said": False}
    # nobody said anything: it is not in the app's history, and the order screen has nothing to show
    sara = next(iter(studio.users))
    from app import db
    assert until(lambda: db.one_row("SELECT title FROM calls WHERE ref = %s", (ref,))["title"]) == "Hung up during the greeting" and sara
    assert Customer(studio, sara, line_token(studio, sara))("GET", "/calls")["calls"] == []


def line_token(studio, uid):
    from app import db
    from app.services import app_auth
    with db.tx() as c:
        return app_auth._session(c, c.execute("SELECT * FROM app_users WHERE id = %s", (uid,)).fetchone(), "test")["token"]


def test_muting(studio):
    line, _ = studio.customer().talk()
    ear = studio.voices.ear()
    studio.say("I would like to", done=False)
    studio.voices.replies = ["Go ahead."]
    line.send(type="mute", on=True)
    line.wait("you", done=True, text="I would like to")     # what was said before the button counts
    line.heard("Go ahead.")
    sent = ear.bytes
    line.ws.send(SOUND * 4)                                  # the app sends nothing now; if it did, it is not listened to
    until(lambda: ear.bytes > sent)
    assert ear.last == b"\xff" * len(ear.last)               # AssemblyAI gets silence, so the connection stays
    line.send(type="mute", on=False)
    time.sleep(0.4)
    line.ws.send(SOUND * 2)
    until(lambda: ear.last == b"\x55" * len(ear.last))


# ---------------------------------------------------------------- tools

def test_orders_call_backs_and_mistakes_in_tools(studio):
    from app import db
    from app.services import callbacks
    sara = studio.customer()
    number = sara("POST", "/requests/service", {"code": "GFX-001"})["number"]
    line, ref = sara.talk()
    studio.voices.replies = [("", [("check_order", {"order_number": number})]), "Your logo kit is new."]
    studio.say("Where is my order?")
    line.heard("One moment, let me look that up.")
    line.heard("Your logo kit is new.")
    tool = studio.grok()[-1]["messages"][-1]
    assert tool["role"] == "tool" and number in tool["content"]
    # wrong arguments go back to Grok, which corrects them; a code that is not in the price list too
    studio.voices.replies = [("Got it.", [("note_order", '{"services": [{"code": "GFX-001"')]), ("", [("note_order", {"services": [{"code": "XXX-9", "quantity": 1}]})]),
                             ("", [("note_order", {"services": [{"code": "VID-002", "quantity": 500}]})]), "How long is the video?"]
    studio.say("And a video edit")
    line.heard("How long is the video?")
    said = [m["content"] for m in studio.grok()[-1]["messages"] if m["role"] == "tool"][-3:]
    assert "not valid JSON" in said[0] and "XXX-9 is not a code in the price list" in said[1] and said[2].startswith("Noted: YouTube Video Edit, $2,400")   # 60 minutes at most
    # a time for a call back
    day = next(d for d in callbacks.app_days() if any(not s["taken"] for s in d["slots"]) and d["date"] > callbacks.today_local())
    slot = next(s["t"] for s in day["slots"] if not s["taken"])
    studio.voices.replies = [("", [("book_callback", {"date": day["date"].isoformat(), "time": slot, "way": "app", "topic": "Video edit"})]), "Done, that is booked."]
    studio.say("Can a person call me tomorrow?")
    line.heard("One moment, let me book that.")
    line.heard("Done, that is booked.")
    line.send(type="end")
    line.wait("end")
    call = sara("GET", f"/calls/{ref}")
    assert call["callback"]["way"] == "app" and row(ref)["outcome"] == "Call back booked" and row(ref)["analysis"]["checked_order"] == number
    m = db.one_row("SELECT data FROM inbox_messages WHERE data->>'app_user' = %s AND kind = 'Call back'", (str(sara.id),))
    assert m["data"]["way"] == "app"


def test_changing_the_order_of_an_earlier_call(studio):
    sara = studio.customer()
    line, first = sara.talk()
    studio.voices.replies = [(SCRIPT[0][1], [SCRIPT[0][2]])]
    studio.say(SCRIPT[0][0])
    line.wait("order")
    line.wait("said")
    line.send(type="end")
    line.wait("end")
    # hanging up at once leaves the order where it was
    line, second = sara.talk(about=first)
    assert line.of("say")[0]["text"].startswith("Hi Sara, Fin here again.") and line.wait("order")["n"] == 2
    line.send(type="end")
    line.wait("end")
    assert row(second)["draft"] == {} and row(first)["draft"]["items"]
    line, third = sara.talk(about=first)
    assert "<earlier_call>" not in "".join(m["text"] for m in line.of("say"))
    studio.voices.replies = [("A landing page then.", [("note_order", {"services": [{"code": "WEB-001", "quantity": 1}]})]), "What would you like on it?"]
    studio.say("Make it a landing page instead")
    assert line.wait("order", timeout=6)["n"] == 2
    line.heard("What would you like on it?")
    assert "They called about this order before" in studio.grok()[-1]["messages"][0]["content"]
    line.send(type="end")
    line.wait("end")
    assert row(third)["draft"]["items"] == [{"code": "WEB-001", "qty": 1}] and row(third)["draft"]["business"] == "Bloom Bakery"
    assert row(first)["draft"] == {} and row(first)["analysis"]["continued_in"] == third


def test_calling_from_the_page_of_an_order_or_a_service(studio):
    """"Ask Fin for an update. Fin reads this order out to you", and "Ask Fin about this service"."""
    from app import db
    from app.services import app_chat, app_orders, app_prompt
    from app.timefmt import today_local
    sara = studio.customer()
    number = sara("POST", "/requests/service", {"code": "WEB-002"})["number"]
    line, ref = sara.talk(about=number)
    first = "Hi Sara, Fin here. Your order for Business Website is with the team, who confirm it within one working day. Is there anything else you would like to know?"
    assert " ".join(m["text"] for m in line.of("say")) == first
    studio.voices.replies = ["Yes, by bank transfer."]
    studio.say("Can I pay half first?")
    line.heard("Yes, by bank transfer.")
    told = studio.grok()[-1]["messages"][0]["content"]
    assert f"They started this call from the app's page of order {number}" in told and told.count("<on_their_screen>") == 1
    line.send(type="end")
    line.wait("end")
    assert row(ref)["analysis"]["checked_order"] == number
    # further on: the team's last note without its link, and the date
    oid = db.one_row("UPDATE orders SET status = 'In review', due_date = %s WHERE number = %s RETURNING id", (today_local() + timedelta(days=9), number))["id"]
    db.run("INSERT INTO order_events (order_id, kind, text, actor) VALUES (%s, 'note', %s, 'Amina Khan')",
           (oid, "The home page is ready: https://files.example.com/home-1.pdf. Look at the photos first"))
    me = db.one_row("SELECT * FROM app_users WHERE id = %s", (sara.id,))
    v, day = app_orders.find(me, number), app_chat._day(today_local() + timedelta(days=9))
    assert app_prompt.news(v, "en") == ("Your order for Business Website is ready for review. The latest from Amina: The home page is ready. Look at the photos first. "
                                        f"It should be finished around {day}.")
    ur = app_prompt.news(v, "ur")
    assert ur.startswith("Business Website کا آرڈر جائزے کے لیے تیار ہے۔ امید ہے کہ یہ ") and "Amina" not in ur
    long = v | {"note": v["note"] | {"text": "One sentence that says enough to stop after it. " + "Then many more words " * 20}, "due": None}
    assert app_prompt.news(long, "en").endswith("The latest from Amina: One sentence that says enough to stop after it.")
    assert app_prompt.news(v | {"due": today_local() - timedelta(days=2), "note": None}, "en") == "Your order for Business Website is ready for review."     # late: no promise
    assert app_prompt.news(v | {"status": "Cancelled"}, "en") == "Your order for Business Website was cancelled."
    # someone else's order: only what its number shows everyone
    omar = studio.customer("Omar Ali", "omar@pages.example", lang="ur")
    line, _ = omar.talk(about=number)
    assert "Business Website کا آرڈر جائزے کے لیے تیار ہے۔" in " ".join(m["text"] for m in line.of("say"))
    # a service, one that does not exist, and an order that does not exist
    line, _ = sara.talk(about="VID-001")
    assert " ".join(m["text"] for m in line.of("say")) == "Hi Sara, Fin here. What would you like to know about Short-form Reel Pack?"
    for nothing in ("XYZ-001", "DW-2020-0001", "DROP"):
        line, _ = sara.talk(about=nothing)
        assert line.of("say")[0]["text"] == "Hi Sara, Fin here from DeepWork."


# ---------------------------------------------------------------- a person from the team

def test_a_person_joins_in_the_browser(studio):
    from app import db
    sara = studio.customer()
    line, ref = sara.talk()
    line.send(type="person")
    ring = line.wait("person")
    assert ring["state"] == "ringing" and ring["name"] == "Amina" and ring["secs"] == 75
    line.heard("Sure.")
    nav = studio.http("GET", "/api/screens/live")
    assert nav["nav"]["asking"][0]["ref"] == ref and nav["nav"]["asking"][0]["why"] == "Asked for a person"
    until(lambda: next(c for c in studio.http("GET", "/api/screens/live")["calls"] if c["id"] == ref)["asking"])
    ear = studio.desk(ref, talk=False)          # someone listens first: silently
    assert ear.wait("on")["caller"] == "Sara Ahmed"
    desk = studio.desk(ref)
    desk.wait("on")
    desk.wait("together")
    joined = line.wait("person")
    assert (joined["state"], joined["name"], joined["ini"]) == ("joined", "Amina Khan", "AK")
    with colleague("Bilal Rafiq", "Staff") as bilal, colleague("Hira Shah", "Viewer") as hira:
        ticket = f"/api/live/{ref}/ticket"
        assert studio.http("POST", ticket, {"talk": True}, bilal, ok=409)["detail"] == "Amina Khan is already on this call."
        assert studio.http("POST", ticket, {"talk": False}, hira)["ticket"] and studio.http("POST", ticket, {"talk": True}, hira, ok=403)
    # both ways, and to whoever listens
    n = len(line.sound())
    line.ws.send(SOUND)
    desk.ws.send(b"\x11" * 2400)
    until(lambda: line.sound()[n:] == b"\x11" * 2400)
    until(lambda: b"\0" + SOUND in desk.got and b"\0" + SOUND in ear.got and b"\1" + b"\x11" * 2400 in ear.got)
    # what they say is written down, and Fin keeps out of it
    asked = len(studio.grok())
    studio.say("Hello Sara, this is Amina.", rate=24_000)
    assert line.wait("team", done=True)["text"] == "Hello Sara, this is Amina."
    studio.say("Can you do it for two thousand?")
    line.wait("you", done=True)
    time.sleep(0.2)
    assert len(studio.grok()) == asked
    e = db.one_row("SELECT * FROM escalations WHERE call_ref = %s", (ref,))
    assert e["status"] == "taken" and e["answered"] and e["rule"] == "E3" and [t[0] for t in e["data"]["timeline"]] == ["Asked for a person", "Taken by Amina Khan"]
    def live() -> dict:
        return next(c for c in studio.http("GET", "/api/screens/live")["calls"] if c["id"] == ref)
    until(lambda: live()["script"][-2:] == [["Amina", "Hello Sara, this is Amina."], ["Caller", "Can you do it for two thousand?"]])
    assert live()["taken"] and live()["by"] == "Amina Khan"
    # Fin has the call again, and knows what was said
    desk.send(type="left")
    assert line.wait("person")["state"] == "left"
    line.heard("Amina is no longer on the call.")
    studio.voices.replies = ["Happy to help."]
    studio.say("Do you also make logos?")
    line.heard("Happy to help.")
    last = studio.grok()[-1]["messages"][-1]["content"]
    assert "Amina: Hello Sara, this is Amina. / Caller: Can you do it for two thousand?" in last
    assert any(isinstance(m, bytes) and m[:1] == b"\1" for m in ear.got[-6:])      # Fin can be followed too
    # and the person can end it for everyone
    desk = studio.desk(ref)
    desk.wait("together")
    line.wait("person", state="joined")
    desk.send(type="end")
    assert line.wait("end")["reason"] == "team" and ear.wait("end")["reason"] == "team"
    assert row(ref)["outcome"] == "Handed to a person" and [t[1] for t in row(ref)["transcript"] if t[1] == "p"]


def test_the_browser_of_the_person_drops_out_for_a_moment(studio, monkeypatch):
    from app.services import app_live
    monkeypatch.setattr(app_live, "DESK_BACK", 1.0)
    line, ref = studio.customer().talk()
    desk = studio.desk(ref)
    desk.wait("together")
    line.wait("person", state="joined")
    desk.ws.close()
    time.sleep(0.4)
    desk = studio.desk(ref)
    desk.wait("together")
    old, desk = desk, studio.desk(ref)      # they reload the page: the new connection is there before the old one is gone
    desk.wait("together")
    assert old.gone()
    time.sleep(0.3)
    assert len(line.of("person")) == 1      # the caller never noticed
    desk.ws.close()
    assert line.wait("person")["state"] == "left"
    line.heard("Amina is no longer on the call.")


def test_nobody_picks_up(studio, monkeypatch):
    from app import db
    from app.services import app_live, callbacks
    monkeypatch.setattr(app_live, "WAIT_FOR_PERSON", 1.0)
    sara = studio.customer()
    line, ref = sara.talk()
    studio.voices.replies = [("Let me get someone from the team for you.", [("hand_to_person", {"rule": "E5", "reason": "Refund request", "summary": "Wants the advance back.", "quote": "I want my money back"})])]
    studio.say("I want my money back")
    line.heard("Let me get someone")
    assert line.wait("person")["state"] == "ringing"
    studio.say("Hello, is anyone there", now=True)        # to nobody: Fin does not answer while the team is being called
    assert line.wait("person")["state"] == "nobody"
    line.heard("Sorry, nobody from the team can pick up right now.")
    e = until(lambda: db.one_row("SELECT * FROM escalations WHERE call_ref = %s AND callback_promised", (ref,)))
    assert e["rule"] == "E5" and e["data"]["app_user"] == sara.id and e["data"]["quote"] == '"I want my money back"'
    day = next(d for d in callbacks.app_days() if any(not s["taken"] for s in d["slots"]) and d["date"] > callbacks.today_local())
    slot = next(s["t"] for s in day["slots"] if not s["taken"])
    studio.voices.replies = [("", [("book_callback", {"date": day["date"].isoformat(), "time": slot, "way": "app", "topic": "Refund"})]), "Booked."]
    studio.say("Yes please, tomorrow")
    line.heard("Booked.")
    note = next(m["content"] for m in studio.grok()[-2]["messages"][::-1] if m["role"] == "user")
    assert "Nobody from the team picked up." in note and 'Meanwhile they said: "Hello, is anyone there"' in note
    e = db.one_row("SELECT * FROM escalations WHERE ref = %s", (e["ref"],))
    assert e["status"] == "resolved" and e["resolution"].startswith("Callback booked")
    assert row(ref)["escalation_ref"] is None


def test_both_ends_hear_how_a_call_ended_while_they_are_talking(studio, monkeypatch):
    """Microphones do not stop when somebody hangs up, and saving the call takes a moment."""
    from app.services import app_live
    save = app_live.AppCall._close
    monkeypatch.setattr(app_live.AppCall, "_close", lambda self, reason: (time.sleep(0.4), save(self, reason))[1])

    def talking(end: Line) -> None:
        with contextlib.suppress(ConnectionClosed):
            while True:
                end.ws.send(b"\x90" * 480)
                time.sleep(0.02)

    for hangs_up in ("phone", "browser"):
        line, ref = studio.customer().talk()
        desk = studio.desk(ref)
        desk.wait("together")
        for end in (line, desk):
            threading.Thread(target=talking, args=(end,), daemon=True).start()
        time.sleep(0.1)
        (line if hangs_up == "phone" else desk).send(type="end")
        why = "you" if hangs_up == "phone" else "team"
        assert line.wait("end")["reason"] == why
        if hangs_up == "phone":
            assert desk.wait("end")["reason"] == why
        assert line.gone() and desk.gone()


def test_open_dashboards_hear_at_once_who_is_waiting(studio):
    t = studio.http("POST", "/api/live/alerts")
    watching = studio.line(t["url"], {"ticket": t["ticket"]})
    assert watching.wait("waiting")["calls"] == []
    line, ref = studio.customer().talk()
    line.send(type="person")
    calls = watching.wait("waiting")["calls"]
    assert [(c["ref"], c["name"], c["why"], c["topic"]) for c in calls] == [(ref, "Sara Ahmed", "Asked for a person", "")] and 70 < calls[0]["secs"] <= 75
    line.send(type="stay")
    assert watching.wait("waiting")["calls"] == []
    # a ticket for a call does not open this, and the other way round
    call = studio.http("POST", f"/api/live/{ref}/ticket", {"talk": False})
    assert studio.line(t["url"], {"ticket": call["ticket"]}).wait("error")["code"] == "gone"
    assert studio.line(call["url"], {"ticket": t["ticket"]}).wait("error")["code"] == "gone"


def test_staying_with_fin_and_asking_when_the_studio_is_closed(studio, monkeypatch):
    from app import db
    from app.services import app_prompt
    line, ref = studio.customer().talk()
    line.send(type="person")
    line.wait("person", state="ringing")
    line.send(type="stay")
    assert line.wait("person")["state"] == "stayed"
    line.heard("No problem, I'm still here.")
    until(lambda: db.one_row("SELECT status FROM escalations WHERE call_ref = %s", (ref,))["status"] == "resolved")
    monkeypatch.setattr(app_prompt, "open_now", lambda days: False)
    line.send(type="person")
    away = line.wait("person")
    assert away["state"] == "away" and re.search(r"(today|tomorrow|on \w+day) at \d\d:\d\d", away["when"])
    line.heard("The team is away right now and back")
    assert db.one_row("SELECT count(*) AS n FROM escalations WHERE call_ref = %s AND status = 'open' AND callback_promised", (ref,))["n"] == 1


# ---------------------------------------------------------------- the team calls

def _inbox(sara) -> int:
    from app import db
    sara("POST", "/chat", {"message": "Talk to a person"})
    return db.one_row("SELECT id FROM inbox_messages WHERE data->>'app_user' = %s ORDER BY id DESC LIMIT 1", (str(sara.id),))["id"]


def test_the_team_calls_a_customer_in_the_app(studio):
    from app import db
    sara = studio.customer()
    mid = _inbox(sara)
    assert sara("GET", "/ringing") == {"call": None}
    out = studio.http("POST", f"/api/inbox/m{mid}/call")
    ref = out["app"]["ref"]
    assert out["app"] == {"ref": ref, "on": False, "rings": False} and not out["ringing"]
    ring = sara("GET", "/ringing")["call"]
    assert ring["ref"] == ref and ring["by"] == "Amina Khan" and ring["ini"] == "AK" and 40 < ring["secs"] <= 45
    desk = studio.desk(ref)
    assert desk.wait("on")["ringing"] > 40
    line = sara.call(answer=ref)
    assert line.wait("ready")["ref"] == ref
    desk.wait("together")
    assert line.wait("person")["name"] == "Amina Khan"
    line.ws.send(SOUND)
    until(lambda: b"\0" + SOUND in desk.got)
    studio.say("Hi Amina, thanks for calling.")
    studio.say("Hi Sara, about your logo.", rate=24_000)
    line.wait("team", done=True)
    assert not studio.grok() and not line.of("say")        # Fin is not on this call
    line.send(type="end")
    assert desk.wait("end")["reason"] == "you"
    m = db.one_row("SELECT * FROM inbox_messages WHERE id = %s", (mid,))
    assert m["status"] == "done" and m["handled_by"] == "Amina Khan" and m["data"]["how"] == "Called in the app"
    until(lambda: row(ref)["title"] == "Online store")     # it is written up like any other call
    prompt = next(b for b in studio.voices.asked if b.get("response_format"))["messages"][0]["content"]
    assert "This call was not answered by Fin" in prompt
    assert sara("GET", "/calls")["calls"][0]["tag"] == "Team"
    page = studio.http("GET", f"/api/screens/call?ref={ref}")
    assert page["call"]["headline"] == "Amina called Sara Ahmed" and page["call"]["team"] == "Amina" and not page["call"]["fin"] and page["score"]
    assert page["talk"][0] == 0 and page["talk"][3] > 0         # Fin said nothing, Amina did
    # a call of which nothing was written down
    ref = studio.http("POST", f"/api/calls/{ref}/call-back")["app"]["ref"]
    desk, line = studio.desk(ref), sara.call(answer=ref)
    desk.wait("together")
    desk.send(type="end")
    assert line.wait("end") | {"ref": ""} == {"type": "end", "reason": "team", "ref": "", "said": False}
    until(lambda: row(ref)["title"] == "Call from Amina" and row(ref)["summary"] == "Amina Khan was on this call. There are no written words of it.")
    page = studio.http("GET", f"/api/screens/call?ref={ref}")
    assert page["score"] is None and page["checks"] == [] and page["mood"]["text"] == "Calm, ended neutral"


def test_a_call_from_the_team_that_is_not_answered(studio, monkeypatch):
    from app import db
    from app.services import app_live
    sara = studio.customer()
    mid = _inbox(sara)
    ref = studio.http("POST", f"/api/inbox/m{mid}/call")["app"]["ref"]
    desk = studio.desk(ref)
    desk.wait("on")
    sara("POST", f"/ringing/{ref}/decline")
    assert desk.wait("end")["reason"] == "declined" and row(ref) is None
    m = db.one_row("SELECT * FROM inbox_messages WHERE id = %s", (mid,))
    assert m["status"] == "open" and m["facts"][-1][0] == "Amina rang" and m["facts"][-1][1].startswith("They declined the call, ")
    monkeypatch.setattr(app_live, "RING_FOR", 0.5)
    ref = studio.http("POST", f"/api/inbox/m{mid}/call")["app"]["ref"]
    until(lambda: row(ref) is None)
    assert db.one_row("SELECT facts FROM inbox_messages WHERE id = %s", (mid,))["facts"][-1][1].startswith("No answer, ")
    line = sara.call(answer=ref)
    assert line.wait("error")["text"] == "That call has ended."


def test_calling_a_customer_who_is_talking_to_fin(studio):
    from app import db
    sara = studio.customer()
    mid = _inbox(sara)
    line, ref = sara.talk()
    out = studio.http("POST", f"/api/inbox/m{mid}/call")["app"]
    assert out["ref"] == ref and out["on"] is True
    studio.desk(ref).wait("together")
    line.wait("person", state="joined")
    until(lambda: db.one_row("SELECT status FROM inbox_messages WHERE id = %s", (mid,))["status"] == "done")


# ---------------------------------------------------------------- when things go wrong

def test_a_dropped_connection(studio, monkeypatch):
    from app.services import app_live
    sara = studio.customer()
    line, ref = sara.talk()
    studio.voices.replies = [(SCRIPT[0][1], [SCRIPT[0][2]])]
    studio.say(SCRIPT[0][0])
    line.wait("order")
    line.wait("said")
    line.send(type="ping")                      # how the app finds out that a connection is dead
    line.wait("pong")
    line.ws.socket.close()                      # the train went into a tunnel
    time.sleep(0.3)
    line = sara.call(resume=ref)
    ready = line.wait("ready")
    assert ready["ref"] == ref and ready["resumed"] is True
    assert line.wait("order")["fields"][0][1] == "E-commerce Store"
    line.heard("The connection dropped for a moment.")
    studio.voices.replies = ["Yes, I'm here."]
    studio.say("Are you there?")
    line.heard("Yes, I'm here.")
    assert "Their connection dropped for a moment." in studio.grok()[-1]["messages"][-1]["content"]
    # someone else can't come back to it
    other = studio.customer("Omar", "omar@bloom.example").call(resume=ref)
    assert other.wait("error")["code"] == "gone"
    monkeypatch.setattr(app_live, "COME_BACK", 0.5)
    line.ws.socket.close()
    until(lambda: row(ref)["status"] == "ended")
    assert row(ref)["analysis"]["ended_by"] == "dropped" and row(ref)["draft"]["items"]
    assert sara.call(resume=ref).wait("error")["code"] == "gone"


def test_why_a_call_can_not_start(studio, settings, monkeypatch):
    from app import db, deps
    from app.services import app_live, fin_voice
    sara = studio.customer()
    nobody = studio.line("/api/app/call", {"type": "start", "token": "wrong"})
    assert nobody.wait("error") == {"type": "error", "code": "signin", "text": "Please sign in again."} and nobody.gone()
    studio.voices.deaf = True
    assert sara.call().wait("error")["code"] == "down"
    assert db.one_row("SELECT count(*) AS n FROM calls WHERE user_id = %s", (sara.id,))["n"] == 0
    studio.voices.deaf = False
    monkeypatch.setattr(fin_voice, "is_paused", lambda: True)
    assert sara.call().wait("error")["code"] == "paused"
    assert sara("GET", "/home")["fin"]["on"] is False
    monkeypatch.undo()
    settings.xai_api_key = ""
    assert sara.call().wait("error")["code"] == "off"
    settings.xai_api_key = "xai-key"
    db.run("""INSERT INTO calls (ref, status, user_id, channel, started_at, duration_sec, caller_phone, agent_version)
              VALUES ('c_long', 'ended', %s, 'app', now() - interval '3 hours', 7200, '', '')""", (sara.id,))
    assert sara.call().wait("error")["code"] == "limit"
    db.run("DELETE FROM calls WHERE ref = 'c_long'")
    monkeypatch.setattr(app_live.busy_line, "line_free", lambda c: False)
    assert sara.call().wait("error")["code"] == "busy"
    monkeypatch.undo()
    monkeypatch.setattr(deps.call_limit, "limit", 0)
    assert sara.call().wait("error")["code"] == "busy"


def test_one_call_at_a_time(studio):
    sara = studio.customer()
    line, first = sara.talk()
    again, second = sara.talk()
    assert line.wait("end")["reason"] == "elsewhere" and row(first)["status"] == "ended" and row(second)["status"] == "live"


def test_grok_fails(studio, monkeypatch):
    from app import db
    line, ref = studio.customer().talk()
    # after a tool: what it did stays in the conversation
    studio.voices.replies = [(SCRIPT[0][1].split("?")[0].rsplit(". ", 1)[0] + ".", [SCRIPT[0][2]]), 500]
    studio.say(SCRIPT[0][0])
    line.heard("Sorry, I'm having trouble on my side.")
    line.heard("Let me get someone from the team for you.")
    assert line.wait("person")["state"] == "ringing"
    e = db.one_row("SELECT * FROM escalations WHERE call_ref = %s", (ref,))
    assert e["rule"] == "E10" and e["data"]["order_label"] == "E-commerce Store"
    line.send(type="stay")
    line.heard("No problem, I'm still here.")
    studio.voices.replies = ["It takes about 21 working days."]
    studio.say("How long does it take?")
    line.heard("It takes about 21")
    roles = [m["role"] for m in studio.grok()[-1]["messages"]]
    assert roles == ["system", "user", "assistant", "tool", "user"]
    # at the very beginning of an answer: their words are not lost
    studio.voices.replies = [500]
    studio.say("Do you also make logos?")
    line.heard("Sorry, I'm having trouble")
    line.send(type="stay")
    line.heard("No problem")
    studio.voices.replies = [500]
    studio.say("Hello?")
    line.heard("Sorry, I'm having trouble on my side.")
    monkeypatch.undo()


def test_when_trouble_does_not_pass_fin_says_goodbye(studio):
    line, _ = studio.customer().talk()
    studio.voices.replies = [500]
    studio.say("Do you make logos?")
    line.wait("person", state="ringing")
    line.send(type="stay")
    line.heard("No problem")
    studio.voices.replies = [503]
    studio.say("I asked about logos.")
    line.heard("Someone from the team will call you back")
    assert "Do you make logos? I asked about logos." in studio.grok()[-1]["messages"][-1]["content"]
    assert line.wait("end")["reason"] == "fin"


def test_the_voice_fails(studio):
    """ElevenLabs is out of credit: Fin can still be read."""
    studio.voices.voice_fails = 401
    line, _ = studio.customer().talk()
    assert all(m["silent"] for m in line.of("say")) and not line.sound()
    studio.voices.replies = ["A logo kit is $300."]
    studio.say("How much is a logo?")
    assert line.heard("A logo kit")["silent"]
    assert len(studio.voices.spoken) == 1       # it is not asked again and again


def test_assemblyai_drops_out(studio, monkeypatch):
    from app.services import speech
    line, _ = studio.customer().talk()
    first = studio.voices.ear()
    studio.voices.hang_up()
    until(lambda: studio.voices.ears[-1] is not first)
    studio.voices.replies = ["Go on."]
    studio.say("Did you hear me?")
    line.heard("Go on.")
    monkeypatch.setattr(speech.Listener, "TRIES", 1)
    studio.voices.deaf = True
    studio.voices.hang_up()
    line.heard("Sorry, I can't hear you because of a problem on our side.")
    assert line.wait("end")["reason"] == "fin"


def test_no_recording_when_they_do_not_want_one(studio):
    from app import db
    sara = studio.customer(recordings=False)
    line, ref = sara.talk()
    line.ws.send(SOUND)
    studio.voices.replies = ["Three hundred dollars."]
    studio.say("How much is a logo?")
    line.wait("said")
    line.send(type="end")
    line.wait("end")
    until(lambda: row(ref)["title"] == "Online store")
    assert not db.one_row("SELECT 1 AS x FROM call_audio WHERE call_ref = %s", (ref,)) and not sara("GET", f"/calls/{ref}")["recording"]
    studio.http("GET", f"/api/calls/{ref}/recording", ok=404)


def test_deleting_the_account_during_a_call(studio):
    """The call ends, and nothing of it is written down afterwards."""
    from app import db
    sara = studio.customer(name="Zubeida Quraishi", email="zubeida@bloom.example")
    line, ref = sara.talk()
    line.ws.send(SOUND)
    studio.voices.replies = ["Three hundred dollars."]
    studio.say("How much is a logo?")
    line.heard("Three hundred dollars.")
    sara("DELETE", "/me")
    assert line.wait("end")["reason"] == "you"
    time.sleep(0.6)                                     # the summary and the recording would come now
    r = row(ref)
    assert r["status"] == "ended" and r["user_id"] is None and r["transcript"] == [] and r["title"] == "A call in the app"
    assert not any(w in str(r).lower() for w in ("zubeida", "logo", "hundred"))
    assert not db.one_row("SELECT 1 AS x FROM call_audio WHERE call_ref = %s", (ref,))
    assert not db.one_row("SELECT 1 AS x FROM email_log WHERE to_email = 'zubeida@bloom.example'")
    sara("GET", "/me", ok=401)
    studio.users.discard(sara.id)
    db.run("DELETE FROM calls WHERE ref = %s", (ref,))


def test_calls_a_stopped_server_left_behind(studio, server):
    from app import db
    from app.services import app_live
    sara = studio.customer()
    db.run("""INSERT INTO calls (ref, status, user_id, channel, started_at, caller_phone, agent_version, transcript, analysis)
              VALUES ('c_lost', 'live', %s, 'app', now() - interval '9 minutes', '', '', '[["00:01", "a", "Hi"]]', jsonb_build_object('beat', now() - interval '4 minutes'))""", (sara.id,))
    line, ref = sara.talk()
    app_live.close_lost()
    assert row("c_lost")["status"] == "ended" and row(ref)["status"] == "live"
    server.run(app_live.shut_down(), 20)        # a new version goes live: the phone hears that the call is over
    assert line.wait("end")["reason"] == "restart" and row(ref)["status"] == "ended"


def test_whispers(studio):
    line, ref = studio.customer().talk()
    studio.http("POST", f"/api/live/{ref}/whisper", {"text": "Offer the logo kit too"})
    studio.voices.replies = ["We also make logos."]
    studio.say("I need a website")
    line.heard("We also make logos.")
    assert "Private hint from the studio owner (the caller cannot hear this): Offer the logo kit too" in studio.grok()[-1]["messages"][-1]["content"]
    assert studio.http("POST", f"/api/live/{ref}/take", ok=409)["detail"].startswith("This call is in the app.")


# ---------------------------------------------------------------- typed chat with Grok's key alone

def test_typed_answers_from_grok(studio):
    answer = {"reply": "A logo kit is $300.", "service_code": "GFX-001", "source": "Price list", "action": "none", "suggestions": ["How do I pay?"], "unanswered": False}
    studio.voices.forms = studio.voices.forms | {"answer": answer}
    r = studio.http("POST", "/api/public/assistant", {"message": "How much is a logo?"}, {"X": "1"})
    assert r["text"] == "A logo kit is $300." and r["source"] == "model" and r["card"]["name"] == "Logo and Brand Kit" and r["chips"] == ["How do I pay?"]
    asked = studio.voices.asked[-1]
    assert asked["response_format"]["json_schema"]["strict"] and asked["messages"][0]["role"] == "system" and "stream" not in asked
    sara = studio.customer()
    out = sara("POST", "/chat", {"message": "How much is a logo kit?"})["messages"][1]
    assert out["text"] == "A logo kit is $300." and out["card"]["code"] == "GFX-001"
    assert "Their first name: Sara." in studio.voices.asked[-1]["messages"][-1]["content"]
    # Grok is down: the rule-based answers
    studio.voices.forms = {k: v for k, v in studio.voices.forms.items() if k != "answer"}
    r = studio.http("POST", "/api/public/assistant", {"message": "How much is a logo?"}, {"X": "1"})
    assert r["source"] == "rules" and "$300" in r["text"]


# ---------------------------------------------------------------- small pieces

def test_what_is_read_out():
    from app.services import spoken
    said = {"It is $2,400.": "It is two thousand four hundred dollars.", "Order DW-2026-0042 is due 27 February.": "Order D W, two zero two six, zero zero four two is due the twenty-seventh of February.",
            "Call at 16:30 or 9 am.": "Call at four thirty p m or nine a m.", "That is 50% now.": "That is fifty percent now."}
    for text, aloud in said.items():
        assert spoken.aloud(text) == aloud
    s = spoken.Sentences()
    out = s.feed("Dr. Khan says hi. It costs $2.50 today! And") + s.feed(" more") + s.finish()
    assert out == ["Dr. Khan says hi.", "It costs $2.50 today!", "And more"]


def test_when_the_team_is_back(monkeypatch):
    from datetime import datetime
    from zoneinfo import ZoneInfo

    from app.services import app_prompt
    days = [[True, "10:00", "18:00"]] * 5 + [[False, "10:00", "18:00"]] * 2
    for at, on, words in (("2026-12-28T09:00", False, "today at 10:00"), ("2026-12-28T12:00", True, "tomorrow at 10:00"), ("2027-01-01T19:00", False, "on Monday at 10:00")):
        monkeypatch.setattr(app_prompt, "now", lambda at=at: datetime.fromisoformat(at).replace(tzinfo=ZoneInfo("Asia/Karachi")))
        assert app_prompt.open_now(days) is on and app_prompt.back_at("en", days) == words
    assert app_prompt.back_at("ur", days) == "پیر کو 10 بجے"
    assert set(app_prompt.LINES["en"]) == set(app_prompt.LINES["ur"])


def test_tool_arguments_are_checked():
    from app.services import app_prompt, llm
    order = app_prompt.SCHEMAS["note_order"]
    assert llm.problem(order, {"services": [{"code": "WEB-001", "quantity": 1}]}) == ""
    assert llm.problem(order, {}) == "services is missing"
    assert llm.problem(order, {"services": [{"code": "WEB-001", "quantity": "two"}]}) == "services[0].quantity must be a whole number"
    assert llm.problem(app_prompt.SCHEMAS["book_callback"], {"date": "2026-12-01", "time": "11:00", "way": "sms", "topic": "x"}) == "way must be one of: app, phone"


def test_claude_can_take_over_from_grok():
    from app.services import llm
    use = llm.Use("call_1", "note_order", {"services": []}, "{}")
    out = llm._claude_messages([{"role": "user", "text": "Hi", "notes": ["The time"]}, {"role": "assistant", "text": "Noted.", "calls": [use], "raw": None},
                                {"role": "tools", "results": [(use, "Not done", True)]}])
    assert out[1] == {"role": "system", "content": "The time"}
    assert out[2]["content"] == [{"type": "text", "text": "Noted."}, {"type": "tool_use", "id": "call_1", "name": "note_order", "input": {"services": []}}]
    assert out[3]["content"] == [{"type": "tool_result", "tool_use_id": "call_1", "content": "Not done", "is_error": True}]


def test_tickets(client):
    from app.security import make_call_ticket, read_call_ticket, read_session
    t = make_call_ticket("c_0001", "Amina Khan", True)
    assert read_call_ticket(t)["ref"] == "c_0001" and read_session(t) is None       # it opens nothing else
    assert read_call_ticket(make_call_ticket("c_0001", "Amina Khan", True, seconds=-1)) is None
    assert read_call_ticket("nonsense") is None
