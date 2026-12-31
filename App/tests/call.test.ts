/** A call from start to end, with the phone's sound as the audio library's own stand-in plays it and a line to the server that this test holds. */
import { Platform } from 'react-native';
import { AudioContext, AudioManager, AudioRecorder, RecordingNotificationManager } from 'react-native-audio-api';
import * as engine from '@/call/engine';
import { UP, decode, encodeOne } from '@/call/mulaw';
import { setToken } from '@/lib/api';
import { asked, startServer } from './server';

const { call, startCall, endCall, clearCall, mute, speaker } = engine;

class Line {
  static all: Line[] = [];
  static get now() { return Line.all.at(-1)!; }
  readyState = 0; binaryType = '';
  sent: (Record<string, unknown> | Uint8Array)[] = [];
  onopen?: () => void; onclose?: () => void; onmessage?: (e: { data: unknown }) => void;
  constructor(readonly url: string) { Line.all.push(this); }
  send(x: string | Uint8Array) { this.sent.push(typeof x === 'string' ? JSON.parse(x) as Record<string, unknown> : x); }
  close() { this.readyState = 3; }
  // what happens at the other end
  pickUp(ref = 'c_1', lang = 'en') { this.readyState = 1; this.onopen?.(); this.tell({ type: 'ready', ref, lang, resumed: false }); }
  tell(m: object) { this.onmessage?.({ data: JSON.stringify(m) }); }
  voice(secs: number, loud = 0.3) { this.onmessage?.({ data: new Uint8Array(24_000 * secs).fill(encodeOne(loud)).buffer }); }
  drop() { this.readyState = 3; this.onclose?.(); }
  get told() { return this.sent.filter((x) => !(x instanceof Uint8Array)) as Record<string, unknown>[]; }
  get mic() { return this.sent.filter((x) => x instanceof Uint8Array) as Uint8Array[]; }
}
globalThis.WebSocket = Line as unknown as typeof WebSocket;

const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const speak = (loud: number, pieces = 1) => {
  const { lastCreated } = AudioRecorder as unknown as { lastCreated: { eventEmitter: { emit(e: string, d: object): void } } };
  lastCreated.eventEmitter.emit('audioReady', { buffer: { getChannelData: () => new Float32Array((UP / 25) * pieces).fill(loud) }, numFrames: (UP / 25) * pieces });
};
const words = () => call().lines.map((l) => `${l.by}: ${l.text}`);
async function ring(how: Partial<Parameters<typeof startCall>[0]> = {}) { await startCall({ lang: 'en', captions: true, ...how }); Line.now.pickUp(); }

let clock: jest.SpyInstance, permission: jest.SpyInstance;
beforeEach(() => {
  jest.useFakeTimers(); startServer(); Line.all = []; setToken('token-1');
  clock = jest.spyOn(AudioContext.prototype, 'currentTime', 'get').mockImplementation(() => Date.now() / 1000);
  permission = jest.spyOn(AudioManager, 'requestRecordingPermissions').mockResolvedValue('Granted');
});
afterEach(async () => { endCall(); await pass(30_000); clearCall(); expect(call().phase).toBe('off'); clock.mockRestore(); permission.mockRestore(); jest.restoreAllMocks(); });

