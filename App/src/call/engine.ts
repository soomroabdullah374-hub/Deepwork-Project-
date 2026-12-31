/**
 * A call: with Fin, or with somebody from the team. The connection, the sound and everything the call screen shows.
 * There is one at a time, and it goes on while other screens are open. The messages are described in Backend/app/services/app_live.py.
 */
import { useSyncExternalStore } from 'react';
import { SOCKET, getToken } from '@/lib/api';
import { stale } from '@/lib/data';
import { refreshMe } from '@/lib/session';
import type { Lang } from '@/lib/types';
import { firstName } from '@/lib/words';
import { DOWN } from './mulaw';
import { askForMic } from './permission';
import { openSound, type Sound } from './sound';

export type Who = 'fin' | 'you' | 'team';
/** Something that was said, as far as it has been said. */
export type Line = { key: string; who: Who; by: string; text: string };
export type Card = { fields: [string, string][]; n: number; full: boolean };
export type Person = { state: 'ringing' | 'joined'; name: string; ini: string; /** since when, and for how long it rings */ from: number; until: number };
export type Trouble = { code: string; text: string };
export type End = { reason: string; ref: string; /** somebody said something */ said: boolean };
export type Call = {
  phase: 'off' | 'connecting' | 'live' | 'over';
  /** the connection was lost and is being put back */ lost: boolean;
  /** another app has the phone's sound */ held: boolean;
  /** the team called, so Fin is not on it */ team: boolean;
  ref: string; lang: Lang; since: number;
  lines: Line[]; talking: Who | null; card: Card | null; person: Person | null;
  muted: boolean; speaker: boolean; captions: boolean;
  /** why it did not start */ trouble: Trouble | null;
  end: End | null;
};
type Start = { lang: Lang; captions: boolean; /** change the order of this earlier call */ about?: string; /** pick up a call from the team */ answer?: string };

const QUIET: Call = {
  phase: 'off', lost: false, held: false, team: false, ref: '', lang: 'en', since: 0, lines: [], talking: null, card: null, person: null,
  muted: false, speaker: true, captions: true, trouble: null, end: null,
};
const LEAD = 0.08;          // seconds between getting sound and playing it, against gaps on a bumpy connection
const LATE = 0.7;           // a person's voice may be this far behind; more is left out
const CHARS = 14;           // characters said in a second, for a sentence whose sound has not all come in
const COME_BACK = 20_000;   // as long as the server waits for a lost connection
const SILENT = 9_000;       // nothing heard from the server for this long: the connection is dead
const CONNECT = 15_000;

let s: Call = QUIET;
const watching = new Set<() => void>();
function set(patch: Partial<Call>) { s = { ...s, ...patch }; watching.forEach((f) => f()); }

export const call = () => s;
const watch = (f: () => void) => { watching.add(f); return () => { watching.delete(f); }; };
export const useCall = () => useSyncExternalStore(watch, call, call);
/** One part of it, for what does not need to follow every word. */
export const useCallPart = <K extends keyof Call>(k: K) => useSyncExternalStore(watch, () => s[k], () => s[k]);

// ---------------------------------------------------------------- what belongs to the call that is on

/** One sentence of Fin's: when it starts and how long it takes, on the player's clock. */
type Sentence = { text: string; words: string[]; at: number; secs: number; whole: boolean };
type Reply = { id: number; sentences: Sentence[]; whole: boolean };

let run = 0;                              // counts calls, so nothing of an earlier one reaches this one
let ws: WebSocket | null = null;
let sound: Sound | null = null;
let clock: ReturnType<typeof setInterval> | undefined;
let reply: Reply | null = null;
let next = 0;                             // when the next piece of sound starts, on the player's clock
let teamUntil = 0, youUntil = 0;          // who can be heard right now
let floor = 0.01;                         // how loud the room is when nobody talks
let lastWord = 0, lastBeat = 0, lostAt = 0, trying = 0;
let goodbye: (() => void) | null = null;  // the call is over, but Fin's last words are still playing
let met = '';                             // who from the team has joined this call

const send = (m: object) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };

