/** The microphone and speaker in a browser, for trying the app without a phone. */
import { DOWN, Pieces, UP } from './mulaw';
import { Player } from './player';
import type { Events, Sound } from './sound';

export const chooses = true;

/** Runs on the browser's audio thread: the microphone at 16,000 samples a second, 20 ms at a time. */
const WORKLET = `
class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.step = sampleRate / ${UP}; this.at = 0; this.last = 0; this.out = new Float32Array(${UP / 50}); this.n = 0; }
  process([input]) {
    const x = input[0];
    if (!x) return true;
    while (this.at < x.length) {
      const i = Math.floor(this.at), before = i ? x[i - 1] : this.last;
      this.out[this.n++] = before + (x[i] - before) * (this.at - i);
      this.at += this.step;
      if (this.n === this.out.length) { this.port.postMessage(this.out, [this.out.buffer]); this.out = new Float32Array(${UP / 50}); this.n = 0; }
    }
    this.at -= x.length;
    this.last = x[x.length - 1];
    return true;
  }
}
registerProcessor('mic', Mic);`;

export async function openSound(on: Events, _loud: boolean, _title: string): Promise<Sound> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const ears = new AudioContext(), voice = new AudioContext({ sampleRate: DOWN });
  const close = async () => {
    stream.getTracks().forEach((t) => t.stop());
    await Promise.all([ears, voice].map((c) => (c.state === 'closed' ? undefined : c.close())));
  };
  try {
    const code = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
    await ears.audioWorklet.addModule(code);
    URL.revokeObjectURL(code);
    const pieces = new Pieces(on.mic);
    const mic = new AudioWorkletNode(ears, 'mic', { numberOfOutputs: 0 });
    mic.port.onmessage = ({ data }: MessageEvent<Float32Array>) => pieces.add(data);
    ears.createMediaStreamSource(stream).connect(mic);
    await Promise.all([ears.resume(), voice.resume()]);
  } catch (e) {
    await close();
    throw e;
  }
  const player = new Player(voice);
  return { now: player.now, play: (bytes, at) => player.play(bytes, at), clear: () => player.clear(), mute: () => {}, speaker: async () => true, close };
}
