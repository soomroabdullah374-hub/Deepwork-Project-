/** Plays voices piece after piece without a gap. The same on phones and in the browser. */
import { DOWN, decode } from './mulaw';

/** The part of Web Audio this needs; react-native-audio-api and browsers both have it. */
interface Source {
  buffer: object | null;
  onended: ((...a: never[]) => unknown) | null | undefined;
  connect(to: object): unknown;
  start(when?: number): void;
  stop(when?: number): void;
}
export interface Context {
  readonly currentTime: number;
  readonly destination: object;
  createBuffer(channels: number, length: number, rate: number): { copyToChannel(from: Float32Array<ArrayBuffer>, channel: number): void };
  createBufferSource(): Source;
}

export class Player {
  private playing = new Set<Source>();
  constructor(private ctx: Context) {}
  /** seconds on the player's own clock */
  now = () => this.ctx.currentTime;
  /** Returns how loud the piece is (0 to 1). */
  play(bytes: Uint8Array, at: number): number {
    const sound = decode(bytes);
    const buffer = this.ctx.createBuffer(1, sound.length, DOWN);
    buffer.copyToChannel(sound, 0);
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.connect(this.ctx.destination);
    s.onended = () => { this.playing.delete(s); };
    s.start(at);
    this.playing.add(s);
    let loud = 0;
    for (let i = 0; i < sound.length; i += 8) loud = Math.max(loud, Math.abs(sound[i]!));
    return loud;
  }
  clear() {
    this.playing.forEach((s) => { s.onended = null; try { s.stop(); } catch { /* it had ended by itself */ } });
    this.playing.clear();
  }
}
