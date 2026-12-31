"""Stands in for AssemblyAI, Grok and ElevenLabs on one local port, so calls in the phone app can be tried without keys: the
test decides what the caller says and what Grok answers, and Fin's voice is a soft hum of the right length.

On its own it plays the call from the design, for trying the app and the dashboard by hand:

    python -m tests.fake_voice 8090

Start the API with ASSEMBLYAI_URL=ws://127.0.0.1:8090, XAI_URL=http://127.0.0.1:8090/v1, ELEVENLABS_URL=http://127.0.0.1:8090/v1
and any words as the three keys. The caller then says the next line of the script whenever Fin has finished; POST /say
{"text": "..."} makes them say something else, POST /auto {"on": false} stops the script.
"""
import array
import asyncio
import json
import math
import sys
import threading
import time

import uvicorn
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse, StreamingResponse

RATE = 24_000

NOTES = {"title": "Online store", "summary": "Sara wants an online store for a bakery.", "agreed": "You asked about an online store. Fin quoted $2,400.",
         "topics": ["Order"], "caller_name": "Sara", "mood": [0, 1, 1], "facts": [], "chapters": [{"name": "Greeting", "at": "00:00"}], "pins": [],
         "checks": [{"text": "Checked the price list before quoting", "detail": "$2,400", "at": "00:05", "ok": True}]}


def hum(chars: int, pace: float) -> bytes:
    """Sound for that many characters, 16-bit samples: a low tone that swells with every syllable."""
    n = max(1, int(chars * pace * RATE))
    return array.array("h", (int(5200 * math.sin(i * 2 * math.pi * 165 / RATE) * (0.55 + 0.45 * math.sin(i * 2 * math.pi * 4 / RATE))) for i in range(n))).tobytes()


class Ear:
    """One connection to "AssemblyAI"."""

    def __init__(self, ws: WebSocket):
        self.ws = ws
        self.query = dict(ws.query_params)
        self.auth = ws.headers.get("authorization")
        self.rate = int(self.query["sample_rate"])
        self.bytes = 0
        self.last = b""
        self.told: list[dict] = []
        self.turn = 0
        self.part = ""
        self.closed = False

    async def turn_message(self, text: str, done: bool) -> None:
        self.part = "" if done else text
        await self.ws.send_text(json.dumps({"type": "Turn", "turn_order": self.turn, "turn_is_formatted": done, "end_of_turn": done, "transcript": text,
                                            "end_of_turn_confidence": 0.9 if done else 0.1, "words": []}))
        self.turn += done

    async def say(self, text: str, done: bool = True, word: float = 0.0) -> None:
        words = text.split()
        for n in range(1, len(words) + 1):
            await self.turn_message(" ".join(words[:n]), False)
            await asyncio.sleep(word)
        if done:
            await self.turn_message(text, True)