function write(key: string, who: Who, text: string) {
  const i = s.lines.findIndex((l) => l.key === key);
  if (i >= 0 && s.lines[i]!.text === text) return;
  if (!text) { if (i >= 0) set({ lines: s.lines.filter((l) => l.key !== key) }); return; }
  const line = { key, who, by: who === 'fin' ? 'Fin' : who === 'you' ? 'You' : firstName(s.person?.name ?? met) || 'Team', text };
  set({ lines: i >= 0 ? s.lines.map((l) => (l.key === key ? line : l)) : [...s.lines, line].slice(-12) });
}

const all = (r: Reply) => r.sentences.map((x) => x.text).join(' ');
/** The words of Fin's reply that can have been heard by now. */
function said(r: Reply, t: number): string {
  const out: string[] = [];
  for (const x of r.sentences) {
    if (x.at < 0 || t < x.at) break;
    const long = x.whole ? x.secs : Math.max(x.secs, x.text.length / CHARS);
    const n = long > 0 ? Math.min(x.words.length, Math.floor(((t - x.at) / long) * x.words.length) + 1) : x.words.length;
    out.push(...x.words.slice(0, n));
    if (n < x.words.length) break;
  }
  return out.join(' ');
}

function tick() {
  const t = sound ? sound.now() : 0, now = Date.now();
  if (reply) {
    const done = reply.whole && t >= next;
    write(`f${reply.id}`, 'fin', done ? all(reply) : said(reply, t));
    if (done) reply = null;
  }
  const talking: Who | null = reply && t < next + 0.25 ? 'fin' : now < teamUntil ? 'team' : now < youUntil && !s.muted ? 'you' : null;
  if (talking !== s.talking) set({ talking });
  if (s.phase === 'over') return;
  if (s.lost) {
    if (now - lostAt > COME_BACK) finish({ reason: 'dropped', ref: s.ref, said: s.lines.some((l) => l.who !== 'fin') });
    else if (!ws && now - trying > 1500) connect(run, { resume: s.ref });
    else if (ws && now - trying > 6000) dropped(ws);
  } else if (s.phase === 'live') {
    if (now - lastBeat > 3000) { lastBeat = now; send({ type: 'ping' }); }
    if (now - lastWord > SILENT && ws) dropped(ws);
  }
}

// ---------------------------------------------------------------- the sound

function heardMic(bytes: Uint8Array<ArrayBuffer>, loud: number) {
  if (s.phase !== 'live' || s.lost || s.muted || s.held) return;
  if (ws?.readyState === 1) ws.send(bytes);
  floor = Math.min(0.05, loud < floor ? loud * 0.3 + floor * 0.7 : floor * 1.01 + 0.00002);
  // only a hint for the screen, quicker than the words: while Fin speaks, the microphone also hears Fin
  if (loud > Math.max(0.035, floor * 4) && !reply) youUntil = Math.max(youUntil, Date.now() + 400);
}

function play(bytes: Uint8Array) {
  if (!sound || s.held) return;
  const t = sound.now(), secs = bytes.length / DOWN;
  if (s.person?.state === 'joined') {
    if (next - t > LATE) return;
    const at = next > t ? next : t + LEAD;
    if (sound.play(bytes, at) > 0.03) teamUntil = Date.now() + (at - t + secs + 0.3) * 1000;
    next = at + secs;
    return;
  }
  const at = next > t ? next : t + LEAD, x = reply?.sentences.at(-1);
  sound.play(bytes, at);
  if (x) { if (x.at < 0) x.at = at; x.secs += secs; }
  next = at + secs;
}

function hush() { sound?.clear(); next = 0; reply = null; }

function held(on: boolean) {
  if (s.phase !== 'live' && s.phase !== 'connecting') return;
  if (on) hush();
  set({ held: on });
  if (!s.muted) send({ type: 'mute', on });
}

// ---------------------------------------------------------------- the connection

