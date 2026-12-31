/**
 * The phone's microphone and speaker during a call, with the echo of Fin's voice taken out by the phone itself.
 * The call goes on while the phone is locked: iPhones keep the sound session, Android shows a notification for it.
 */
import { Platform } from 'react-native';
import { AudioContext, AudioManager, AudioRecorder, RecordingNotificationManager } from 'react-native-audio-api';
import { DOWN, Pieces, UP } from './mulaw';
import { Player } from './player';

export type Events = {
  /** 40 ms from the microphone and how loud it was */ mic(bytes: Uint8Array<ArrayBuffer>, loud: number): void;
  /** the phone took the sound away (somebody rings), or gave it back */ held(on: boolean): void;
  /** the buttons in Android's notification */ mute(on: boolean): void;
  stop(): void;
};
export type Sound = {
  now(): number;
  play(bytes: Uint8Array, at: number): number;
  clear(): void;
  mute(on: boolean): void;
  /** Loudspeaker or the earpiece. False when this phone does not let an app choose. */ speaker(on: boolean): Promise<boolean>;
  close(): Promise<void>;
};

const ios = Platform.OS === 'ios';
/** Android lets an app choose between loudspeaker and earpiece from version 12 on. */
export const chooses = ios || Number(Platform.Version) >= 31;

function session(loud: boolean) {
  AudioManager.setSystemOptions({
    ios: { category: 'playAndRecord', mode: 'voiceChat', options: loud ? ['defaultToSpeaker', 'allowBluetoothHFP'] : ['allowBluetoothHFP'], notifyOthersOnDeactivation: true },
    android: chooses ? { mode: 'inCommunication', communicationDevice: loud ? 'speaker' : 'earpiece' } : undefined,
  });
}

export async function openSound(on: Events, loud: boolean, title: string): Promise<Sound> {
  session(loud);
  await AudioManager.setAudioSessionActivity(true);
  const ctx = new AudioContext({ sampleRate: DOWN, latencyHint: 'interactive', androidOutputProfile: 'voiceCommunication' });
  const recorder = new AudioRecorder({ androidInputPreset: 'voiceCommunication', iosVoiceProcessing: true });
  const pieces = new Pieces(on.mic);
  const player = new Player(ctx);
  const listening = [
    AudioManager.addSystemEventListener('interruption', ({ type }) => {
      if (type === 'began') { on.held(true); return; }
      void (async () => {
        try {
          await AudioManager.setAudioSessionActivity(true);
          await ctx.resume();
          if (recorder.isPaused()) await recorder.resume();
          else if (!recorder.isRecording()) await recorder.start();
        } catch { /* somebody else still has the sound: the next event tells */ }
        on.held(false);
      })();
    }),
  ];
  AudioManager.observeAudioInterruptions(true);

  const close = async () => {
    listening.forEach((l) => l?.remove());
    player.clear();
    recorder.clearOnAudioReady();
    recorder.clearOnError();
    const quietly = (f: () => Promise<unknown>) => f().catch(() => {});
    await quietly(() => recorder.stop());
    await quietly(() => ctx.close());
    if (!ios) await quietly(() => RecordingNotificationManager.hide());
    AudioManager.observeAudioInterruptions(false);
    await quietly(() => AudioManager.setAudioSessionActivity(false));
  };

  try {
    if (!ios) {
      listening.push(
        RecordingNotificationManager.addEventListener('recordingNotificationPause', () => on.mute(true)),
        RecordingNotificationManager.addEventListener('recordingNotificationResume', () => on.mute(false)),
        RecordingNotificationManager.addEventListener('recordingNotificationStop', () => on.stop()),
      );
      // without the notification the call still works while the app is in front
      await RecordingNotificationManager.show({
        title, contentText: 'Tap to come back to the call', smallIconResourceName: 'notification_icon', color: 0xd97757, usesChronometer: true, deepLinkUri: 'deepwork://call',
        pauseActionTitle: 'Mute', resumeActionTitle: 'Unmute', showStopAction: true, stopActionTitle: 'End call',
      }).catch(() => {});
    }
    const ready = recorder.onAudioReady({ sampleRate: UP, bufferLength: UP / 25, channelCount: 1 }, ({ buffer, numFrames }) => pieces.add(buffer.getChannelData(0), numFrames));
    if (ready.status === 'error') throw new Error(ready.message);
    const started = await recorder.start();
    if (started.status === 'error') throw new Error(started.message);
  } catch (e) {
    await close();
    throw e;
  }

  return {
    now: player.now,
    play: (bytes, at) => player.play(bytes, at),
    clear: () => player.clear(),
    mute: (off) => { if (!off && recorder.isPaused()) void recorder.resume().catch(() => {}); },
    speaker: async (loudly) => {
      if (!chooses) return false;
      try {
        if (ios) { session(loudly); await AudioManager.setAudioSessionActivity(true); }
        else await AudioManager.setCommunicationDevice(loudly ? 'speaker' : 'earpiece');
        return true;
      } catch { return false; }
    },
    close,
  };
}
