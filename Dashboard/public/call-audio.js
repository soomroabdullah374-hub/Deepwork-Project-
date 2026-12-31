/*
 * The sound of a call in the browser, on its audio thread. "call-mic" turns the microphone into what the API takes (mu-law,
 * one byte a sample, 24,000 a second). "call-voices" plays the caller (16,000) and Fin or a colleague (24,000).
 * Used by lib/calls.js.
 */
const RATE = 24000;
const BIAS = 132;
const CLIP = 32635;

function toMuLaw(x) {
  let s = Math.round(Math.max(-1, Math.min(1, x)) * 32767);
  const sign = s < 0 ? 128 : 0;
  s = Math.min(CLIP, Math.abs(s)) + BIAS;
  let e = 7;
  for (let bit = 0x4000; e > 0 && !(s & bit); bit >>= 1) e--;
  return ~(sign | (e << 4) | ((s >> (e + 3)) & 15)) & 255;
}

const FROM_MU_LAW = Float32Array.from({ length: 256 }, (_, i) => {
  const u = ~i & 255;
  const s = ((((u & 15) << 3) + BIAS) << ((u >> 4) & 7)) - BIAS;
  return (u & 128 ? -s : s) / 32768;
});

class Mic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = sampleRate / RATE;
    this.at = 0;
    this.last = 0;
    this.on = true;
    this.loud = 0;
    this.piece = new Uint8Array(480);     // 20 thousandths of a second
    this.n = 0;
    this.port.onmessage = (e) => { this.on = e.data.on; };
  }
  process([input]) {
    const x = input[0];
    if (!x) return true;
    while (this.at < x.length) {
      const i = Math.floor(this.at);
      const before = i ? x[i - 1] : this.last;
      const v = this.on ? before + (x[i] - before) * (this.at - i) : 0;    // muted: silence, so the call stays in step
      this.at += this.step;
      this.loud = Math.max(this.loud, Math.abs(v));
      this.piece[this.n++] = toMuLaw(v);
      if (this.n === this.piece.length) {
        this.port.postMessage({ sound: this.piece.buffer, loud: this.loud }, [this.piece.buffer]);
        this.piece = new Uint8Array(480);
        this.n = this.loud = 0;
      }
    }
    this.at -= x.length;
    this.last = x[x.length - 1];
    return true;
  }
}

/** Someone's voice, played as it comes in. `live`: a person, right now: what is late is left out. Fin's sentences come in faster than they are said. */
class Voice {
  constructor(rate, live) {
    this.rate = rate;
    this.live = live;
    this.step = rate / sampleRate;
    this.loud = 0;
    this.drop();
  }
  drop() {
    this.pieces = [];
    this.size = this.i = this.at = this.a = this.b = 0;
    this.playing = false;
  }
  add(bytes) {
    this.pieces.push(bytes);
    this.size += bytes.length;
    while (this.live && this.size > this.rate * 0.7 && this.pieces.length > 1) {
      this.size -= this.pieces.shift().length - this.i;
      this.i = 0;
    }
  }
  next() {
    while (this.pieces.length && this.i >= this.pieces[0].length) {
      this.pieces.shift();
      this.i = 0;
    }
    if (!this.pieces.length) return null;
    this.size--;
    return FROM_MU_LAW[this.pieces[0][this.i++]];
  }
  play(out) {
    if (!this.playing) {
      if (this.size < this.rate * 0.08) return;     // a little in hand, against gaps on a bumpy connection
      this.playing = true;
    }
    for (let n = 0; n < out.length; n++) {
      this.at += this.step;
      while (this.at >= 1) {
        this.at -= 1;
        this.a = this.b;
        const s = this.next();
        if (s === null) this.playing = false;
        this.b = s || 0;
      }
      const v = this.a + (this.b - this.a) * this.at;
      out[n] += v;
      this.loud = Math.max(this.loud, Math.abs(v));
    }
  }
}

class Voices extends AudioWorkletProcessor {
  constructor() {
    super();
    this.voices = [new Voice(16000, true), new Voice(RATE, false)];
    this.blocks = 0;
    this.port.onmessage = ({ data }) => {
      if (data.clear) this.voices[1].drop();
      else this.voices[data.who].add(data.bytes);
    };
  }
  process(_, [output]) {
    for (const v of this.voices) v.play(output[0]);
    for (let c = 1; c < output.length; c++) output[c].set(output[0]);
    if (++this.blocks % 24 === 0) {       // about 15 times a second
      this.port.postMessage({ loud: this.voices.map((v) => v.loud) });
      for (const v of this.voices) v.loud = 0;
    }
    return true;
  }
}

registerProcessor('call-mic', Mic);
registerProcessor('call-voices', Voices);
