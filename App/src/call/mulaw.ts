/** Sound on the line: mu-law, one byte a sample, 16,000 a second up and 24,000 down. */
export const UP = 16000, DOWN = 24000;
const BIAS = 132, CLIP = 32635;

const FROM = Float32Array.from({ length: 256 }, (_, i) => {
  const u = ~i & 255, s = ((((u & 15) << 3) + BIAS) << ((u >> 4) & 7)) - BIAS;
  return (u & 128 ? -s : s) / 32768;
});
/** The highest set bit of a sample's top byte. */
const STEP = Uint8Array.from({ length: 256 }, (_, i) => (i < 2 ? 0 : Math.floor(Math.log2(i))));

export function decode(bytes: Uint8Array): Float32Array<ArrayBuffer> {
  const out = new Float32Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = FROM[bytes[i]!]!;
  return out;
}

export function encodeOne(x: number): number {
  let s = Math.round(Math.max(-1, Math.min(1, x)) * 32767);
  const sign = s < 0 ? 128 : 0;
  s = Math.min(CLIP, Math.abs(s)) + BIAS;
  const e = STEP[s >> 7]!;
  return ~(sign | (e << 4) | ((s >> (e + 3)) & 15)) & 255;
}

/** Cuts the microphone's sound into pieces of 40 ms for the line, each with how loud it was (0 to 1). */
export class Pieces {
  private piece = new Uint8Array(UP / 25);
  private n = 0;
  private loud = 0;
  constructor(private out: (bytes: Uint8Array<ArrayBuffer>, loud: number) => void) {}
  add(x: ArrayLike<number>, length = x.length) {
    for (let i = 0; i < length; i++) {
      const v = x[i]!;
      this.loud = Math.max(this.loud, Math.abs(v));
      this.piece[this.n++] = encodeOne(v);
      if (this.n < this.piece.length) continue;
      this.out(this.piece, this.loud);
      this.piece = new Uint8Array(this.piece.length);
      this.n = this.loud = 0;
    }
  }
}
