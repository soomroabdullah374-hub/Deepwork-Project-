'use client';
/*
 * Calls of the phone app, in the browser: follow a call, take it over from Fin, or call a customer in the app. The sound goes
 * straight between this browser and the API; a ticket from the dashboard's proxy lets it in. All of it lives here, outside the
 * screens, so a call goes on while you look something up on another screen. components/CallDock.jsx shows it.
 */
import React from 'react';
import { api, toast } from './client';

const NOTHING = { waiting: [], call: null, role: '' };
let state = NOTHING;
const listeners = new Set();

function set(patch) {
  state = { ...state, ...patch };
  listeners.forEach((f) => f());
}

/** { waiting: callers who asked for a person, call: the one you are on or listening to, role: yours }. */
export const calls = () => state;
export function onCalls(f) { listeners.add(f); return () => listeners.delete(f); }
export function useCalls() { return React.useSyncExternalStore(onCalls, calls, () => NOTHING); }

// ---------------------------------------------------------------- a call

let line = null;                    // the connection behind state.call
let loud = [0, 0, 0];               // how loud the caller, Fin (or a colleague) and you are right now; not part of the state, it changes all the time
export const loudness = () => loud;
const KEPT = 'dw_call';             // the call you are on, so that reloading the page does not end it
const first = (name) => String(name || '').split(' ')[0] || 'They';

function show(me, patch) {
  if (line === me && state.call) set({ call: { ...state.call, ...patch } });
}

/** The microphone, or an error that says what to do. */
async function microphone() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('This browser can not use the microphone here. Open the dashboard over https in Chrome, Edge, Safari or Firefox.');
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  } catch (e) {
    throw new Error(e.name === 'NotFoundError' ? 'No microphone was found. Connect one and try again.'
      : e.name === 'NotAllowedError' ? 'The microphone is blocked. Allow it for this site in your browser, then try again.'
        : 'The microphone could not be used. Close other apps that use it and try again.');
  }
}

const release = (stream) => stream && stream.getTracks().forEach((t) => t.stop());

function busyTalking() {
  if (!state.call || !state.call.talk || state.call.state === 'ended') return false;
  toast(null, 'You are on a call with ' + first(state.call.name) + '. End it first.', true);
  return true;
}

/**
 * Call a customer in the app. The microphone comes first, so their phone never rings for nothing; then request() makes the API
 * ring them, and the browser joins. Returns what request() returned, or null when it did not work (the reason was shown).
 */
export async function callInApp(name, request) {
  if (busyTalking()) return null;
  let stream;
  try {
    stream = await microphone();
    const out = await request();
    if (out && out.app) join({ ref: out.app.ref, name, talk: true, rings: out.app.on || out.app.rings, stream });
    else release(stream);
    return out;
  } catch (e) {
    release(stream);
    toast(null, e.message, true);
    return null;
  }
}