class Voices:
    def __init__(self, pace: float = 0.004):
        self.pace = pace                    # seconds of Fin's voice for each character
        self.replies: list = []             # what Grok writes next: see _next
        self.asked: list[dict] = []         # what it was asked
        self.spoken: list[dict] = []        # what ElevenLabs was asked to say
        self.ears: list[Ear] = []
        self.forms: dict = {"call_notes": NOTES}
        self.voice_fails = 0                # an HTTP status, to make ElevenLabs refuse
        self.deaf = False                   # AssemblyAI refuses new connections
        self.answer = lambda body: "All right."     # when there is nothing in `replies`
        self.quiet_at = 0.0                 # when what was spoken so far has been heard
        self.loop: asyncio.AbstractEventLoop | None = None
        self.app = self._app()

    # ------------------------------------------------ used by the tests, from their own thread
    def ear(self, rate: int = 16_000) -> Ear:
        """The connection for the caller (16,000), or for the person from the team (24,000)."""
        for _ in range(100):
            for e in reversed(self.ears):
                if e.rate == rate and not e.closed:
                    return e
            time.sleep(0.05)
        raise AssertionError("nobody is listening")

    def say(self, text: str, done: bool = True, rate: int = 16_000) -> None:
        asyncio.run_coroutine_threadsafe(self.ear(rate).say(text, done), self.loop).result(5)

    def hang_up(self, rate: int = 16_000) -> None:
        """AssemblyAI drops the connection."""
        asyncio.run_coroutine_threadsafe(self.ear(rate).ws.close(1011), self.loop).result(5)

    # ------------------------------------------------ the services
    def _app(self) -> FastAPI:
        app = FastAPI()

        @app.websocket("/v3/ws")
        async def hear(ws: WebSocket):
            if self.deaf:
                await ws.close()
                return
            await ws.accept()
            ear = Ear(ws)
            self.ears.append(ear)
            await ws.send_text(json.dumps({"type": "Begin", "id": f"s{len(self.ears)}", "expires_at": 0}))
            try:
                while True:
                    m = await ws.receive()
                    if m["type"] == "websocket.disconnect":
                        break
                    if m.get("bytes"):
                        assert len(m["bytes"]) >= ear.rate * 0.02, "a piece of sound shorter than 20 ms"
                        ear.bytes += len(m["bytes"])
                        ear.last = m["bytes"]
                        continue
                    d = json.loads(m["text"])
                    ear.told.append(d)
                    if d["type"] == "ForceEndpoint" and ear.part:
                        await ear.turn_message(ear.part, True)
                    if d["type"] == "Terminate":
                        await ws.send_text(json.dumps({"type": "Termination", "audio_duration_seconds": 1, "session_duration_seconds": 1}))
                        await ws.close()
                        break
            except (WebSocketDisconnect, RuntimeError):
                pass
            finally:
                ear.closed = True

        @app.post("/v1/chat/completions")
        async def write(request: Request):
            body = await request.json()
            self.asked.append(body | {"key": request.headers.get("x-grok-conv-id"), "auth": request.headers.get("authorization")})
            form = (body.get("response_format") or {}).get("json_schema", {}).get("name")
            if form:
                out = self.forms.get(form)
                out = out(body) if callable(out) else out
                if out is None:
                    return JSONResponse({"error": {"message": "no such form"}}, 500)
                return {"id": "x", "choices": [{"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": json.dumps(out)}}]}
            return self._next(body)

        @app.post("/v1/text-to-speech/{voice}/stream")
        async def speak(voice: str, request: Request):
            body = await request.json()
            return self._sound(body | {"voice": voice, "key": request.headers.get("xi-api-key"), "format": request.query_params.get("output_format")}, body["text"])

        @app.post("/v1/text-to-dialogue/stream")
        async def dialogue(request: Request):
            body = await request.json()
            return self._sound(body | {"format": request.query_params.get("output_format")}, body["inputs"][0]["text"])
        return app

    def _sound(self, asked: dict, text: str):
        self.spoken.append(asked)
        if self.voice_fails:
            return JSONResponse({"detail": {"status": "quota_exceeded"}}, self.voice_fails)
        sound = hum(len(text), self.pace)
        self.quiet_at = max(self.quiet_at, time.monotonic()) + len(sound) / 2 / RATE

        async def pieces():
            for i in range(0, len(sound), 9601):    # an odd number: samples are cut in half on the way
                yield sound[i:i + 9601]
        return StreamingResponse(pieces(), media_type="audio/pcm")

    def _next(self, body: dict):
        """One reply of Grok. An item in `replies` is the text; or (text, [(tool, {arguments}), ...]), arguments may be a
        string to write them as they are; or a dict with text, calls and wait (seconds before the last word); or an HTTP
        status to fail with; or a function that gets the request and returns one of these."""
        item = self.replies.pop(0) if self.replies else self.answer
        while callable(item):
            item = item(body)
        if isinstance(item, int):
            return JSONResponse({"error": {"message": f"made up for the test, {item}"}}, item)
        if isinstance(item, tuple):
            item = {"text": item[0], "calls": item[1]}
        if isinstance(item, str):
            item = {"text": item}

        def chunk(delta: dict, why: str | None = None) -> str:
            return "data: " + json.dumps({"object": "chat.completion.chunk", "choices": [{"index": 0, "delta": delta, "finish_reason": why}]}) + "\n\n"

        async def lines():
            text, calls = item.get("text", ""), item.get("calls") or []
            yield chunk({"role": "assistant", "content": ""})
            for i in range(0, len(text), 7):
                if item.get("wait") and i + 7 >= len(text):
                    await asyncio.sleep(item["wait"])
                yield chunk({"content": text[i:i + 7]})
            if item.get("wait") and not text:
                await asyncio.sleep(item["wait"])
            for i, (name, args) in enumerate(calls):
                written = args if isinstance(args, str) else json.dumps(args)
                yield chunk({"tool_calls": [{"index": i, "id": f"call_{len(self.asked)}_{i}", "type": "function", "function": {"name": name, "arguments": ""}}]})
                for k in range(0, len(written), 20):
                    yield chunk({"tool_calls": [{"index": i, "function": {"arguments": written[k:k + 20]}}]})
            yield chunk({}, "tool_calls" if calls else item.get("why", "stop"))
            yield "data: [DONE]\n\n"
        return StreamingResponse(lines(), media_type="text/event-stream")