type Message =
  | { type: 'ready'; ref: string; lang: Lang; resumed: boolean } | { type: 'say'; id: number; text: string; silent: boolean } | { type: 'said'; id: number }
  | { type: 'clear'; id: number; heard: string } | { type: 'you' | 'team'; id: number; text: string; done: boolean } | ({ type: 'order' } & Card)
  | { type: 'person'; state: string; name: string; ini?: string; secs?: number } | { type: 'end'; reason: string; ref: string; said: boolean } | { type: 'error'; code: string; text: string };

function heard(m: Message) {
  const t = sound?.now() ?? 0;
  switch (m.type) {
    case 'ready':
      set({ phase: 'live', ref: m.ref, lang: m.lang, lost: false, since: s.since || Date.now(), person: null }); // who is on the call is said next
      if (s.muted || s.held) send({ type: 'mute', on: true });
      break;
    case 'say': {
      const before = reply?.sentences.at(-1);
      if (before) before.whole = true;
      if (reply?.id !== m.id) { if (reply) write(`f${reply.id}`, 'fin', all(reply)); reply = { id: m.id, sentences: [], whole: false }; }
      const x: Sentence = { text: m.text, words: m.text.split(/\s+/).filter(Boolean), at: -1, secs: 0, whole: false };
      if (m.silent) { // the voice failed: this one can only be read, so it stays as long as it would take to say
        x.at = Math.max(next, t + LEAD); x.secs = m.text.length / CHARS; x.whole = true; next = x.at + x.secs;
      }
      reply.sentences.push(x);
      break;
    }
    case 'said':
      if (reply?.id === m.id) { reply.whole = true; const x = reply.sentences.at(-1); if (x) x.whole = true; }
      break;
    case 'clear': {
      const full = reply?.id === m.id ? all(reply) : '';
      hush();
      if (full) write(`f${m.id}`, 'fin', m.heard && m.heard.length < full.length ? m.heard.replace(/[\s,;:.]+$/, '') + '…' : m.heard);
      break;
    }
    case 'you':
    case 'team':
      write(m.type[0]! + m.id, m.type, m.text);
      if (m.type === 'you') youUntil = m.done ? 0 : Date.now() + 1500;
      break;
    case 'order': set({ card: { fields: m.fields, n: m.n, full: m.full } }); break;
    case 'person': {
      const now = Date.now();
      if (m.state === 'joined') {
        hush();
        set({ person: { state: 'joined', name: m.name, ini: m.ini ?? '', from: met === m.name ? 0 : now, until: now } }); // back after a lost connection: not news
        met = m.name;
      }
      else if (m.state === 'ringing') set({ person: { state: 'ringing', name: m.name, ini: '', from: now, until: now + (m.secs ?? 60) * 1000 } });
      else set({ person: null }); // nobody, away, stayed, left: Fin is back and says so
      break;
    }
    case 'end': finish(m); break;
    case 'error':
      if (s.phase === 'connecting') fail(m.code, m.text);
      else finish({ reason: 'dropped', ref: s.ref, said: s.lines.some((l) => l.who !== 'fin') });
  }
}

function connect(mine: number, how: { about?: string; answer?: string; resume?: string }) {
  trying = Date.now();
  const w = new WebSocket(SOCKET + '/api/app/call');
  w.binaryType = 'arraybuffer';
  ws = w;
  w.onopen = () => w.send(JSON.stringify({ type: 'start', token: getToken(), lang: s.lang, ...how }));
  w.onmessage = ({ data }: { data: unknown }) => {
    if (mine !== run || ws !== w) return;
    lastWord = Date.now();
    if (data instanceof ArrayBuffer) play(new Uint8Array(data));
    else if (typeof data === 'string' && data[0] === '{') heard(JSON.parse(data) as Message);
  };
  w.onerror = () => {};     // a close always follows
  w.onclose = () => { if (mine === run) dropped(w); };
}

function dropped(w: WebSocket) {
  if (ws !== w) return;
  ws = null;
  w.onclose = null;
  try { w.close(); } catch { /* it never opened */ }
  if (s.phase === 'connecting') fail('down', 'The call could not be connected. Check your internet and try again.');
  else if (s.phase === 'live') {
    if (!s.lost) { lostAt = Date.now(); hush(); youUntil = teamUntil = 0; set({ lost: true, talking: null }); }
  }
}

