"""A call with Fin inside the phone app, over the internet: no phone number and no phone company.

The app opens a WebSocket (routers/app_call.py) and streams the microphone up. AssemblyAI turns it into text while the
caller talks, Grok (or Claude) writes Fin's reply and uses the tools in app_prompt.py, ElevenLabs speaks it sentence by
sentence, and the sound goes down the same socket. A person from the team can follow the call or join it with the
microphone of the browser the dashboard is open in, and can ring a customer in the app the same way.

What the app gets, besides sound (one JSON object a message):
  ready    {ref, name, lang, resumed}         the call is on
  say      {id, n, text, at, silent}          the sound that follows is sentence n of reply `id`, `at` ms into that reply;
                                              silent: the voice failed, so this one can only be read
  said     {id}                               the whole reply has been sent
  clear    {id, heard}                        the caller cut in: stop playing; `heard` is the part they heard
  you      {id, text, done}                   what the caller is saying, as it is understood
  team     {id, text, done}                   what the person from the team is saying
  order    {fields: [[label, value], ...], n, full}   what Fin has written down so far
  person   {state, name, ini, secs, when}     ringing, joined, nobody (nobody picked up), away (closed), stayed, left
  end      {reason, ref, said}                the call is over; its page is /call/<ref>; said: they talked at all
  error    {code, text}                       the call could not start; `text` is for the customer
What the app sends besides sound: mute {on}, person, stay, end, and ping every few seconds, which gets a pong back: phones
change between Wi-Fi and mobile data, and a connection that died that way does not say so.

Live calls are kept in this process's memory (LIVE), so the API runs as one process. That is plenty for a studio.
"""
import asyncio
import json
import logging
import re
from collections import deque
from datetime import datetime, timedelta
from difflib import SequenceMatcher

from fastapi import WebSocket, WebSocketDisconnect

from .. import db
from ..config import get_settings
from ..timefmt import MONTHS, WEEKDAYS, hhmm, local, mmss, now
from . import (app_chat, app_orders, app_prompt, app_users, assistant, busy_line, callbacks, fin_voice, knowledge, llm,
               orders, push, settings_store, speech, spoken)
from . import email as mail
from .call_audio import Recorder

log = logging.getLogger("deepwork.app_live")

WAIT_FOR_PERSON = 75.0      # "This usually takes under a minute"
RING_FOR = 45.0             # how long the app rings when the team calls
COME_BACK = 20.0            # to get a lost connection back before the call is over
DESK_BACK = 10.0            # the same for the browser of the person who took over
LAG = 0.25                  # between sending sound and hearing it
LONGEST = 45 * 60.0
MUTED_FOR = 5 * 60.0
FULL_QUIET = 45.0           # once the order is complete they may just be reading it
A_DAY = 120 * 60            # seconds of calls with Fin for one customer in a day
THINK = 20.0                # seconds for one reply to be written
ROUNDS = 5                  # tools one after the other in one reply
CHARS = 14.0                # characters spoken in a second, where the sound itself can't tell
VOICELESS = 20.0            # after ElevenLabs failed, seconds before it is tried again; until then Fin can be read

ICON_ALERT = "M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4"
ICON_CLOCK = "M12 6v6l4 2"
ICON_PHONE = "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7"
ICON_CHECK = "M20 6 9 17l-5-5"

NODS = {"hmm", "hm", "mm", "mhm", "uh", "huh", "um", "ah", "oh", "ok", "okay", "yeah", "yes", "yep", "right", "sure", "fine", "good", "great", "alright",
        "haan", "han", "ji", "acha", "accha", "theek", "ہاں", "جی", "اچھا", "ٹھیک", "ہے", "ہمم", "ہوں", "صحیح", "بالکل"}
BYE = re.compile(r"\b(bye|goodbye|thanks|thank you|see you|khuda hafiz|allah hafiz)\b|خدا حافظ|اللہ حافظ|شکریہ", re.I)
NEVER_MIND = re.compile(r"never ?mind|forget it|no need|stay with (you|fin)|cancel that|رہنے دیں|کوئی بات نہیں", re.I)

LIVE: dict[str, "AppCall"] = {}
_background: set[asyncio.Task] = set()


WHY_NOT = {     # said to the customer as it is
    "off": "Fin can't take calls in the app yet. Type to Fin instead, or book a call back.",
    "paused": "Fin is taking a short break. Type your question instead, or book a call back.",
    "busy": "All our lines are busy right now. Try again in a minute, or book a call back.",
    "limit": "You have talked to Fin for two hours today. Type to Fin instead, or book a call back.",
    "down": "The call could not be connected. Try again in a minute, or type to Fin.",
    "gone": "That call has ended.",
}


class Refused(Exception):
    """The call can't start. `code` is one of WHY_NOT."""

    def __init__(self, code: str):
        super().__init__(WHY_NOT[code])
        self.code, self.text = code, WHY_NOT[code]


def _later(coro) -> asyncio.Task:
    """Work that goes on after the call, and that nobody waits for."""
    t = asyncio.create_task(coro)
    _background.add(t)
    t.add_done_callback(_done)
    return t


def _done(t: asyncio.Task) -> None:
    _background.discard(t)
    if not t.cancelled() and t.exception():
        log.error("background job failed", exc_info=t.exception())


def _words(text: str) -> list[str]:
    return re.findall(r"[\w']+", text.lower())


def _clean(text: str, most: int) -> str:
    return " ".join(str(text or "").split())[:most].strip()


class Wire:
    """What is on its way to one phone or browser, in order. Sending never waits: a slow connection only makes the queue longer."""
    MOST = 4_000_000
    LATE = 36_000           # a second and a half of a person's voice

    def __init__(self, ws: WebSocket):
        self.ws = ws
        self.queue: deque = deque()
        self.size = 0
        self.more = asyncio.Event()
        self.closing = False
        self.task = asyncio.create_task(self._run())

    def send(self, m: dict | bytes, live: bool = False) -> None:
        """`live`: a person's voice as they speak; on a slow connection a little of it is left out rather than sent late."""
        if self.closing or (live and self.size > self.LATE):
            return
        if isinstance(m, bytes):
            self.size += len(m)
            if self.size > self.MOST:     # nobody is reading at the other end
                self.queue.clear()
                _later(self.close())
                return
        self.queue.append(m)
        self.more.set()

    def drop_sound(self) -> None:
        """Take back the sentences that have not left yet."""
        self.queue = deque(m for m in self.queue if not isinstance(m, bytes) and m.get("type") != "say")
        self.size = 0

    async def close(self) -> None:
        self.closing = True
        self.more.set()
        await asyncio.wait({self.task}, timeout=3)
        self.task.cancel()
        try:
            await self.ws.close()
        except (RuntimeError, WebSocketDisconnect, OSError):
            pass        # it is closed already

    async def _run(self) -> None:
        try:
            while True:
                while self.queue:
                    m = self.queue.popleft()
                    if isinstance(m, bytes):
                        self.size = max(0, self.size - len(m))
                        await self.ws.send_bytes(m)
                    else:
                        await self.ws.send_text(json.dumps(m, default=str, ensure_ascii=False))
                if self.closing:
                    return
                self.more.clear()
                await self.more.wait()
        except (WebSocketDisconnect, RuntimeError, OSError):
            self.closing = True     # whoever reads from this socket notices it too


class Desk:
    """A browser at the dashboard that follows a call, or talks in it. Sound goes to it with one byte in front that says
    whose it is: 0 the caller (16,000 samples a second), 1 Fin (24,000)."""

    def __init__(self, ws: WebSocket, name: str, talk: bool):
        self.wire, self.name, self.talk = Wire(ws), name, talk
        self.first = name.split(" ")[0]
        self.ini = "".join(w[0] for w in name.split()[:2]).upper()


class Utterance:
    """Something Fin says, sentence by sentence, and when each sentence is heard."""

    def __init__(self, uid: int):
        self.id = uid
        self.todo: asyncio.Queue = asyncio.Queue()
        self.asked: list[tuple[str, int]] = []      # every sentence, with the round of the reply it belongs to
        self.row: list | None = None                # its line in the transcript
        self.parts: list[list] = []                 # [text, starts, ends, round of the reply], in the event loop's time
        self.play_end = 0.0
        self.sent = 0.0                             # seconds of sound
        self.ended = self.cut = False

    def add(self, text: str, part_of: int = 0) -> None:
        self.asked.append((text, part_of))
        self.todo.put_nowait((text, part_of))

    def finish(self) -> None:
        self.todo.put_nowait(None)

    def speaking(self, t: float) -> bool:
        return bool(self.parts) and not self.cut and (not self.ended or self.play_end + LAG > t)

    def heard(self, t: float, part_of: int | None = None) -> str:
        out = []
        for text, starts, ends, k in self.parts:
            if part_of is not None and k != part_of:
                continue
            if t - LAG >= ends:
                out.append(text)
            elif t - LAG > starts:
                words = text.split()
                out.append(" ".join(words[:round(len(words) * (t - LAG - starts) / max(0.1, ends - starts))]))
                break
            else:
                break
        return " ".join(x for x in out if x)

    @property
    def text(self) -> str:
        return " ".join(p[0] for p in self.parts)