class Server:
    """A web app on a free local port, in a thread of its own."""

    def __init__(self, app, port: int = 0):
        self.server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning", lifespan="off"))
        self.loop: asyncio.AbstractEventLoop | None = None
        self.thread = threading.Thread(target=lambda: asyncio.run(self._run()), daemon=True)
        self.thread.start()
        for _ in range(200):
            if self.server.started:
                break
            time.sleep(0.02)
        self.port = self.server.servers[0].sockets[0].getsockname()[1]

    async def _run(self) -> None:
        self.loop = asyncio.get_running_loop()
        await self.server.serve()

    def run(self, coro, timeout: float = 10):
        """Do something in the server's own event loop, from the outside."""
        return asyncio.run_coroutine_threadsafe(coro, self.loop).result(timeout)

    def stop(self) -> None:
        self.server.should_exit = True
        self.thread.join(5)


# ---------------------------------------------------------------- the call from the design

def _order(**known) -> tuple:
    return "note_order", {"services": [{"code": "WEB-003", "quantity": 1}], **known}


SCRIPT = [
    ("I need a website for my bakery where people can order online.",
     "An online store suits that. It is $2,400 and takes about 21 working days. Do you have a logo and product photos?",
     _order(business="Bloom Bakery", detail_label="Photos and logo")),
    ("I have a logo, but no photos yet.",
     "That is fine. We can start with good stock photos and swap yours in later. When do you need it live?",
     _order(detail_label="Photos and logo", detail="Logo ready, photos later")),
    ("Before the end of February.",
     "Done. I have noted an online store for Bloom Bakery, live by 27 February. End the call when you are ready, and you can check everything before it goes to the team.",
     _order(live_by="27 February", more=[{"label": "Payments in the shop", "value": "Card and cash on delivery"}], notes="Stock photos first, swap in the bakery's own later")),
]


def from_script(body: dict):
    """What Fin answers in the design; anything else gets a short general answer."""
    last = next((m["content"] for m in reversed(body["messages"]) if m["role"] == "user"), "")
    if body["messages"][-1]["role"] == "tool":
        return "All right."
    for said, reply, tool in SCRIPT:
        if said.rstrip(".").lower() in last.lower():
            return reply, [tool]
    if "bye" in last.lower():
        return "Thanks for calling. Goodbye.", [("end_call", {})]
    if "person" in last.lower():
        return "Let me get someone from the team for you.", [("hand_to_person", {"rule": "E3", "reason": "Asked for a person", "summary": "Wants to talk to a person.", "quote": last[-80:]})]
    return "I can help with that. What would you like to know?"