test('Fin speaks, listens, fills the order and says goodbye', async () => {
  const shown = jest.spyOn(RecordingNotificationManager, 'show'), hidden = jest.spyOn(RecordingNotificationManager, 'hide'), options = jest.spyOn(AudioManager, 'setSystemOptions');
  await startCall({ lang: 'en', captions: true, about: 'VID-002' });
  expect(call()).toMatchObject({ phase: 'connecting', team: false });
  expect(Line.now.url).toMatch(/^ws:.*\/api\/app\/call$/);
  Line.now.pickUp();
  expect(Line.now.told[0]).toEqual({ type: 'start', token: 'token-1', lang: 'en', about: 'VID-002' });
  expect(call()).toMatchObject({ phase: 'live', ref: 'c_1' });
  // the phone treats it as a phone call; Android also shows a notification for it
  expect(options.mock.calls[0]![0]).toMatchObject({ ios: { category: 'playAndRecord', mode: 'voiceChat' } });
  expect(shown.mock.calls.map(([o]) => (o as { title: string }).title)).toEqual(Platform.OS === 'android' ? ['On a call with Fin'] : []);

  Line.now.tell({ type: 'say', id: 1, text: 'Hi Sara, Fin here from DeepWork.', silent: false });
  Line.now.voice(1); Line.now.voice(1); Line.now.tell({ type: 'said', id: 1 });
  await pass(500);
  expect(call().talking).toBe('fin');
  const early = words()[0]!;
  expect('Fin: Hi Sara, Fin here from DeepWork.'.startsWith(early) && early.length < 25).toBe(true);        // the words come as they are spoken
  await pass(2000);
  expect(words()).toEqual(['Fin: Hi Sara, Fin here from DeepWork.']);
  expect(call().talking).toBe(null);

  speak(0.5, 2);
  expect(Line.now.mic.map((x) => x.length)).toEqual([640, 640]);
  expect(decode(Line.now.mic[0]!)[0]).toBeCloseTo(0.5, 1);
  await pass(100);
  expect(call().talking).toBe('you');
  Line.now.tell({ type: 'you', id: 2, text: 'I need an online', done: false });
  Line.now.tell({ type: 'you', id: 2, text: 'I need an online shop.', done: true });
  Line.now.tell({ type: 'order', fields: [['Project', 'E-commerce Store']], n: 1, full: false });
  expect(words()[1]).toBe('You: I need an online shop.');
  expect(call().card).toEqual({ fields: [['Project', 'E-commerce Store']], n: 1, full: false });

  mute(true);
  expect(Line.now.told.at(-1)).toEqual({ type: 'mute', on: true });
  speak(0.5);
  expect(Line.now.mic).toHaveLength(2);              // a muted phone sends nothing
  mute(false);

  Line.now.tell({ type: 'say', id: 3, text: 'Thank you, goodbye.', silent: false }); Line.now.voice(1.5); Line.now.tell({ type: 'said', id: 3 });
  Line.now.tell({ type: 'end', reason: 'fin', ref: 'c_1', said: true });
  await pass(1000);
  expect(call().phase).toBe('live');                 // the goodbye is played to its end
  await pass(1000);
  expect(call()).toMatchObject({ phase: 'over', end: { reason: 'fin', ref: 'c_1', said: true } });
  expect(words().at(-1)).toBe('Fin: Thank you, goodbye.');
  expect(hidden).toHaveBeenCalledTimes(Platform.OS === 'android' ? 1 : 0);
  expect(AudioRecorder.isRecordingOngoing()).toBe(false);          // the microphone is off
});

test('who interrupts Fin is heard at once', async () => {
  await ring();
  Line.now.tell({ type: 'say', id: 1, text: 'We build websites, shops, apps and films.', silent: false }); Line.now.voice(3);
  await pass(1000);
  Line.now.tell({ type: 'clear', id: 1, heard: 'We build websites,' });
  expect(words()).toEqual(['Fin: We build websites…']);
  await pass(300);
  expect(call().talking).toBe(null);
});

test('a lost connection comes back to the same call', async () => {
  await ring({ lang: 'ur' });
  Line.now.drop();
  await pass(200);
  expect(call()).toMatchObject({ phase: 'live', lost: true });
  await pass(2000);
  expect(Line.all).toHaveLength(2);
  Line.now.pickUp();
  expect(Line.now.told[0]).toMatchObject({ type: 'start', resume: 'c_1' });
  expect(call()).toMatchObject({ phase: 'live', lost: false });
});

test('a connection that stays away ends the call', async () => {
  await ring();
  Line.now.tell({ type: 'you', id: 1, text: 'Hello?', done: true });
  Line.now.drop();
  await pass(25_000);
  expect(call()).toMatchObject({ phase: 'over', end: { reason: 'dropped', ref: 'c_1', said: true } });
});