function hangUp() {
  run++;
  clearInterval(clock);
  const w = ws, x = sound;
  ws = sound = reply = goodbye = null;
  if (w) { w.onclose = null; try { w.close(); } catch { /* it never opened */ } }
  void x?.close();
}

/** It did not start; the call screen says why. */
function fail(code: string, text: string) {
  hangUp();
  set({ ...QUIET, lang: s.lang, speaker: s.speaker, trouble: { code, text } });
  if (code === 'signin') void refreshMe().catch(() => {});     // finds out the same way and shows the sign-in
}

/** The call is over. When Fin hangs up, the goodbye is still played to its end. */
function finish(end: End) {
  if (s.phase === 'over' || goodbye) return;
  const w = ws;
  ws = null;
  if (w) { w.onclose = null; setTimeout(() => { try { w.close(); } catch { /* closed already */ } }, 300); }
  const rest = end.reason === 'fin' && reply && sound ? Math.max(0, next - sound.now()) : 0;
  const mine = run;
  const last = () => {
    if (mine !== run) return;
    hangUp();
    set({ phase: 'over', talking: null, person: null, lost: false, held: false, end });
    stale('/home', '/calls', '/orders', '/callbacks');
  };
  if (!rest) { last(); return; }
  goodbye = last;
  setTimeout(last, Math.min(20, rest + 0.3) * 1000);
}

// ---------------------------------------------------------------- what the screens do

export async function startCall(how: Start) {
  if (s.phase === 'connecting' || s.phase === 'live') return;
  const mine = ++run;
  reply = null; next = teamUntil = youUntil = 0; floor = 0.01; met = ''; lastWord = lastBeat = Date.now();
  set({ ...QUIET, phase: 'connecting', lang: how.lang, captions: how.captions, team: !!how.answer, speaker: s.speaker });
  if ((await askForMic()) !== 'yes') { if (mine === run) fail('mic', 'Fin cannot hear you yet. Allow the microphone for DeepWork, or type to Fin instead.'); return; }
  if (mine !== run) return;
  try {
    const x = await openSound({ mic: heardMic, held, mute, stop: endCall }, s.speaker, how.answer ? 'On a call with DeepWork' : 'On a call with Fin');
    if (mine !== run) { void x.close(); return; }
    sound = x;
  } catch {
    if (mine === run) fail('sound', 'The microphone could not be started. Close other apps that use it and try again.');
    return;
  }
  clock = setInterval(tick, 100);
  connect(mine, { about: how.about, answer: how.answer });
  setTimeout(() => { if (mine === run && s.phase === 'connecting') fail('down', 'The call could not be connected. Check your internet and try again.'); }, CONNECT);
}

export function endCall() {
  if (s.phase === 'connecting') { hangUp(); set({ ...QUIET, lang: s.lang, speaker: s.speaker }); return; }
  if (s.phase !== 'live') return;
  if (goodbye) { goodbye(); return; }
  const mine = run;
  hush();
  send({ type: 'end' });
  // the server saves the order before it says goodbye; without a connection there is nobody to wait for
  const alone = () => { if (mine === run && s.phase === 'live') finish({ reason: 'you', ref: s.ref, said: s.lines.some((l) => l.who !== 'fin') }); };
  if (s.lost) alone(); else setTimeout(alone, 2500);
}

/** The end has been seen (or the reason it did not start). */
export function clearCall() { if (s.phase === 'over' || s.phase === 'off') set({ ...QUIET, lang: s.lang, speaker: s.speaker }); }

export function mute(on: boolean) {
  if (s.muted === on) return;
  sound?.mute(on);
  set({ muted: on });
  if (!s.held) send({ type: 'mute', on });
}

export async function speaker(on: boolean) { if (sound && (await sound.speaker(on))) set({ speaker: on }); }
export const captions = (on: boolean) => set({ captions: on });
export const askPerson = () => send({ type: 'person' });
export const stayWithFin = () => send({ type: 'stay' });
