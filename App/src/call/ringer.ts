/** Rings and shakes until the function it returns is called. */
import { Vibration } from 'react-native';
import { AudioContext, AudioManager, decodeAudioData } from 'react-native-audio-api';

export function ringPhone(): () => void {
  let over = false, ctx: AudioContext | null = null;
  Vibration.vibrate([0, 800, 600], true);
  void (async () => {
    try {
      AudioManager.setSystemOptions({ ios: { category: 'soloAmbient', mode: 'default', options: [] } }); // an iPhone set to silent stays silent
      const buffer = await decodeAudioData(require('@/assets/ring.wav') as number);
      if (over) return;
      ctx = new AudioContext();
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.loop = true;
      s.connect(ctx.destination);
      s.start();
    } catch { /* it still shakes */ }
  })();
  return () => {
    over = true;
    Vibration.cancel();
    void ctx?.close().catch(() => {});
  };
}