def _typed(reply: str, language: str, in_english: str, **more) -> dict:
    return {"reply": reply, "service_code": "none", "source": "none", "action": "none", "suggestions": [], "unanswered": False,
            "language": language, "in_english": in_english} | more


# questions typed in the chat, in Urdu; anything else is answered by the rules, as when Grok can't be reached
TYPED = {
    "ویب سائٹ کتنے کی بنتی ہے؟": _typed("Business Website کی قیمت $900 ہے اور عام طور پر 10 دن میں تیار ہو جاتی ہے۔ آن لائن دکان چاہیے ہو تو وہ $2,400 کی ہے۔", "urdu", "How much is a website?",
                                      service_code="WEB-002", source="Price list", suggestions=["کتنے دن لگتے ہیں؟", "ادائیگی کیسے ہوتی ہے؟"]),
    "کیا بعد میں تبدیلیاں ہو سکتی ہیں؟": _typed("جی ہاں۔ دو بار کی تبدیلیاں قیمت میں شامل ہیں، اس کے بعد ہر تبدیلی کا الگ حساب ہوتا ہے۔", "urdu", "Are revisions included?", source="Services FAQ"),
    "کیا آپ پیزا بناتے ہیں؟": _typed("معلوم نہیں۔", "urdu", "Do you make pizza?", unanswered=True),
    "logo kitne ka hai?": _typed("Logo aur Brand Kit $300 ki hai, aur 7 din mein tayyar ho jati hai.", "roman_urdu", "How much is a logo?", service_code="GFX-001", source="Price list", suggestions=["Payment kaise hoti hai?"]),
    "مجھے کسی انسان سے بات کرنی ہے": _typed("ضرور۔", "urdu", "I want to talk to a person", action="person"),
}


def from_chat(body: dict) -> dict | None:
    last = body["messages"][-1]["content"]
    return next((answer for asked, answer in TYPED.items() if last.rstrip().endswith(asked)), None)


def main() -> None:
    voices = Voices(pace=0.062)
    voices.answer = from_script
    voices.forms["answer"] = from_chat
    playing = {"on": True, "word": 0.14}

    async def play() -> None:
        """The caller says the next line of the script a moment after Fin has finished."""
        seen, at = None, 0
        while True:
            await asyncio.sleep(0.2)
            ear = next((e for e in reversed(voices.ears) if e.rate == 16_000 and not e.closed), None)
            if ear is None or not playing["on"]:
                continue
            if ear is not seen:
                seen, at, voices.quiet_at = ear, 0, time.monotonic() + 1.5
            if at < len(SCRIPT) and time.monotonic() > voices.quiet_at + 0.9 and voices.spoken:
                line, at = SCRIPT[at][0], at + 1
                voices.quiet_at = time.monotonic() + len(line.split()) * playing["word"] + 2.5
                await ear.say(line, word=playing["word"])

    @voices.app.post("/say")
    async def say(body: dict):
        ear = next((e for e in reversed(voices.ears) if e.rate == int(body.get("rate") or 16_000) and not e.closed), None)
        if ear is None:
            return JSONResponse({"error": "nobody is listening"}, 409)
        await ear.say(body["text"], word=float(body.get("word", 0.14)))
        return {"ok": True}

    @voices.app.post("/auto")
    async def auto(body: dict):
        playing.update(body)
        return playing

    @voices.app.get("/seen")
    async def seen():
        return {"spoken": [s.get("text") or s["inputs"][0]["text"] for s in voices.spoken][-20:], "ears": [{"rate": e.rate, "bytes": e.bytes, "closed": e.closed} for e in voices.ears][-6:]}

    async def run() -> None:
        voices.loop = asyncio.get_running_loop()
        task = asyncio.create_task(play())
        await uvicorn.Server(uvicorn.Config(voices.app, host="127.0.0.1", port=int(sys.argv[1]) if len(sys.argv) > 1 else 8090, log_level="warning")).serve()
        task.cancel()
    asyncio.run(run())


if __name__ == "__main__":
    main()
