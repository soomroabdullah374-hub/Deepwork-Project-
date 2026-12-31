"""Hearing and speaking, for calls inside the app: AssemblyAI turns the caller's voice into text while they talk
(Listener), ElevenLabs reads Fin's sentences out (speak).

Sound travels as mu-law samples, one byte each and one channel: 16,000 a second from the app's microphone, 24,000 a second
for everything the app plays (Fin, or a person from the team at the dashboard). That is half the data of plain 16-bit
sound, which counts on mobile data.
"""
import asyncio
import audioop
import json
import logging
from typing import AsyncIterator, Callable
from urllib.parse import urlencode

import httpx
from websockets.asyncio.client import connect
from websockets.exceptions import InvalidStatus, WebSocketException

from ..config import Settings, get_settings
from . import agent_setup, llm, spoken

log = logging.getLogger("deepwork.speech")

HEAR_RATE = 16_000          # samples a second from the app's microphone
SPEAK_RATE = 24_000         # and to it


class SpeechError(Exception):
    """AssemblyAI or ElevenLabs could not be reached, or refused."""


# ---------------------------------------------------------------- hearing

class Listener:
    """One person's voice to text. `feed` takes sound and never waits. `on_words(text, done)` is called with everything
    heard in the current turn so far, and with done=True once they have finished speaking. `on_lost()` is called when the
    connection dropped and could not be made again."""

    TRIES = 3

    def __init__(self, on_words: Callable[[str, bool], None], on_lost: Callable[[], None], *, rate: int, langs: list[str], terms: list[str]):
        self.on_words, self.on_lost = on_words, on_lost
        self.rate, self.langs, self.terms = rate, langs, terms
        self.chunk = rate // 20                               # 50 ms: they refuse pieces shorter than 20 ms
        self.kept = rate * 5                                  # sound waiting for a new connection: the last five seconds
        self.waiting = bytearray()
        self.more = asyncio.Event()
        self.flushing = False
        self.said = ""                                        # what Fin said last, which helps to understand the answer
        self.told = ""
        self.closing = False
        self.task: asyncio.Task | None = None
        self.last_turn: tuple[int, int] | None = None

    def _url(self) -> str:
        s = get_settings()
        q = {"speech_model": s.assemblyai_model, "sample_rate": self.rate, "encoding": "pcm_mulaw",
             "language_codes": json.dumps(self.langs)}
        if self.terms:
            q["keyterms_prompt"] = json.dumps(self.terms[:100])
        return s.assemblyai_url.rstrip("/") + "/v3/ws?" + urlencode(q)

    async def _open(self):
        try:
            return await connect(self._url(), additional_headers={"Authorization": get_settings().assemblyai_api_key}, open_timeout=8, close_timeout=2)
        except InvalidStatus as e:
            raise SpeechError(f"AssemblyAI answered {e.response.status_code}") from e
        except (OSError, TimeoutError, WebSocketException) as e:
            raise SpeechError(f"AssemblyAI could not be reached: {e.__class__.__name__}") from e

    async def open(self) -> None:
        """Connect. Raises SpeechError when that does not work, so a call never starts deaf."""
        ws = await self._open()
        self.task = asyncio.create_task(self._run(ws))

    def feed(self, sound: bytes) -> None:
        self.waiting += sound
        if len(self.waiting) > self.kept:
            del self.waiting[:len(self.waiting) - self.kept]
        if len(self.waiting) >= self.chunk:
            self.more.set()

    def flush(self) -> None:
        """No more sound for now (the microphone was muted): take what was said so far as finished."""
        self.flushing = True
        self.more.set()

    def context(self, said: str) -> None:
        """What Fin has just said."""
        self.said = said[-1500:]
        self.more.set()

    async def close(self) -> None:
        self.closing = True
        self.more.set()
        if self.task:
            try:
                await asyncio.wait_for(self.task, 3)
            except (TimeoutError, asyncio.CancelledError):
                self.task.cancel()

    async def _run(self, ws) -> None:
        """Keep the conversation with AssemblyAI going, connecting again when it drops."""
        turn_base = 0
        while True:
            reader = asyncio.create_task(self._read(ws, turn_base))
            writer = asyncio.create_task(self._write(ws))
            await asyncio.wait({reader, writer}, return_when=asyncio.FIRST_COMPLETED)
            for t in (reader, writer):
                t.cancel()
            await asyncio.gather(reader, writer, return_exceptions=True)
            await ws.close()
            if self.closing:
                return
            log.warning("AssemblyAI closed the connection (%s %s): connecting again", ws.close_code, ws.close_reason)
            ws, turn_base = None, turn_base + 1
            for wait in (0.2, 1, 2)[:self.TRIES]:
                await asyncio.sleep(wait)
                if self.closing:
                    return
                try:
                    ws = await self._open()
                    break
                except SpeechError as e:
                    log.warning("%s", e)
            if ws is None:
                self.on_lost()
                return
            self.told = ""

    async def _write(self, ws) -> None:
        try:
            while True:
                if self.closing:
                    await ws.send(json.dumps({"type": "Terminate"}))
                    return
                if self.said != self.told:
                    self.told = self.said
                    await ws.send(json.dumps({"type": "UpdateConfiguration", "agent_context": self.said}))
                if len(self.waiting) >= self.chunk:
                    n = min(len(self.waiting), self.chunk * 4) // self.chunk * self.chunk
                    piece = bytes(self.waiting[:n])
                    del self.waiting[:n]
                    await ws.send(piece)
                    continue
                if self.flushing:
                    self.flushing = False
                    self.waiting.clear()
                    await ws.send(json.dumps({"type": "ForceEndpoint"}))
                self.more.clear()
                await self.more.wait()
        except (OSError, WebSocketException):
            return

    async def _read(self, ws, base: int) -> None:
        try:
            async for raw in ws:
                try:
                    m = json.loads(raw)
                except ValueError:
                    continue
                kind = m.get("type")
                if kind == "Turn":
                    self._turn(m, base)
                elif kind == "Error" or m.get("error"):
                    log.error("AssemblyAI: %s %s", m.get("error_code", ""), str(m.get("error"))[:300])
                elif kind == "Warning":
                    log.warning("AssemblyAI: %s", str(m.get("warning") or m)[:300])
        except (OSError, WebSocketException):
            return

    def _turn(self, m: dict, base: int) -> None:
        turn = (base, int(m.get("turn_order") or 0))
        if turn == self.last_turn:
            return      # the same turn once more, tidied up: it has been answered already
        text, done = (m.get("transcript") or "").strip(), bool(m.get("end_of_turn"))
        if done:
            self.last_turn = turn
        if text:
            try:
                self.on_words(text, done)
            except Exception:       # a mistake of ours must not look like a lost connection
                log.exception("the words %r could not be handled", text[:80])