class Turn:
    """Something the caller said that Fin has to answer."""

    def __init__(self, said: str, at: float):
        self.said, self.at = said, at
        self.asked = False          # it is in the conversation the model sees
        self.finished = False       # and so is the whole answer
        self.round = 0              # how many times it has used tools so far
        self.timed = False


class AppCall:
    """One call, from the first hello until it is written up. Everything here runs in the event loop; the tools and the
    database run in worker threads, one at a time."""

    def __init__(self, user: dict, setup: dict, lang: str, by: str = "", reason: tuple[str, str] | None = None):
        self.ref = ""
        self.user, self.lang = user, lang
        self.agent, self.owner, self.days = setup["agent"], setup["owner"], setup["days"]
        self.team_call = bool(by)                   # someone from the team rings the customer; Fin is not on this call
        self.by, self.reason = by, reason           # reason: ("inbox", id) or ("escalation", ref)
        self.name = app_users.first_name(user)
        self.settings = app_users.settings_of(user)
        self.t0 = now()
        self.loop = asyncio.get_running_loop()
        self.tasks: set[asyncio.Task] = set()
        self.over = False
        self.told = asyncio.Event()     # everyone's last message, "end", is on its way
        # who is on it
        self.app: Wire | None = None
        self.dropped_at: float | None = None
        self.desk: Desk | None = None
        self.following: set[Desk] = set()
        self.ears: speech.Listener | None = None
        self.desk_ears: speech.Listener | None = None
        self.desk_due: float | None = None          # the browser of whoever took over is gone: until when it may come back
        self.desk_was: Desk | None = None
        self.recorder: Recorder | None = None
        # the conversation
        self.system = ""
        self.catalogue: dict[str, dict] = {}        # the price list as it was when the call started
        self.failures = 0
        self.providers = [p for p in dict.fromkeys([llm.for_calls(), llm.for_chat()]) if p]
        self.messages: list[dict] = []
        self.transcript: list[list] = []
        self.notes: list[str] = []                  # for the model, with the caller's next words
        self.between: list[Utterance] = []          # sentences that are always the same, said since the caller's last words
        self.carry: list[dict] = []                 # words Fin had not begun to answer when more came
        self.turn: Turn | None = None
        self.reply: asyncio.Task | None = None
        self.using: asyncio.Task | None = None      # tools at work
        self.utt: Utterance | None = None
        self.count = 0
        self.you = 1
        self.first_turn = True
        self.hints: list[str] = []                  # whispered by the owner on the dashboard
        self.echo = False                           # what is being heard is Fin's own voice
        self.voiceless = 0.0                        # until when not to ask for sound
        self.lat: list[float] = []
        self.mood = 0.0
        self.goodbye = False
        # what came out of it
        self.draft: dict = {}
        self.detail = ["Details", ""]
        self.more: dict[str, str] = {}
        self.about: str | None = None
        self.checked: str | None = None
        self.callback_when: str | None = None
        self.escalation: str | None = None
        self.joined_by: str | None = None
        self.joined_from = 0
        # waiting
        self.asking: float | None = None            # until when a person can pick up
        self.asked_at: datetime | None = None
        self.asked_for = ""
        self.want_person = False
        self.meanwhile: list[str] = []
        self.ringing: float | None = None           # until when the customer's phone rings
        self.picked_up = 0.0
        self.quiet_since = self.loop.time()
        self.strikes = 0
        self.muted: float | None = None
        self.dirty = False
        self.saving = asyncio.Lock()

    # ---------------------------------------------------------------- small things

    def _t(self) -> float:
        return self.loop.time()

    def _go(self, coro) -> asyncio.Task:
        t = asyncio.create_task(coro)
        self.tasks.add(t)
        t.add_done_callback(self._task_done)
        return t

    def _task_done(self, t: asyncio.Task) -> None:
        self.tasks.discard(t)
        if not t.cancelled() and t.exception():
            log.error("call %s: something went wrong", self.ref, exc_info=t.exception())

    def line(self, who: str, text: str, result: str | None = None) -> list:
        row = [mmss((now() - self.t0).total_seconds()).rjust(5, "0"), who, text] + ([result] if result is not None else [])
        self.transcript.append(row)
        self.dirty = True
        return row

    def tell(self, m: dict) -> None:
        if self.app:
            self.app.send(m)

    def _desks(self) -> list[Desk]:
        return [*self.following, *([self.desk] if self.desk else [])]

    def with_fin(self) -> bool:
        """Fin is the one to answer: nobody from the team is on the call, or being asked to join it."""
        return not (self.team_call or self.desk or self.desk_due is not None or self.asking is not None)

    # ---------------------------------------------------------------- hearing the caller

    def sound(self, data: bytes) -> None:
        """A piece of the caller's voice."""
        if self.muted is not None or self.over or self.ringing is not None:
            return
        if self.ears:
            self.ears.feed(data)
        if self.recorder:
            self.recorder.caller(data)
        for d in self._desks():
            d.wire.send(b"\0" + data, live=True)

    def heard(self, text: str, done: bool) -> None:
        """What the caller is saying. Called again and again while they talk, and with done=True when they stop."""
        if self.over:
            return
        t, with_fin = self._t(), self.with_fin()
        if with_fin and self._overheard(text, done, t):
            return
        self.quiet_since, self.strikes = t, 0
        leaving = with_fin and self.goodbye and (self._nod(text) or (len(text.split()) <= 6 and bool(BYE.search(text))))
        if with_fin and not leaving:
            self.goodbye = False
            self._cut_in(t)
        self.tell({"type": "you", "id": self.you, "text": text, "done": done})
        if not done:
            return
        self.you += 1
        self.line("u", text)
        if len(text.split()) > 1:
            self.lang = spoken.language(text)
        if fin_voice.NEGATIVE.search(text):
            self.mood = max(-1.0, self.mood - 0.35)
        elif fin_voice.POSITIVE.search(text):
            self.mood = min(1.0, self.mood + 0.15)
        if with_fin and not leaving:
            self._answer(text)
        elif self.asking is not None:
            self.meanwhile.append(text)
            if NEVER_MIND.search(text):
                self.stay()

    def _overheard(self, text: str, done: bool, t: float) -> bool:
        """Nothing to answer: Fin's own voice from the loudspeaker, or "mm-hm" and "okay" while Fin talks or thinks."""
        utt = self.utt
        speaking = utt is not None and utt.speaking(t)
        ending = speaking and utt.ended and utt.play_end - t < 1.5      # people answer a question a little early
        echo = (speaking or self.echo) and self._fins_own_words(text, ending)
        self.echo = echo and not done
        busy = speaking or (self.reply is not None and not self.reply.done())
        return echo or (busy and not ending and self._nod(text))

    def _nod(self, text: str) -> bool:
        """"Mm-hm", "okay", "جی": they are listening, not taking over."""
        w = _words(text)
        return 0 < len(w) <= 3 and all(x in NODS for x in w)

    def _fins_own_words(self, text: str, ending: bool) -> bool:
        """What was understood is, for the most part word after word, what Fin is saying."""
        w = _words(text)
        if not w or (ending and len(w) <= 3):
            return False
        best = 0
        for said in (self.utt.text, spoken.aloud(self.utt.text)):
            runs = SequenceMatcher(None, _words(said), w, autojunk=False).get_matching_blocks()
            best = max(best, sum(r.size for r in runs if r.size > 1 or len(w) == 1))
        return best >= 0.7 * len(w)

    def _lost(self) -> None:
        """AssemblyAI is gone and did not come back."""
        if self.over or not self.with_fin():
            return
        self._cut_in(self._t())
        self.say("deaf")
        self.goodbye = True

    # ---------------------------------------------------------------- speaking

    def _new(self) -> Utterance:
        self.count += 1
        before, self.utt = self.utt, Utterance(self.count)
        if before and not before.cut:
            self.utt.play_end = before.play_end     # it is heard after what came before it
        return self.utt

    def say(self, key: str, **values) -> None:
        """One of the sentences that are always the same."""
        utt = self._new()
        self.between.append(utt)
        self.turn = None
        cutter = spoken.Sentences()
        for s in cutter.feed(app_prompt.line(key, self.lang, **values)) + cutter.finish():
            utt.add(s)
        utt.finish()
        self.reply = self._go(self._speak(utt))

    async def _speak(self, utt: Utterance, turn: Turn | None = None) -> None:
        before = ""
        while (item := await utt.todo.get()) is not None:
            text, part_of = item
            silent = True
            try:
                if self._t() >= self.voiceless:
                    async for sound in speech.speak(text, before=before, agent=self.agent, pace=self.settings["speed"]):
                        if utt.cut:
                            return
                        if silent:
                            silent = False
                            self._sentence(utt, text, part_of, turn)
                        self._fin_sound(utt, sound)
            except speech.SpeechError as e:
                log.error("call %s: %s", self.ref, e)
                self.voiceless = self._t() + VOICELESS
            if silent and not utt.cut:      # it can still be read
                self._sentence(utt, text, part_of, turn, silent=True)
                utt.play_end = max(utt.play_end, self._t()) + len(text) / CHARS
                utt.parts[-1][2] = utt.play_end
            before = text
        utt.ended = True
        if utt.parts:
            self.tell({"type": "said", "id": utt.id})
            if self.ears:
                self.ears.context(utt.text)

    def _sentence(self, utt: Utterance, text: str, part_of: int, turn: Turn | None, silent: bool = False) -> None:
        t = self._t()
        if turn and not turn.timed:
            turn.timed = True
            self.lat.append(round(t - turn.at, 2))
        starts = max(utt.play_end, t)
        if utt.row is None:
            utt.row = self.line("a", text)
        else:
            utt.row[2] += " " + text
            self.dirty = True
        utt.parts.append([text, starts, starts, part_of])
        self.tell({"type": "say", "id": utt.id, "n": len(utt.parts) - 1, "text": text, "at": int(utt.sent * 1000), "silent": silent})

    def _fin_sound(self, utt: Utterance, sound: bytes) -> None:
        secs = len(sound) / speech.SPEAK_RATE
        utt.play_end = max(utt.play_end, self._t()) + secs
        utt.sent += secs
        utt.parts[-1][2] = utt.play_end
        if self.app:
            self.app.send(sound)
        if self.recorder:
            self.recorder.fin(sound)
        for d in self._desks():
            d.wire.send(b"\1" + sound)

    def _cut_in(self, t: float) -> None:
        """The caller talks while Fin is speaking or thinking: Fin stops at once, and remembers how far it got."""
        utt, turn = self.utt, self.turn
        busy = self.reply is not None and not self.reply.done()
        speaking = utt is not None and utt.speaking(t)
        if not (busy or speaking):
            return
        if busy:
            self.reply.cancel()
        self.goodbye = False
        heard = here = ""
        if utt and not utt.cut and (speaking or not utt.ended):
            heard, here, all_of_it = utt.heard(t), utt.heard(t, turn.round if turn else 0), utt.text
            utt.cut = True
            if utt.parts:
                if self.app:
                    self.app.drop_sound()
                self.tell({"type": "clear", "id": utt.id, "heard": heard})
                for d in self._desks():
                    d.wire.drop_sound()
                    d.wire.send({"type": "clear"})
                if self.recorder:
                    self.recorder.clear()
                if heard:
                    utt.row[2] = heard + (" …" if heard != all_of_it or not utt.ended else "")
                else:
                    self.transcript = [r for r in self.transcript if r is not utt.row]
                    utt.row = None
                self.dirty = True
        if busy and turn and not turn.finished:
            turn.finished = True
            if not turn.asked:
                self.carry.append({"text": turn.said, "notes": []})
            elif self.using is None or self.using.done():   # otherwise the reply is added when its tool is done
                if here:
                    self.messages.append({"role": "assistant", "text": here})
                elif turn.round == 0:       # they went on before Fin said a word: it is one question, not two
                    self.carry.append(self.messages.pop())
        if heard and turn:
            self.notes.append(f'The caller cut in while you were speaking. They heard this much: "{heard[-300:]}"')

    # ---------------------------------------------------------------- answering

    def _answer(self, text: str) -> None:
        before, self.turn = self.reply, Turn(text, self._t())
        self.reply = self._go(self._reply(self.turn, before))

    async def _reply(self, turn: Turn, before: asyncio.Task | None) -> None:
        for t in (before, self.using):
            if t and not t.done():          # it was cancelled, or its tools are still at work
                await asyncio.wait({t})
        if self.want_person and NEVER_MIND.search(turn.said):   # before the team was even asked
            self.want_person = False
            await asyncio.to_thread(self._settled, "No action needed", "Stayed with Fin on the call")
        self.messages.append(self._question(turn))
        turn.asked = True
        utt = self._new()
        voice = self._go(self._speak(utt, turn))
        try:
            failed = False
            try:
                await self._think(turn, utt)
            except llm.LLMError as e:
                log.error("call %s: no reply (%s)", self.ref, e)
                turn.finished = True
                said = " ".join(s for s, k in utt.asked if k == turn.round)
                if said:                    # they hear the part that was written
                    self.messages.append({"role": "assistant", "text": said})
                else:
                    failed = True
                    if turn.round == 0:     # nothing came of it: it goes with their next words
                        self.carry.append(self.messages.pop())
            utt.finish()
            await voice
            if failed:
                await self._trouble()
                return
        except asyncio.CancelledError:
            voice.cancel()
            raise
        if self.want_person:
            self.want_person = False
            self._ring_team()

    def _question(self, turn: Turn) -> dict:
        """The caller's words for the model, with what it can't know from them."""
        notes = [n for c in self.carry for n in c["notes"]]
        text = " ".join([c["text"] for c in self.carry] + [turn.said])
        self.carry = []
        if self.first_turn:
            self.first_turn = False
            t = local(now())
            notes.append(f"Studio clock: {WEEKDAYS[t.weekday()]} {t.day} {MONTHS[t.month - 1]} {t.year}, {t:%H:%M} Pakistan time.")
        notes += [f'You said: "{u.row[2]}"' for u in self.between if u.row] + self.notes
        self.between, self.notes = [], []
        if self.hints:
            notes.append("Private hint from the studio owner (the caller cannot hear this): " + " / ".join(self.hints))
            self.hints = []
        return {"role": "user", "text": text, "notes": notes}

    def whisper(self, text: str) -> None:
        """A private hint from the dashboard, for the next reply."""
        self.hints = [*self.hints, text]

    async def _think(self, turn: Turn, utt: Utterance) -> None:
        while turn.round < ROUNDS:
            cutter = spoken.Sentences()

            async def on_text(piece: str) -> None:
                for s in cutter.feed(piece):
                    utt.add(s, turn.round)

            reply = await self._write(on_text)
            for s in cutter.finish():
                utt.add(s, turn.round)
            if reply.refused:
                if turn.round == 0:         # what it would not answer leaves the conversation
                    self.notes = self.messages.pop()["notes"] + self.notes
                if not utt.asked:
                    utt.add(app_prompt.line("cannot", self.lang), turn.round)
                break
            if not reply.calls:
                if reply.text.strip():
                    self.messages.append({"role": "assistant", "text": reply.text, "raw": reply.raw})
                break
            if reply.cut:
                raise llm.LLMError("the reply was cut off")
            if not utt.asked and reply.calls[0].name in ("check_order", "book_callback"):
                utt.add(app_prompt.line(reply.calls[0].name, self.lang), turn.round)      # so they know Fin is at it
            self.using = self._go(self._use(reply, turn))
            quiet = await asyncio.shield(self.using)
            if quiet and self._enough(reply.text):
                break
            if self.want_person:
                utt.add(app_prompt.line("pass", self.lang, owner=self.owner), turn.round)
                break
        if not utt.asked:
            utt.add(app_prompt.line("bye" if self.goodbye else "sorry", self.lang), turn.round)
        turn.finished = True
        self.failures = 0

    def _enough(self, text: str) -> bool:
        """After tools that need no answer: Fin has said its sentence, so it is the caller's turn. "Got it" alone is not
        enough: then Fin goes on and asks the next thing."""
        words = len(text.split())
        return words > 0 and (self.goodbye or self.want_person or text.rstrip().endswith(("?", "؟")) or (words > 11 and self._card()["full"]))

    async def _write(self, on_text) -> llm.Reply:
        """The next reply, from Grok or Claude; when one of them fails, from the other (if its key is set)."""
        begun = False

        async def words(piece: str) -> None:
            nonlocal begun
            begun = True
            await on_text(piece)

        for left in range(len(self.providers) - 1, -1, -1):
            try:
                async with asyncio.timeout(THINK):
                    return await llm.stream(self.providers[0], self.system, self.messages, app_prompt.TOOLS, words, key=self.ref)
            except (llm.LLMError, TimeoutError) as e:
                if begun or not left:
                    raise llm.LLMError(str(e) or "it took too long") from e
                log.warning("call %s: %s; trying the other AI", self.ref, str(e) or "no reply in time")
                self.providers.append(self.providers.pop(0))
        raise llm.LLMError("there is no AI key")

    async def _trouble(self) -> None:
        """No reply can be written (rule E10): a person has to take over."""
        said = next((r[2] for r in reversed(self.transcript) if r[1] == "u"), "")
        self.asked_for = "Technical problem"
        waiting = await asyncio.to_thread(self._escalate, "E10", "Technical problem", "Fin could not reply because of a technical problem.", said)
        self.failures += 1
        waiting = waiting and self.failures == 1    # nobody picked up the first time: a call back it is
        self.say("trouble" if waiting else "trouble_away")
        if waiting:
            self._ring_team()
        else:
            self.goodbye = True

    # ---------------------------------------------------------------- the tools

    async def _use(self, reply: llm.Reply, turn: Turn) -> bool:
        """Run the tools of one reply, and add the reply and their results to the conversation together, so a caller who
        cuts in never leaves half of it there. True when their results need no words."""
        results, quiet = [], True
        for u in reply.calls:
            schema = app_prompt.SCHEMAS.get(u.name)
            wrong = "There is no such tool." if schema is None else "That was not valid JSON." if u.args is None else llm.problem(schema, u.args)
            if wrong:
                results.append((u, f"Not done: {wrong}. Correct it and call the tool again.", True))
                quiet = False
                continue
            card = self._card()
            out, enough = await asyncio.to_thread(self._tool, u.name, {k: v for k, v in u.args.items() if k in schema["properties"]})
            shown = ", ".join(json.dumps(v, ensure_ascii=False) for v in u.args.values()) if u.name != "note_order" else ""
            self.line("t", f"{u.name}({shown})", out)
            results.append((u, out, False))
            quiet = quiet and enough
            if self._card() != card:
                self.tell(self._card())
        self.messages += [{"role": "assistant", "text": reply.text, "calls": reply.calls, "raw": reply.raw}, {"role": "tools", "results": results}]
        turn.round += 1
        return quiet

    def _tool(self, name: str, args: dict) -> tuple[str, bool]:
        try:
            return getattr(self, "_do_" + name)(**args)
        except Exception:
            log.exception("call %s: tool %s failed", self.ref, name)
            return "That did not work because of a problem on our side. Offer a call back from the team.", False

    def _do_note_order(self, services: list, business: str = "", detail_label: str = "", detail: str = "", live_by: str = "",
                       more: list | None = None, notes: str = "") -> tuple[str, bool]:
        cat = self.catalogue
        items, wrong, limited = [], [], []
        for x in services[:12]:
            s = cat.get(x["code"].strip().upper())
            if not s:
                wrong.append(f"{x['code']} is not a code in the price list")
            elif s["availability"] == "paused":
                wrong.append(f"{s['name']} is not taking new orders right now")
            elif s["code"] not in [i["code"] for i in items]:
                most = app_orders.UNITS.get(s["code"], (1,))[0]
                items.append({"code": s["code"], "qty": max(1, min(most, x["quantity"]))})
                if s["availability"] == "limited":
                    limited.append(s["name"])
        if wrong or not items:
            return f"Not noted: {'; '.join(wrong) or 'give at least one service from the price list'}.", False
        d = self.draft
        d["items"] = items
        for k, v, most in (("business", business or d.get("business") or self.user.get("business"), 120), ("live_by", live_by, 60), ("notes", notes, 300)):
            if _clean(v, most):
                d[k] = _clean(v, most)
        if _clean(detail, 120):
            self.detail = [_clean(detail_label, 40) or self.detail[0], _clean(detail, 120)]
        elif _clean(detail_label, 40) and not self.detail[1]:
            self.detail[0] = _clean(detail_label, 40)
        for m in (more or [])[:6]:
            if _clean(m["label"], 40) and _clean(m["value"], 200):
                self.more[_clean(m["label"], 40)] = _clean(m["value"], 200)
        d["details"] = [list(x) for x in ([self.detail] if self.detail[1] else []) + [[k, v] for k, v in self.more.items() if k != self.detail[0]]][:7]
        card = self._card()
        missing = [k.lower() for k, v in card["fields"] if not v] + ([] if d.get("business") else ["who it is for"])
        return (f"Noted: {self._title()}, {card['fields'][1][1]}."
                + (f" Still missing: {', '.join(missing)}." if missing else " The card is complete.")
                + (f" A person confirms the start date for {', '.join(limited)}." if limited else "")), True

    def _items(self) -> list[tuple[dict, int]]:
        return [(self.catalogue[i["code"]], int(i.get("qty") or 1)) for i in self.draft.get("items") or [] if i["code"] in self.catalogue]

    def _title(self) -> str:
        return app_orders.title([{"name": s["name"]} for s, _ in self._items()])

    def _card(self) -> dict:
        """"Order so far": the service, its price and days, the detail that matters most, and the date."""
        rows = self._items()
        if not rows:
            return {"type": "order", "fields": [["Service", ""], ["Price", ""], ["Details", ""], ["Live by", ""]], "n": 0, "full": False}
        cents = [app_orders._line(s, q)[1] for s, q in rows]
        days = max((app_orders._days(s, q) or 0 for s, q in rows), default=0)
        price = orders.money(sum(c or 0 for c in cents)) if any(cents) else "A written quote"
        price += " plus a quote" if any(cents) and None in cents else ""
        fields = [["Service", self._title()], ["Price", price + (f", {days} days" if days else "")], list(self.detail), ["Live by", self.draft.get("live_by", "")]]
        n = sum(1 for _, v in fields if v)
        return {"type": "order", "fields": fields, "n": n, "full": n == 4}

    def _do_check_order(self, order_number: str) -> tuple[str, bool]:
        v = app_orders.find(self.user, order_number)
        if not v:
            return "No order with that number. It looks like DW, then the year, then four digits. Ask them to check their confirmation message.", False
        self.checked = v["number"]
        return app_chat.order_line(v), False

    def _do_book_callback(self, date: str, time: str, way: str, topic: str, phone: str = "") -> tuple[str, bool]:
        try:
            day = datetime.strptime(date.strip(), "%Y-%m-%d").date()
        except ValueError:
            return "The date must look like 2026-12-01.", False
        if way == "phone":
            phone = phone or self.user.get("phone") or ""
        try:
            out = callbacks.book(name=self.user["name"], phone=phone, day=day, hhmm=time.strip().rjust(5, "0"), topic=_clean(topic, 80), source="app-call",
                                 user_id=self.user["id"], way=way, email=self.user["email"], call_ref=self.ref)
        except callbacks.SlotTaken:
            free = [s["t"] for d in callbacks.app_days(8) if d["date"] == day for s in d["slots"] if not s["taken"]]
            return "That time is taken. " + (f"Free that day: {', '.join(free)}." if free else "Offer another day."), False
        except callbacks.BadSlot as e:
            return str(e), False
        self.callback_when = out["when"]
        if self.escalation:
            self._settled("Callback booked", f"For {out['when']}")
        mail.send_soon()
        return f"Booked for {out['when']}. " + ("It rings in the DeepWork app." if way == "app" else f"The team will call {phone}."), False

    def _do_note_unanswered(self, question: str) -> tuple[str, bool]:
        knowledge.record_gap(question, note="Asked on a call in the app")
        return "Noted for the team.", True

    def _do_end_call(self) -> tuple[str, bool]:
        self.goodbye = True
        return "The call ends after your goodbye.", True

    def _do_hand_to_person(self, rule: str, reason: str, summary: str, quote: str = "") -> tuple[str, bool]:
        self.asked_for = reason
        if self._escalate(rule, reason, summary, quote):
            self.want_person = True
            return "Their phone shows that the team is being asked. Say nothing more: the studio's system tells you how it went.", True
        return (f"The team is away and back {app_prompt.back_at('en', self.days)}. A person will call them then, here in the app. Tell them that, and offer to "
                "pick an exact time with book_callback."), False

    # ---------------------------------------------------------------- a person from the team

    def _escalate(self, rule: str, reason: str, summary: str, quote: str = "") -> bool:
        """Put the call in front of the team. True when someone may pick up now, during opening hours."""
        waiting = app_prompt.open_now(self.days)
        t = hhmm(now())
        with db.tx() as c:
            if self.escalation:
                e = c.execute("SELECT * FROM escalations WHERE ref = %s FOR UPDATE", (self.escalation,)).fetchone()
                row = ["Asked for a person again", "On the same call", t, ICON_ALERT]
                c.execute("""UPDATE escalations SET status = CASE WHEN status = 'resolved' THEN 'open' ELSE status END, resolved_at = NULL, resolved_by = NULL,
                                    resolution = NULL, callback_promised = %s, data = jsonb_set(data, '{timeline}', coalesce(data->'timeline', '[]'::jsonb) || %s)
                             WHERE id = %s""", (not waiting, db.jsonb([row]), e["id"]))
                return waiting
            n = c.execute("SELECT nextval('escalation_ref_seq') AS n").fetchone()["n"]
            ref = f"e_{n:04d}"
            quote = quote.strip().strip('"').strip()
            timeline = [[reason, f"Rule {rule}", t, ICON_ALERT]] + ([] if waiting else [["Callback promised", "The studio was closed", t, ICON_CLOCK]])
            data = {"short": summary.split(". ")[0][:90], "summary": summary, "order_label": self._title() if self.draft.get("items") else "No order",
                    "quote": f'"{quote}"' if quote else "", "sla_sec": fin_voice.SLA.get(rule, 1800), "timeline": timeline, "suggestion": "",
                    "app_user": self.user["id"]}
            e = c.execute("""INSERT INTO escalations (ref, rule, reason, customer_name, phone, status, call_ref, data, callback_promised)
                             VALUES (%s, %s, %s, %s, %s, 'open', %s, %s, %s) RETURNING *""",
                          (ref, rule, reason.strip()[:60] or "Needs a person", self.user["name"] or self.user["email"],
                           self.user["phone"] or callbacks.IN_APP, self.ref, db.jsonb(data), not waiting)).fetchone()
            c.execute("UPDATE calls SET escalation_ref = %s WHERE ref = %s", (ref, self.ref))
            mail.escalation_email(c, e)
        self.escalation = ref
        mail.send_soon()
        return waiting

    def _note_on_escalation(self, row: list, sets: str = "", values: tuple = ()) -> None:
        if self.escalation:
            db.run(f"""UPDATE escalations SET data = jsonb_set(data, '{{timeline}}', coalesce(data->'timeline', '[]'::jsonb) || %s){sets}
                       WHERE ref = %s AND status <> 'resolved'""", (db.jsonb([row]), *values, self.escalation))

    def _settled(self, how: str, note: str) -> None:
        """The caller no longer needs the person they asked for, so this hand-over is not how the call ended either."""
        self._note_on_escalation([f"Resolved: {how.lower()}", note, hhmm(now()), ICON_CHECK],
                                 ", status = 'resolved', resolved_at = now(), resolved_by = 'Fin', resolution = %s", (f"{how}: {note}",))
        db.run("UPDATE calls SET escalation_ref = NULL WHERE ref = %s", (self.ref,))
        self.escalation = None

    async def ask_person(self) -> None:
        """The Person button."""
        if self.over or not self.with_fin():
            return
        self._cut_in(self._t())
        said = next((r[2] for r in reversed(self.transcript) if r[1] == "u"), "")
        noted = f" So far Fin noted {self._title()}." if self.draft.get("items") else ""
        self.asked_for = "Asked for a person"
        waiting = await asyncio.to_thread(self._escalate, "E3", "Asked for a person", "Tapped Person during a call in the app." + noted, said)
        self.notes.append("They tapped the button to talk to a person.")
        if waiting:
            self.say("pass", owner=self.owner)
            self._ring_team()
        else:
            self.tell({"type": "person", "state": "away", "name": self.owner, "when": app_prompt.back_at("en", self.days)})
            self.say("away", when=app_prompt.back_at(self.lang, self.days))

    def _ring_team(self) -> None:
        self.asking, self.asked_at = self._t() + WAIT_FOR_PERSON, now()
        self.meanwhile = []
        _announce()
        self.tell({"type": "person", "state": "ringing", "name": self.owner, "secs": int(WAIT_FOR_PERSON)})
        self._go(self._save())

    def _back_to_fin(self, state: str, note: str, key: str, **values) -> None:
        """Fin has the call again."""
        self.asking = None
        _announce()
        self.dirty = True
        self.tell({"type": "person", "state": state, "name": values.get("owner", self.owner)})
        self.notes.append(note + (f' Meanwhile they said: "{" ".join(self.meanwhile)}"' if self.meanwhile else ""))
        self.meanwhile = []
        self._cut_in(self._t())
        self.say(key, **values)
        self.quiet_since = self._t()

    def stay(self) -> None:
        """"Stay with Fin": they don't want to wait for a person after all."""
        if self.asking is None or self.over:
            return
        self._back_to_fin("stayed", "They changed their mind about talking to a person.", "stayed")
        self._go(asyncio.to_thread(self._settled, "No action needed", "Stayed with Fin on the call"))

    def _nobody(self) -> None:
        self._back_to_fin("nobody", "Nobody from the team picked up.", "nobody")
        self._go(asyncio.to_thread(self._note_on_escalation, ["Nobody picked up", "Fin offered a call back", hhmm(now()), ICON_CLOCK],
                                   ", callback_promised = true"))

    async def join(self, desk: Desk) -> None:
        """Someone from the team takes over, or is there for a call they started."""
        again = self.desk_due is not None and self.desk_was is not None and self.desk_was.name == desk.name
        self._cut_in(self._t())
        self.desk, self.desk_due, self.asking, self.goodbye, self.want_person = desk, None, None, False, False
        _announce()
        if self.ringing is None:
            await self._together(again)

    async def _together(self, again: bool = False) -> None:
        """The person and the customer can hear each other. `again`: their browser was gone for a moment."""
        desk = self.desk
        if not desk:
            return
        desk.wire.send({"type": "together"})
        self._go(self._hear_desk(desk))
        if again:
            return
        self.joined_by, self.joined_from = desk.name, len(self.transcript)
        self.line("t", "take_over()", f"{desk.name} joined the call")
        self.tell({"type": "person", "state": "joined", "name": desk.name, "ini": desk.ini})
        await asyncio.to_thread(self._note_on_escalation, [f"Taken by {desk.name}", "Joined the call in the app", hhmm(now()), ICON_PHONE],
                                ", status = 'taken', answered = true")
        if self.reason and not self.team_call:      # they were about to call this customer, who was talking to Fin already
            await asyncio.to_thread(self._tell_team, "answered")
        await self._save()

    async def _hear_desk(self, desk: Desk) -> None:
        """Write down what the person from the team says too."""
        if not get_settings().assemblyai_api_key:
            return
        ears = speech.Listener(self.team_heard, lambda: None, rate=speech.SPEAK_RATE, langs=self._langs(), terms=self._terms())
        self.desk_ears = ears               # from now on; it keeps their first words until it is connected
        try:
            await ears.open()
        except speech.SpeechError as e:
            log.error("call %s: %s", self.ref, e)
            self.desk_ears = None if self.desk_ears is ears else self.desk_ears
            return
        if self.over or self.desk is not desk:
            _later(ears.close())

    def team_sound(self, desk: Desk, data: bytes) -> None:
        """A piece of the voice of the person from the team."""
        if self.over or desk is not self.desk or self.ringing is not None:
            return
        if self.app:
            self.app.send(data, live=True)
        if self.desk_ears:
            self.desk_ears.feed(data)
        if self.recorder:
            self.recorder.person(data)
        for d in self.following:
            d.wire.send(b"\1" + data, live=True)

    def team_heard(self, text: str, done: bool) -> None:
        if self.over:
            return
        self.tell({"type": "team", "id": self.count + 1, "text": text, "done": done})
        if done:
            self.count += 1
            self.line("p", text)
            self.quiet_since = self._t()

    async def leave(self, desk: Desk, how: str) -> None:
        """A browser is off the call. how: "left" (Fin takes the call back), "end" (hang up for everyone) or "dropped"
        (the connection is gone: they get a few seconds to come back)."""
        self.following.discard(desk)
        if self.over or desk is not self.desk:
            return
        self.desk = None
        if self.desk_ears:
            _later(self.desk_ears.close())
            self.desk_ears = None
        if how == "dropped" and self.ringing is None:
            self.desk_was, self.desk_due = desk, self._t() + DESK_BACK
        else:
            await self._person_gone(desk, hang_up=how == "end")

    async def _person_gone(self, desk: Desk, hang_up: bool = False) -> None:
        self.desk_due = None
        if hang_up or self.team_call or self.app is None:
            await self.end("team")
            return
        said = [f"{desk.first if r[1] == 'p' else 'Caller'}: {r[2]}" for r in self.transcript[self.joined_from:] if r[1] in ("u", "p")]
        self._back_to_fin("left", f"{desk.name} from the team was on the call and has left it."
                          + (" What was said: " + " / ".join(said)[-1500:] if said else ""), "left", owner=desk.first)

    async def sit(self, desk: Desk) -> None:
        """Listen to a browser at the dashboard until it leaves the call."""
        how, old = "dropped", self.desk
        if desk.talk and old and old.name == desk.name:     # they reloaded the page, and the old connection has not noticed yet
            await self.leave(old, "dropped")
            _later(old.wire.close())
        if self.over or (desk.talk and self.desk):
            desk.wire.send({"type": "error", "code": "gone" if self.over else "taken",
                            "text": WHY_NOT["gone"] if self.over else f"{self.desk.name} is already on this call."})
            await desk.wire.close()
            return
        desk.wire.send({"type": "on", "ref": self.ref, "caller": self.user["name"] or self.user["email"],
                        "ringing": max(0, int(self.ringing - self._t())) if self.ringing is not None else 0, "fin": not self.team_call})
        if desk.talk:
            await self.join(desk)
        else:
            self.following.add(desk)
        try:
            while not self.over:
                m = await desk.wire.ws.receive()
                if m["type"] == "websocket.disconnect":
                    break
                if m.get("bytes"):
                    self.team_sound(desk, m["bytes"][:speech.SPEAK_RATE])
                elif m.get("text") in ('{"type":"left"}', '{"type":"end"}'):
                    how = json.loads(m["text"])["type"]
                    break
        except (RuntimeError, WebSocketDisconnect):
            pass
        finally:
            await self.leave(desk, how)
            await self._hung_up()
            await desk.wire.close()

    # ---------------------------------------------------------------- the phone's side

    async def _command(self, m: dict) -> None:
        kind = m.get("type")
        if kind == "mute":
            self.muted = self._t() if m.get("on") else None
            if self.muted is not None and self.ears:
                self.ears.flush()
            self.quiet_since = self._t()
        elif kind == "person":
            await self.ask_person()
        elif kind == "stay":
            self.stay()
        elif kind == "end":
            await self.end("you")
        elif kind == "ping":
            self.tell({"type": "pong"})

    async def serve(self, ws: WebSocket) -> None:
        """Listen to the phone until it hangs up or the connection drops."""
        wire = self.app
        try:
            while not self.over:
                m = await ws.receive()
                if m["type"] == "websocket.disconnect":
                    break
                if m.get("bytes"):
                    self.sound(m["bytes"][:speech.HEAR_RATE])       # a second at most: more is not a microphone
                elif m.get("text"):
                    try:
                        await self._command(json.loads(m["text"]))
                    except (ValueError, AttributeError):
                        continue
        except (RuntimeError, WebSocketDisconnect):
            pass
        finally:
            if self.app is wire and not self.over:
                self._cut_in(self._t())
                self.app, self.dropped_at, self.muted = None, self._t(), None
                if self.goodbye:        # Fin had said goodbye: they simply left
                    await self.end("you")
            await self._hung_up()
            await wire.close()          # the connection is gone when this returns, so everything has to have left before

    def resume(self, ws: WebSocket) -> None:
        """The phone is back after losing its connection."""
        old, self.app, self.dropped_at = self.app, Wire(ws), None
        if old:
            _later(old.close())
        self.quiet_since, self.goodbye = self._t(), False
        self.tell({"type": "ready", "ref": self.ref, "name": self.name, "lang": self.lang, "resumed": True})
        if self.draft.get("items"):
            self.tell(self._card())
        on = self.desk or (self.desk_was if self.desk_due is not None else None)
        if on:
            self.tell({"type": "person", "state": "joined", "name": on.name, "ini": on.ini})
        elif self.team_call:
            pass
        elif self.asking is not None:
            self.tell({"type": "person", "state": "ringing", "name": self.owner, "secs": max(1, int(self.asking - self._t()))})
        else:
            self._cut_in(self._t())
            self.notes.append("Their connection dropped for a moment.")
            self.say("back")

    # ---------------------------------------------------------------- watching over the call

    def _busy(self, t: float) -> bool:
        return (self.reply is not None and not self.reply.done()) or (self.utt is not None and self.utt.speaking(t))

    async def _watch(self) -> None:
        begun = saved = mixed = beat = self._t()
        rule = next((r for r in self.agent.get("rules", []) if r.get("code") == "E9"), None)
        patience = float(rule["value"]) if rule and isinstance(rule.get("value"), (int, float)) else 10.0
        while not self.over:
            await asyncio.sleep(0.25)
            t = self._t()
            if self.recorder and t - mixed >= 1:
                mixed = t
                self.recorder.mix()
            if (self.dirty and t - saved >= 1) or t - beat >= 30:
                saved = beat = t
                await self._save()
            if self.ringing is not None:
                if t > self.ringing:
                    self._go(self.end("missed"))
                    return
                continue
            if self.ears and (self.muted is not None or self.app is None):
                self.ears.feed(b"\xff" * (speech.HEAR_RATE // 4))       # silence, so AssemblyAI stays with us
            if self.app is None:
                if t - (self.dropped_at or t) > COME_BACK:
                    self._go(self.end("dropped"))
                    return
                continue
            if self.desk_due is not None and t > self.desk_due:
                self._go(self._person_gone(self.desk_was))
                continue
            if self.team_call and self.desk is None and self.desk_due is None and t - self.picked_up > DESK_BACK:
                self._go(self.end("team"))      # they answered, and whoever rang is not there
                return
            if self.desk or self.desk_due is not None or self.team_call:
                continue
            if self.asking is not None:
                if t > self.asking:
                    self._nobody()
                continue
            if self._busy(t):
                self.quiet_since = t
                continue
            if self.goodbye:
                self._go(self.end("fin"))
                return
            if t - begun > LONGEST or (self.muted is not None and t - self.muted > MUTED_FOR):
                self.say("long" if self.muted is None else "quiet")
                self.goodbye = True
                continue
            if self.muted is not None:
                continue
            full = self._card()["full"]
            if t - self.quiet_since < (FULL_QUIET if full else patience):
                continue
            self.quiet_since = t
            self.strikes += 1
            if self.strikes == 1 and not full:
                self.say("still")
            else:
                self.say("noted" if self.draft.get("items") else "quiet")
                self.goodbye = True

    # ---------------------------------------------------------------- saving

    def _live_analysis(self) -> dict:
        """What the dashboard's Live screen shows about the call."""
        said = " ".join(r[2] for r in self.transcript if r[1] == "a").lower()
        heard = " ".join(r[2] for r in self.transcript if r[1] == "u").lower()
        items = self._items()
        names = [app_orders.short_name(s["name"]) for s, _ in items]
        total = sum(app_orders._line(s, q)[1] or 0 for s, q in items)
        full = self._card()["full"]
        intents = ([f"Wants {names[0].lower()}"] if names else []) + (["Price question"] if re.search(r"how much|price|cost|کتنے|قیمت", heard) else [])
        intents += (["Timeline question"] if re.search(r"how long|when|deadline|کب", heard) else []) + (["Asked about an order"] if self.checked else [])
        intents += ["Wants a call back"] if self.callback_when else []
        return {"stage": 3 if full else 2 if items else 1 if heard else 0, "mood": round(self.mood, 2), "lat": self.lat[-24:],
                "fields": [["Service", names[0] if names else ""], ["Extras", ", ".join(names[1:])], ["Name", self.user["name"]],
                           ["Phone", self.user["phone"] or "In the app"], ["Payment", "Bank transfer" if "bank transfer" in said else ""]],
                "total": orders.money(total) if total else "$0", "intents": intents[:5],
                "reply_ms": int(sum(self.lat) / len(self.lat) * 1000) if self.lat else 0,
                "asking": {"since": self.asked_at.isoformat(), "secs": int(WAIT_FOR_PERSON), "why": self.asked_for} if self.asking is not None else None,
                "taken_by": self.desk.name if self.desk else None, "joined_by": self.joined_by, "beat": now().isoformat()} | ({"checked_order": self.checked} if self.checked else {})

    async def _save(self) -> None:
        async with self.saving:
            self.dirty = False
            rows, draft = [list(r) for r in self.transcript], json.loads(json.dumps(self.draft))
            try:
                await asyncio.to_thread(self._store, rows, draft)
            except Exception:       # the database is away for a moment: the call goes on, and it is saved the next time
                log.exception("call %s: could not be saved", self.ref)
                self.dirty = True

    def _store(self, rows: list, draft: dict) -> None:
        db.run("UPDATE calls SET transcript = %s, draft = %s, analysis = analysis || %s WHERE ref = %s AND status = 'live' AND user_id IS NOT NULL",
               (db.jsonb(rows), db.jsonb(draft), db.jsonb(self._live_analysis()), self.ref))

    # ---------------------------------------------------------------- the end

    async def end(self, reason: str) -> None:
        """Hang up. The order Fin wrote down is saved before the phone hears that the call is over; the summary and the
        recording follow in the background."""
        if self.over:
            return
        self._cut_in(self._t())
        self.over = True
        LIVE.pop(self.ref, None)
        _announce()
        me = asyncio.current_task()
        if self.using and not self.using.done():
            await asyncio.wait({self.using}, timeout=3)
        sound = self.recorder.finish() if self.recorder else None
        async with self.saving:             # what is being saved right now comes first
            for t in list(self.tasks):
                if t is not me:
                    t.cancel()
            try:
                closed = await asyncio.to_thread(self._close, reason)
            except Exception:
                log.exception("call %s: could not be closed", self.ref)
                closed = None
        self.tell({"type": "end", "reason": reason, "ref": self.ref, "said": self._talked()})
        for d in self._desks():
            d.wire.send({"type": "end", "reason": reason})
            _later(d.wire.close())
        if self.app:
            _later(self.app.close())
        self.told.set()
        for ears in (self.ears, self.desk_ears):
            if ears:
                _later(ears.close())
        if closed:
            _later(asyncio.to_thread(self._write_up, *closed, sound))

    async def _hung_up(self) -> None:
        """Saving the call takes a moment. Whoever is still sending sound meanwhile stays until they have heard how it ended."""
        if self.over:
            try:
                await asyncio.wait_for(self.told.wait(), 10)
            except TimeoutError:
                pass

    def _talked(self) -> bool:
        return any(r[1] in ("u", "p") for r in self.transcript)

    def _close(self, reason: str) -> tuple[list, int] | None:
        if self.ringing is not None:            # the customer never picked up: there was no call
            db.run("DELETE FROM calls WHERE ref = %s", (self.ref,))
            self._tell_team("declined" if reason == "declined" else "missed")
            if reason != "declined":
                with db.tx() as c:
                    push.queue(c, self.user["id"], "message", f"{self.by.split(' ')[0]} tried to call you",
                               "We will try again. You can also pick a time that suits you.", "/callback")
                push.send_soon()
            return None
        if self.about and not self._talked():     # they hung up at once: the order stays with the earlier call
            self.draft = {}
        self._store([list(r) for r in self.transcript], self.draft)
        if self.asking is not None:
            self._note_on_escalation(["Hung up while waiting", "Nobody had picked up yet", hhmm(now()), ICON_CLOCK], ", callback_promised = true")
        db.run("UPDATE calls SET analysis = analysis - 'asking' - 'beat' - 'taken_by' || %s WHERE ref = %s", (db.jsonb({"ended_by": reason}), self.ref))
        if self.about and self.draft.get("items"):      # this call's order replaces the one they came back to change
            db.run("UPDATE calls SET draft = '{}'::jsonb, analysis = analysis || %s WHERE ref = %s AND user_id = %s AND order_number IS NULL",
                   (db.jsonb({"continued_in": self.ref}), self.about, self.user["id"]))
        return fin_voice.close_call(self.ref, self.transcript, None, self.escalation or self.joined_by, self.callback_when, self.user["name"] or None)

    def _tell_team(self, how: str) -> None:
        """What came of ringing the customer, where the team rang from: the inbox message or the hand-over."""
        if not self.reason:
            return
        kind, which = self.reason
        t, first = hhmm(now()), self.by.split(" ")[0]
        what = {"answered": "They answered", "missed": "No answer", "declined": "They declined the call"}[how]
        if kind == "escalation":
            db.run("""UPDATE escalations SET data = jsonb_set(data, '{timeline}', coalesce(data->'timeline', '[]'::jsonb) || %s), answered = answered OR %s
                      WHERE ref = %s""", (db.jsonb([[f"{first} rang in the app", what, t, ICON_PHONE]]), how == "answered", which))
        elif how == "answered":
            with db.tx() as c:
                c.execute("""UPDATE inbox_messages SET status = 'done', handled_at = now(), handled_by = %s, data = data || '{"how": "Called in the app"}'::jsonb
                             WHERE id = %s""", (self.by, int(which)))
                c.execute("UPDATE callbacks SET status = 'done' WHERE inbox_id = %s AND status = 'booked'", (int(which),))
        else:
            db.run("UPDATE inbox_messages SET facts = coalesce(facts, '[]'::jsonb) || %s WHERE id = %s", (db.jsonb([[f"{first} rang", f"{what}, {t}"]]), int(which)))

    def _write_up(self, transcript: list, dur: int, sound: tuple[bytes, int] | None) -> None:
        if sound and any(r[1] in ("u", "p") for r in transcript):
            with db.tx() as c:
                if not c.execute("SELECT 1 AS x FROM calls WHERE ref = %s AND user_id IS NOT NULL FOR UPDATE", (self.ref,)).fetchone():
                    return      # they deleted their account right after the call
                c.execute("INSERT INTO call_audio (call_ref, mp3, secs) VALUES (%s, %s, %s) ON CONFLICT (call_ref) DO NOTHING", (self.ref, *sound))
                c.execute("UPDATE calls SET analysis = analysis || %s WHERE ref = %s", (db.jsonb({"recording": {"app": True, "secs": sound[1]}}), self.ref))
        fin_voice.write_up(self.ref, transcript, dur, self.lat)

    # ---------------------------------------------------------------- the beginning

    def _langs(self) -> list[str]:
        return ["ur", "en"] if self.lang == "ur" else ["en", "ur"]

    def _terms(self) -> list[str]:
        """Names that are easily misheard."""
        names = ["DeepWork", "Fin", self.owner, self.name, self.user.get("business") or ""]
        names += [re.sub(r"\s*[(/].*$", "", s["name"]) for s in self.catalogue.values()]
        return [n for n in dict.fromkeys(names) if 2 < len(n) <= 50]

    def _record(self, about: str) -> dict | None:
        """The call's row in the database. Returns the order from the earlier call they want to change, if any."""
        with db.tx() as c:
            if not self.team_call:
                if not busy_line.line_free(c):
                    raise Refused("busy")
                used = c.execute("""SELECT coalesce(sum(duration_sec), 0) AS s FROM calls WHERE user_id = %s AND channel = 'app'
                                    AND NOT analysis ? 'team_call' AND started_at > now() - interval '1 day'""", (self.user["id"],)).fetchone()["s"]
                if used >= A_DAY:
                    raise Refused("limit")
            old = None
            if about:
                old = c.execute("SELECT ref, draft FROM calls WHERE ref = %s AND user_id = %s AND order_number IS NULL", (about, self.user["id"])).fetchone()
                old = old if old and (old["draft"] or {}).get("items") else None
            n = c.execute("SELECT nextval('call_ref_seq') AS n").fetchone()["n"]
            row = c.execute("""INSERT INTO calls (ref, status, caller_phone, caller_name, agent_version, analysis, user_id, channel, title)
                               VALUES (%s, 'live', %s, %s, %s, %s, %s, 'app', %s) RETURNING ref, started_at""",
                            (f"c_{n:04d}", self.user["phone"] or callbacks.IN_APP, self.user["name"] or self.user["email"],
                             f"{self.by}, from the team" if self.team_call else f"Fin, version {self.agent.get('version', 1)}",
                             db.jsonb({"stage": 0, "mood": 0, "whispers": [], "fields": [], "intents": [], "beat": now().isoformat()}
                                      | ({"team_call": self.by} if self.team_call else {})),
                             self.user["id"], f"Call from {self.by.split(' ')[0]}" if self.team_call else "")).fetchone()
        self.ref, self.t0 = row["ref"], row["started_at"]
        return old

    def _take_over_draft(self, old: dict) -> str:
        """Carry on with the order from an earlier call. Returns it in words, for the model."""
        self.about, self.draft = old["ref"], dict(old["draft"])
        details = self.draft.get("details") or []
        if details:
            self.detail = list(details[0])
            self.more = {k: v for k, v in details[1:]}
        items = ", ".join(f"{s['code']} {s['name']}" + (f" x {q}" if q > 1 else "") for s, q in self._items())
        rows = [("Services", items), ("Business", self.draft.get("business")), *details, ("Live by", self.draft.get("live_by")), ("Notes", self.draft.get("notes"))]
        return "\n".join(f"{k}: {v}" for k, v in rows if v)

    def _page(self, about: str) -> tuple[str, dict, tuple] | None:
        """The page of the app they called from, when it is an order's or a service's: Fin's first sentence, the words that
        go into it, and what the model is told."""
        if s := self.catalogue.get(about):
            return "service", {"service": app_orders.short_name(s["name"])}, (f"the service {s['code']}, {s['name']}",)
        if about.startswith("DW-") and (v := app_orders.find(self.user, about)):
            self.checked = v["number"]
            return "order", {"news": app_prompt.news(v, self.lang)}, (
                f"order {v['number']}", app_chat.order_line(v) + ("" if v["mine"] else " It is not on their own account: say nothing else about it."))
        return None

    async def open(self, ws: WebSocket, about: str = "") -> None:
        """Connect the caller to Fin. `about`: an earlier call whose order they want to change, or the number of the order
        or the code of the service whose page they called from. Raises Refused when that is not possible right now."""
        self.catalogue = {s["code"]: s for s in await asyncio.to_thread(assistant.catalogue)}
        ears = speech.Listener(self.heard, self._lost, rate=speech.HEAR_RATE, langs=self._langs(), terms=self._terms())
        listening, recorded = await asyncio.gather(ears.open(), asyncio.to_thread(self._record, about), return_exceptions=True)
        try:
            for bad in (recorded, listening):
                if isinstance(bad, BaseException):
                    raise bad
            order = self._take_over_draft(recorded) if recorded else None
            page = await asyncio.to_thread(self._page, about)
            self.system = await asyncio.to_thread(app_prompt.instructions, self.agent, self.user, order, *(page[2] if page else ()))
        except Exception as e:
            _later(ears.close())
            if self.ref:
                await asyncio.to_thread(db.run, "DELETE FROM calls WHERE ref = %s", (self.ref,))
            if isinstance(e, Refused):
                raise
            log.error("a call could not start: %s", e, exc_info=not isinstance(e, speech.SpeechError))
            raise Refused("down") from e
        self.ears = ears
        if self.settings["recordings"]:
            self.recorder = Recorder()
        self.app = Wire(ws)
        LIVE[self.ref] = self
        self.tell({"type": "ready", "ref": self.ref, "name": self.name, "lang": self.lang, "resumed": False})
        if order:
            self.tell(self._card())
        hello, words = ("again", {}) if order else page[:2] if page else ("hello", {})
        self.say(hello, name=self.name, **words)
        self._go(self._watch())

    async def pick_up(self, ws: WebSocket) -> None:
        """The customer answers a call from the team."""
        self.app, self.ringing, self.t0 = Wire(ws), None, now()
        self.quiet_since = self.picked_up = self._t()
        if self.settings["recordings"]:
            self.recorder = Recorder()
        self.tell({"type": "ready", "ref": self.ref, "name": self.name, "lang": self.lang, "resumed": False})
        self._go(self._hear_caller())
        await asyncio.to_thread(self._answered)
        await self._together()

    def _answered(self) -> None:
        db.run("UPDATE calls SET started_at = %s WHERE ref = %s", (self.t0, self.ref))
        self._tell_team("answered")

    async def _hear_caller(self) -> None:
        """On a call between two people the words are only written down, so the call goes on without them too."""
        if not get_settings().assemblyai_api_key:
            return
        self.ears = speech.Listener(self.heard, lambda: None, rate=speech.HEAR_RATE, langs=self._langs(), terms=self._terms())
        try:
            await self.ears.open()
        except speech.SpeechError as e:
            log.error("call %s: %s", self.ref, e)
            self.ears = None


# ---------------------------------------------------------------- starting, answering, coming back

LANGS = ("en", "ur")
_starting: set[int] = set()     # customers whose call is being connected


def of(user_id: int) -> list[AppCall]:
    return [c for c in LIVE.values() if c.user["id"] == user_id]


async def hang_up(user_id: int) -> None:
    """Their account is being deleted: end the call they are on, or that is ringing."""
    await asyncio.gather(*(c.end("declined" if c.ringing is not None else "you") for c in of(user_id)))


def _setup() -> dict:
    """What a call needs from the settings: read once, so nothing waits for the database while people talk."""
    return {"agent": settings_store.get("agent"), "owner": settings_store.owner_first_name(), "days": settings_store.business_days()}


async def start(ws: WebSocket, user: dict, first: dict) -> AppCall:
    """What the app's first message asks for: a call with Fin, the call it was on when the connection dropped, or a call
    from the team that it answers."""
    lang = first.get("lang") if first.get("lang") in LANGS else app_users.settings_of(user)["lang"]
    again = LIVE.get(str(first.get("resume") or ""))
    if first.get("resume"):
        if not again or again.user["id"] != user["id"] or again.over or again.ringing is not None:
            raise Refused("gone")
        again.resume(ws)
        return again
    if first.get("answer"):
        call = LIVE.get(str(first["answer"]))
        if not call or call.user["id"] != user["id"] or call.ringing is None:
            raise Refused("gone")
        await call.pick_up(ws)
        return call
    if not get_settings().app_calls_enabled:
        raise Refused("off")
    if await asyncio.to_thread(fin_voice.is_paused):
        raise Refused("paused")
    if user["id"] in _starting:
        raise Refused("busy")
    _starting.add(user["id"])
    try:
        for other in of(user["id"]):        # one call at a time: the one they start now
            if not other.team_call:
                await other.end("elsewhere")
        call = AppCall(user, await asyncio.to_thread(_setup), lang)
        await call.open(ws, str(first.get("about") or ""))
    finally:
        _starting.discard(user["id"])
    return call


async def ring(user: dict, by: str, reason: tuple[str, str] | None = None) -> AppCall:
    """Someone from the team calls a customer in the app: their phone rings, and the call waits for them to pick up."""
    call = AppCall(user, await asyncio.to_thread(_setup), app_users.settings_of(user)["lang"], by, reason)
    await asyncio.to_thread(call._record, "")
    call.ringing = call._t() + RING_FOR
    LIVE[call.ref] = call

    def notify() -> None:
        with db.tx() as c:
            push.queue(c, user["id"], "call", f"{by.split(' ')[0]} from DeepWork is calling", "Tap to answer in the app", f"/call?answer={call.ref}")
        push.send_soon()
    await asyncio.to_thread(notify)
    call._go(call._watch())
    return call


async def reach(user: dict, by: str, reason: tuple[str, str] | None) -> dict:
    """Get someone from the team and a customer in the app talking: ring the customer, or, when they are on a call with Fin
    right now, just say which one, so the browser joins it."""
    call = next((c for c in of(user["id"]) if not c.over), None)
    if call is None:
        call = await ring(user, by, reason)
    elif call.reason is None:
        call.reason = reason
    return {"ref": call.ref, "on": call.ringing is None}


def ringing_for(user_id: int) -> dict | None:
    """The call from the team that this customer's phone should be ringing for."""
    c = next((c for c in of(user_id) if c.ringing is not None), None)
    return {"ref": c.ref, "by": c.by, "ini": "".join(w[0] for w in c.by.split()[:2]).upper(), "secs": max(0, int(c.ringing - c._t()))} if c else None


WATCHERS: set[Wire] = set()     # the open dashboards
WATCH_FOR = 3600                # seconds; then the browser asks for a new ticket, so nobody hears about calls after signing out


def _announce() -> None:
    """Every open dashboard hears at once who is waiting for a person: they wait for a minute, not longer."""
    for w in list(WATCHERS):
        w.send({"type": "waiting", "calls": waiting()})


async def watch(ws: WebSocket) -> None:
    """An open dashboard."""
    wire = Wire(ws)
    WATCHERS.add(wire)
    wire.send({"type": "waiting", "calls": waiting()})
    try:
        async with asyncio.timeout(WATCH_FOR):
            while (await ws.receive())["type"] != "websocket.disconnect":
                pass
    except (TimeoutError, RuntimeError, WebSocketDisconnect):
        pass
    finally:
        WATCHERS.discard(wire)
        await wire.close()


async def shut_down() -> None:
    """The server is stopping (a new version, usually): finish the calls properly instead of dropping them."""
    await asyncio.gather(*(c.end("restart") for c in list(LIVE.values())), *(w.close() for w in list(WATCHERS)), return_exceptions=True)
    if _background:
        await asyncio.wait(set(_background), timeout=8)


def waiting() -> list[dict]:
    """The callers who asked for a person and are waiting for one, for the banner on every dashboard screen."""
    return [{"ref": c.ref, "name": c.user["name"] or c.user["email"], "why": c.asked_for, "secs": max(0, int(c.asking - c._t())),
             "topic": c._title() if c.draft.get("items") else ""} for c in list(LIVE.values()) if c.asking is not None]


def close_lost() -> None:
    """Calls in the database that no server is on any more (it stopped without shutting down): close them."""
    for r in db.all_rows("""SELECT ref FROM calls WHERE status = 'live' AND channel = 'app'
                            AND coalesce((analysis->>'beat')::timestamptz, started_at) < now() - %s""", (timedelta(minutes=3),)):
        if r["ref"] not in LIVE:
            fin_voice.finalize(r["ref"])