/** Follow a call (talk: false: nobody hears you), or take it over from Fin (talk: true). */
export async function join({ ref, name, talk, rings = true, stream = null, since = 0 }) {
  if (state.call && state.call.ref === ref && state.call.talk === talk && state.call.state !== 'ended') { release(stream); return; }
  if (busyTalking()) { release(stream); return; }
  close();
  const me = line = { ref, talk, stream, tries: 0 };
  set({ call: { ref, name, talk, rings, state: 'connecting', fin: true, muted: false, since, until: 0, text: '' } });
  try {
    if (talk && !me.stream) me.stream = await microphone();
    me.sound = new AudioContext({ latencyHint: 'interactive' });
    await me.sound.audioWorklet.addModule('/call-audio.js');
    await me.sound.resume();
    if (line !== me) { stop(me); return; }
    me.voices = new AudioWorkletNode(me.sound, 'call-voices', { numberOfInputs: 0, outputChannelCount: [2] });
    me.voices.connect(me.sound.destination);
    me.voices.port.onmessage = ({ data }) => { loud = [data.loud[0], data.loud[1], me.loud || 0]; };
    if (talk) {
      const from = me.sound.createMediaStreamSource(me.stream);
      // nothing above what 24,000 samples a second can hold
      const [low, lower] = [0, 1].map(() => new BiquadFilterNode(me.sound, { type: 'lowpass', frequency: 10500, Q: 0.7 }));
      me.mic = new AudioWorkletNode(me.sound, 'call-mic', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
      from.connect(low).connect(lower).connect(me.mic);
      me.mic.port.onmessage = ({ data }) => {
        me.loud = data.loud;
        if (me.together && me.ws && me.ws.readyState === 1 && me.ws.bufferedAmount < 48000) me.ws.send(data.sound);
      };
    }
    await connect(me);
  } catch (e) {
    if (line !== me) { stop(me); return; }
    close();
    toast(null, e.message || 'The call could not be opened. Try again.', true);
  }
}

async function connect(me) {
  const ticket = await api('POST', '/live/' + encodeURIComponent(me.ref) + '/ticket', { talk: me.talk });
  if (line !== me) return;
  const ws = me.ws = new WebSocket(ticket.url);
  ws.binaryType = 'arraybuffer';
  me.over = me.together = false;
  ws.onopen = () => ws.send(JSON.stringify({ ticket: ticket.ticket }));
  ws.onmessage = ({ data }) => {
    if (line !== me || me.ws !== ws) return;
    if (typeof data !== 'string') {
      const bytes = new Uint8Array(data);
      me.voices.port.postMessage({ who: bytes[0], bytes: bytes.subarray(1) });
      return;
    }
    const m = JSON.parse(data);
    if (m.type === 'on') {
      me.tries = 0;
      show(me, { name: m.caller, fin: m.fin, state: m.ringing ? 'ringing' : me.talk ? 'connecting' : 'on', until: Date.now() + m.ringing * 1000,
        since: state.call.since || (me.talk ? 0 : Date.now()) });
    } else if (m.type === 'together') {
      me.together = true;
      show(me, { state: 'on', since: state.call.since || Date.now() });
      keep();
    } else if (m.type === 'clear') me.voices.port.postMessage({ clear: true });
    else if (m.type === 'end') ended(me, endText(me, m.reason));
    else if (m.type === 'error') ended(me, m.text);
  };
  ws.onclose = () => { if (line === me && me.ws === ws && !me.over) again(me); };
}

/** The connection dropped: the call waits a few seconds for us. */
function again(me) {
  me.together = false;
  const wait = [200, 600, 1200, 2500, 4000][me.tries++];
  if (wait === undefined || state.call.state === 'connecting') { ended(me, 'The connection to the call was lost.'); return; }
  show(me, { state: 'back' });
  setTimeout(async () => {
    if (line !== me) return;
    try { await connect(me); } catch (e) {
      if (e.status) ended(me, e.message);       // the call is over, or someone else is on it
      else again(me);
    }
  }, wait);
}

function endText(me, reason) {
  const who = first(state.call.name);
  return { missed: 'No answer. ' + who + ' can see in the app that you tried.', declined: who + ' declined the call.', you: who + ' hung up.',
    team: me.talk ? 'You ended the call.' : 'The team ended the call.', fin: 'Fin and ' + who + ' said goodbye.', dropped: who + "'s connection was lost.",
    elsewhere: who + ' started a new call.', restart: 'The server restarted, which ended the call.' }[reason] || 'The call has ended.';
}

function ended(me, text) {
  if (line !== me) return;
  me.over = true;
  stop(me);
  line = null;
  forget();
  const call = { ...state.call, state: 'ended', text };
  set({ call });
  setTimeout(() => { if (state.call === call) set({ call: null }); }, 7000);
}

function stop(me) {
  loud = [0, 0, 0];
  release(me.stream);
  if (me.ws && me.ws.readyState < 2) me.ws.close();
  if (me.sound && me.sound.state !== 'closed') me.sound.close();
}

function close() {
  const me = line;
  line = null;
  forget();
  if (me) stop(me);
  if (state.call) set({ call: null });
}

/** Off the call: a listener simply leaves; after talking, Fin takes the call back. */
export function leave() {
  if (line && line.talk && line.ws && line.ws.readyState === 1) line.ws.send('{"type":"left"}');
  close();
}

/** Hang up, for everyone on the call. */
export function hangUp() {
  if (line && line.ws && line.ws.readyState === 1) line.ws.send('{"type":"end"}');
  close();
}

export function mute(on) {
  if (!line || !line.mic) return;
  line.mic.port.postMessage({ on: !on });
  show(line, { muted: on });
}

export function dismiss() {
  if (state.call && state.call.state === 'ended') set({ call: null });
}

// ---------------------------------------------------------------- reloading the page

let keeping;

function keep() {
  clearInterval(keeping);
  const save = () => {
    const c = state.call;
    if (c && c.talk && c.state !== 'ended') try { sessionStorage.setItem(KEPT, JSON.stringify({ ref: c.ref, name: c.name, since: c.since, at: Date.now() })); } catch (e) { /* private window */ }
  };
  save();
  keeping = setInterval(save, 1500);
  window.addEventListener('pagehide', save);
  window.addEventListener('beforeunload', ask);
}

function forget() {
  clearInterval(keeping);
  window.removeEventListener('beforeunload', ask);
  try { sessionStorage.removeItem(KEPT); } catch (e) { /* private window */ }
}

/** "Leave this page?": the caller would hear nothing for a moment. */
function ask(e) { e.preventDefault(); }

function comeBack() {
  let c = null;
  try { c = JSON.parse(sessionStorage.getItem(KEPT)); } catch (e) { /* nothing kept */ }
  if (c && Date.now() - c.at < 9000) join({ ref: c.ref, name: c.name, talk: true, since: c.since });
}

// ---------------------------------------------------------------- who is waiting for a person

let alerts = null;

/** An open dashboard hears at once when a caller in the app asks for a person. Called by every screen; the first one connects. */
export function watchCalls(nav) {
  const role = (nav.user && nav.user.role) || '';
  if (role !== state.role) set({ role });
  if (alerts) return;
  alerts = { ws: null, tries: 0, open: false };
  waitingAre(nav.asking);
  listen(alerts);
  comeBack();
}

/** On the sign-in page. */
export function stopCalls() {
  if (line) leave();
  if (alerts && alerts.ws) alerts.ws.close();
  alerts = null;
  if (state !== NOTHING) set(NOTHING);
}

async function listen(me) {
  const later = () => { if (alerts === me) setTimeout(() => { if (alerts === me) listen(me); }, [1000, 3000, 8000, 20000][Math.min(3, me.tries++)]); };
  let ticket;
  try { ticket = await api('POST', '/live/alerts'); } catch (e) { later(); return; }
  if (alerts !== me) return;
  const ws = me.ws = new WebSocket(ticket.url);
  ws.onopen = () => ws.send(JSON.stringify({ ticket: ticket.ticket }));
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (alerts !== me || m.type !== 'waiting') return;
    me.open = true;
    me.tries = 0;
    waitingAre(m.calls);
  };
  ws.onclose = () => { me.open = false; later(); };
}

function waitingAre(list) {
  const t = Date.now();
  set({ waiting: (list || []).map((c) => ({ ...c, until: t + c.secs * 1000 })) });
}

if (typeof window !== 'undefined') {
  // without that connection, the counts every screen refreshes now and then have the list too
  window.addEventListener('dw:nav', (e) => { if (alerts && !alerts.open && e.detail) waitingAre(e.detail.asking); });
}