# ---------------------------------------------------------------- speaking

SPEED = [0.88, 1.0, 1.12]      # "How fast Fin speaks" in the app: a little slower, normal, a little faster


def _makes_dialogue(model: str) -> bool:
    """ElevenLabs' newest models have a request of their own, without speed or likeness settings."""
    return model.startswith(("eleven_v3", "eleven_v4"))


def _request(text: str, before: str, agent: dict, pace: int, s: Settings) -> tuple[str, dict]:
    lang = spoken.language(text)
    model = s.app_voice_model_urdu if lang == "ur" else s.app_voice_model
    stability, similarity = agent_setup.STYLE[agent_setup.style_name(agent)]
    voice = (s.app_voice_urdu if lang == "ur" else "") or agent_setup.voice_id(agent, s)
    if _makes_dialogue(model):
        return "/text-to-dialogue/stream", {"model_id": model, "language_code": lang, "settings": {"stability": stability},
                                            "inputs": [{"text": spoken.aloud(text), "voice_id": voice}]}
    speed = min(1.2, max(0.7, float(agent.get("speed") or 100) / 100 * SPEED[pace]))
    body = {"text": spoken.aloud(text), "model_id": model, "language_code": lang,
            "voice_settings": {"stability": stability, "similarity_boost": similarity, "speed": round(speed, 2)}}
    if before:
        body["previous_text"] = before[-300:]     # so a new sentence carries on in the same tone
    return f"/text-to-speech/{voice}/stream", body


async def speak(text: str, *, before: str = "", agent: dict, pace: int = 1) -> AsyncIterator[bytes]:
    """The sound of one sentence, piece by piece as it is made. The language follows from how it is written, and
    `before` is the sentence that came before it."""
    s = get_settings()
    path, body = _request(text, before, agent, pace, s)
    odd = b""
    try:
        async with llm.http().stream("POST", s.elevenlabs_url.rstrip("/") + path, params={"output_format": f"pcm_{SPEAK_RATE}"}, json=body,
                                     headers={"xi-api-key": s.elevenlabs_api_key}, timeout=httpx.Timeout(20, connect=6)) as r:
            if r.status_code != 200:
                await r.aread()
                raise SpeechError(f"ElevenLabs answered {r.status_code}: {r.text[:300]}")
            async for piece in r.aiter_bytes():
                piece = odd + piece
                cut = len(piece) // 2 * 2        # a sample is two bytes; a piece may end in the middle of one
                piece, odd = piece[:cut], piece[cut:]
                if piece:
                    yield audioop.lin2ulaw(piece, 2)
    except httpx.HTTPError as e:
        raise SpeechError(f"ElevenLabs could not be reached: {e.__class__.__name__}") from e