test('a silent line is noticed', async () => {
  await ring();
  await pass(4000);
  expect(Line.now.told.at(-1)).toEqual({ type: 'ping' });
  await pass(7000);
  expect(call().lost).toBe(true);
});

test('somebody from the team joins, and only late sound is left out', async () => {
  await ring();
  Line.now.tell({ type: 'person', state: 'ringing', name: 'Amina Khan', secs: 75 });
  expect(call().person).toMatchObject({ state: 'ringing', name: 'Amina Khan' });
  Line.now.tell({ type: 'person', state: 'joined', name: 'Amina Khan', ini: 'AK' });
  const played = jest.spyOn(AudioContext.prototype, 'createBufferSource');
  Line.now.voice(0.5); Line.now.voice(0.5); Line.now.voice(0.5);
  expect(played).toHaveBeenCalledTimes(2);           // the third would come more than 0.7 s after it was said
  await pass(100);
  expect(call().talking).toBe('team');
  Line.now.tell({ type: 'team', id: 4, text: 'Hi Sara, Amina here.', done: true });
  expect(words()).toEqual(['Amina: Hi Sara, Amina here.']);
});

test('hanging up works without waiting for a server that is gone', async () => {
  await ring();
  endCall();
  expect(Line.now.told.at(-1)).toEqual({ type: 'end' });
  await pass(3000);
  expect(call()).toMatchObject({ phase: 'over', end: { reason: 'you', said: false } });
});

test('without a microphone the call says why', async () => {
  permission.mockResolvedValue('Denied');
  await startCall({ lang: 'en', captions: true });
  expect(call()).toMatchObject({ phase: 'off', trouble: { code: 'mic' } });
  expect(Line.all).toHaveLength(0);
});

test('a refusal from the server is shown in its words', async () => {
  await startCall({ lang: 'en', captions: true });
  Line.now.readyState = 1; Line.now.onopen?.();
  Line.now.tell({ type: 'error', code: 'signin', text: 'Please sign in again.' });
  expect(call()).toMatchObject({ phase: 'off', trouble: { code: 'signin', text: 'Please sign in again.' } });
  expect(AudioRecorder.isRecordingOngoing()).toBe(false);
  expect(asked).toEqual([]);
});

test('no answer within 15 seconds', async () => {
  await startCall({ lang: 'en', captions: true });
  await pass(15_500);
  expect(call()).toMatchObject({ phase: 'off', trouble: { code: 'down' } });
});

test('an alarm or another call takes the sound, and gives it back', async () => {
  let tell = (_: { type: string }) => {};
  jest.spyOn(AudioManager, 'addSystemEventListener').mockImplementation(((_: string, f: typeof tell) => { tell = f; return { remove() {} }; }) as never);
  await ring();
  tell({ type: 'began' });
  expect(call().held).toBe(true);
  speak(0.5);
  expect(Line.now.mic).toHaveLength(0);
  expect(Line.now.told.at(-1)).toEqual({ type: 'mute', on: true });
  tell({ type: 'ended' });
  await pass(50);
  expect(call().held).toBe(false);
  expect(Line.now.told.at(-1)).toEqual({ type: 'mute', on: false });
});

test('loudspeaker or earpiece', async () => {
  const options = jest.spyOn(AudioManager, 'setSystemOptions'), device = jest.spyOn(AudioManager, 'setCommunicationDevice');
  await ring();
  expect(call().speaker).toBe(true);
  await speaker(false);
  expect(call().speaker).toBe(false);
  if (Platform.OS === 'ios') expect(options.mock.calls.map(([o]) => o.ios?.options?.includes('defaultToSpeaker'))).toEqual([true, false]);
  else expect(device.mock.calls).toEqual([['earpiece']]);
  await speaker(true);
  expect(call().speaker).toBe(true);
});
