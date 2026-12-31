"""The recording of a call in the app: both sides on one timeline, turned into a small MP3 while the call goes on."""
import audioop
import time
from collections import deque

import lameenc

from .speech import HEAR_RATE, SPEAK_RATE

KBPS = 24               # 180 KB a minute, plenty for voices
SETTLE = 0.6            # seconds the mix stays behind, so that sound arriving a little late still lands in its place
JUMP = 0.4              # a gap longer than this is silence, not a slow network
LATE = 1.0              # live sound this far behind the clock is dropped, so the two sides stay in step


class Track:
    """One side of the call: pieces of sound at their places, counted in samples from the start of the call."""

    def __init__(self):
        self.parts: deque[tuple[int, bytes]] = deque()
        self.end = 0

    def add(self, at: int, sound: bytes) -> None:
        self.parts.append((at, sound))
        self.end = at + len(sound) // 2

    def cut(self, at: int) -> None:
        """Nothing after this moment was played."""
        kept = [(a, s[:max(0, at - a) * 2]) for a, s in self.parts if a < at]
        self.parts = deque(kept)
        self.end = min(self.end, at)

    def take(self, a: int, b: int) -> bytes:
        """The sound between two places, with silence where there was none."""
        out = bytearray((b - a) * 2)
        while self.parts and self.parts[0][0] < b:
            at, sound = self.parts.popleft()
            stop = at + len(sound) // 2
            if stop > b:
                self.parts.appendleft((b, sound[(b - at) * 2:]))
                sound, stop = sound[:(b - at) * 2], b
            if stop > a:
                cut = max(0, a - at)
                start = (max(a, at) - a) * 2
                out[start:start + len(sound) - cut * 2] = sound[cut * 2:]
        return bytes(out)


class Recorder:
    def __init__(self):
        self.t0 = time.monotonic()
        self.near, self.far = Track(), Track()
        self.mixed = 0                      # samples mixed so far
        self.mp3 = bytearray()
        self.state = None
        self.encoder = lameenc.Encoder()
        self.encoder.silence()
        self.encoder.set_channels(1)
        self.encoder.set_in_sample_rate(HEAR_RATE)
        self.encoder.set_bit_rate(KBPS)
        self.encoder.set_quality(5)

    def _now(self) -> int:
        return int((time.monotonic() - self.t0) * HEAR_RATE)

    def _live(self, track: Track, pcm: bytes) -> None:
        """Sound as it is being spoken: it belongs just before now, or right after the piece before it."""
        now, n = self._now(), len(pcm) // 2
        if track.end - now > LATE * HEAR_RATE:
            return
        at = now - n
        track.add(max(self.mixed, track.end if at - track.end < JUMP * HEAR_RATE else at), pcm)

    def caller(self, sound: bytes) -> None:
        self._live(self.near, audioop.ulaw2lin(sound, 2))

    def person(self, sound: bytes) -> None:
        self._live(self.far, self._slower(sound))

    def fin(self, sound: bytes) -> None:
        """Fin's sentences arrive faster than they are played: one after the other, starting now."""
        self.far.add(max(self._now(), self.far.end), self._slower(sound))

    def _slower(self, sound: bytes) -> bytes:
        pcm, self.state = audioop.ratecv(audioop.ulaw2lin(sound, 2), 2, 1, SPEAK_RATE, HEAR_RATE, self.state)
        return pcm

    def clear(self) -> None:
        """The caller cut in: what they did not hear is not in the recording either."""
        self.far.cut(self._now())

    def mix(self, upto: int | None = None) -> None:
        """Move the finished part of the call into the MP3. Called every second or so."""
        upto = self._now() - int(SETTLE * HEAR_RATE) if upto is None else upto
        while upto > self.mixed:            # a second at a time
            b = min(upto, self.mixed + HEAR_RATE)
            both = audioop.add(self.near.take(self.mixed, b), self.far.take(self.mixed, b), 2)
            self.mp3 += self.encoder.encode(both)
            self.mixed = b

    def finish(self) -> tuple[bytes, int]:
        """The MP3 and its length in seconds."""
        self.clear()
        self.mix(self._now())
        self.mp3 += self.encoder.flush()
        return bytes(self.mp3), self.mixed // HEAR_RATE
