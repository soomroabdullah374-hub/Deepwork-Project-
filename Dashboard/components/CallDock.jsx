'use client';
/*
 * In the corner of every screen: callers in the app who ask for a person right now, and the call you are on (or listening to).
 * It is not in the design file; it uses the look of the Live calls screen. The calls themselves are in lib/calls.js.
 */
import React from 'react';
import { usePathname } from 'next/navigation';
import { calls, dismiss, hangUp, join, leave, loudness, mute, stopCalls, useCalls } from '@/lib/calls';

const CSS = `
.cdk{position:fixed;right:20px;bottom:20px;z-index:900;width:360px;max-width:calc(100vw - 24px);display:flex;flex-direction:column;gap:12px;font-family:Inter,Arial,sans-serif;color:#FAF9F5}
.cdk button{font-family:inherit;display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;padding:0 14px;border-radius:10px;font-size:14px;font-weight:600;cursor:pointer}
.cdk button:focus-visible{outline:3px solid #F1B49C;outline-offset:2px}
.cdk .main{flex:1;border:0;background:#D97757;color:#1C1B19;font-weight:700}
.cdk .line{flex:1;border:1px solid #4A4945;background:transparent;color:#FAF9F5}
.cdk .line[aria-pressed=true]{background:#FAF9F5;color:#141413;border-color:#FAF9F5}
.cdk .stop{flex:1;border:0;background:#C2412D;color:#FFFFFF;font-weight:700}
@keyframes cdkIn{from{opacity:0;transform:translateY(14px) scale(.98)}to{opacity:1;transform:none}}
@keyframes cdkRing{0%{box-shadow:0 0 0 0 rgba(217,119,87,.55)}100%{box-shadow:0 0 0 12px rgba(217,119,87,0)}}
@media (max-width:640px){.cdk{left:12px;right:12px;bottom:84px;width:auto}}
@media (prefers-reduced-motion:reduce){.cdk *{animation:none!important;transition:none!important}}`;

const card = { background: '#1C1B19', borderRadius: 20, padding: 18, display: 'flex', flexDirection: 'column', gap: 14, boxShadow: '0 22px 44px rgba(28,27,25,.34)',
  animation: 'cdkIn .4s cubic-bezier(.2,.8,.2,1) both', overflow: 'hidden', position: 'relative' };
const ini = (name) => String(name || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const mm = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const left = (until) => Math.max(0, Math.ceil((until - Date.now()) / 1000));

const PHONE = 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7';
const MIC = 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3';
const NO_MIC = 'M2 2l20 20M9 9v3a3 3 0 0 0 5.1 2.1M15 9.3V5a3 3 0 0 0-5.9-.7M17 17a7 7 0 0 1-12-5v-2M19 10v2a7 7 0 0 1-.1 1.2M12 19v3';
const EARS = 'M3 18v-6a9 9 0 0 1 18 0v6M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z';
const Icon = ({ d }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const Who = ({ name, sub, time, ring, id }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
    <span aria-hidden="true" style={{ width: 44, height: 44, flex: 'none', borderRadius: 14, background: '#2F2E2A', color: '#F1B49C', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700,
      animation: ring ? 'cdkRing 1.6s ease-out infinite' : 'none' }}>{ini(name)}</span>
    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
      <b id={id} style={{ fontSize: 16, fontWeight: 600 }}>{name}</b>
      <span role="status" style={{ fontSize: 13, lineHeight: '18px', color: '#A8A69D' }}>{sub}</span>
    </span>
    {time ? <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 18, color: '#F1B49C' }}>{time}</span> : null}
  </div>
);

/** The last three seconds of the call: blue for the caller, orange for Fin or a colleague, light for you. */
function Wave() {
  const [bars, setBars] = React.useState(() => Array(36).fill([0, 0]));
  React.useEffect(() => {
    const t = setInterval(() => {
      const l = loudness();
      const who = l.indexOf(Math.max(...l));
      setBars((b) => [...b.slice(1), [who, Math.min(1, l[who] * 2.4)]]);
    }, 80);
    return () => clearInterval(t);
  }, []);
  return (
    <div aria-hidden="true" style={{ display: 'flex', alignItems: 'center', gap: 3, height: 40 }}>
      {bars.map(([who, v], i) => <span key={i} style={{ flex: 1, height: Math.round(4 + v * 36), borderRadius: 2, background: ['#9FC1E3', '#D97757', '#F1B49C'][who], opacity: v ? 0.95 : 0.35 }} />)}
    </div>
  );
}

function Waiting({ c, may }) {
  const s = left(c.until);
  if (!s) return null;
  return (
    <section style={card} aria-labelledby={'cdk-' + c.ref}>
      <Who id={'cdk-' + c.ref} name={c.name} ring time={mm(s)} sub={(c.why && c.why !== 'Asked for a person' ? c.why : 'Asks for a person') + (c.topic ? ' · ' + c.topic : '')} />
      <div style={{ display: 'flex', gap: 8 }}>
        {may ? <button type="button" className="main" onClick={() => join({ ref: c.ref, name: c.name, talk: true })}><Icon d={PHONE} />Answer</button> : null}
        <button type="button" className="line" onClick={() => join({ ref: c.ref, name: c.name, talk: false })}><Icon d={EARS} />Listen first</button>
      </div>
      <span aria-hidden="true" style={{ position: 'absolute', left: 0, bottom: 0, height: 3, width: Math.min(100, s / 75 * 100) + '%', background: '#D97757', transition: 'width 1s linear' }} />
    </section>
  );
}

/** The call as a small bar, when the card is in the way of what you are looking up. */
function Small({ c, more }) {
  return (
    <section aria-label="Your call" style={{ ...card, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, borderRadius: 16, alignSelf: 'flex-end' }}>
      <button type="button" className="line" onClick={more} aria-label="Show the whole call card" style={{ border: 0, padding: '0 8px', gap: 10 }}>
        <b style={{ fontWeight: 600 }}>{String(c.name || '').split(' ')[0]}</b>
        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 14, color: '#F1B49C' }}>{c.since ? mm((Date.now() - c.since) / 1000) : ''}</span>
      </button>
      {c.talk ? <button type="button" className="line" aria-pressed={c.muted} aria-label={c.muted ? 'Unmute' : 'Mute'} onClick={() => mute(!c.muted)} style={{ flex: 'none' }}><Icon d={c.muted ? NO_MIC : MIC} /></button> : null}
      <button type="button" className={c.talk ? 'stop' : 'line'} onClick={c.talk ? hangUp : leave} style={{ flex: 'none' }}>{c.talk ? 'End' : 'Stop'}</button>
    </section>
  );
}

function Call({ c, may }) {
  const [small, setSmall] = React.useState(false);
  const who = String(c.name || '').split(' ')[0] || 'them';
  const rings = c.state === 'ringing';
  const sub = c.state === 'ended' ? c.text
    : rings ? (c.rings ? 'Ringing in the app, ' + left(c.until) + ' s' : 'Notifications are off on ' + who + "'s phone, so it only rings when they open the app. " + left(c.until) + ' s')
      : c.state === 'on' ? (c.talk ? (c.muted ? 'You are muted' : 'You are talking') : 'You are listening. They can not hear you.')
        : c.state === 'back' ? 'The connection dropped. Coming back…' : 'Connecting…';
  if (small && c.state === 'on') return <Small c={c} more={() => setSmall(false)} />;
  return (
    <section style={card} aria-label="Your call">
      {c.state === 'on' ? <button type="button" aria-label="Make the call card smaller" onClick={() => setSmall(true)} style={{ position: 'absolute', top: 6, right: 8, width: 26, height: 22, padding: 0, border: 0, background: 'none', color: '#A8A69D' }}><Icon d="M6 12h12" /></button> : null}
      <Who name={c.name} sub={sub} ring={rings || c.state === 'on'} time={c.state === 'on' && c.since ? mm((Date.now() - c.since) / 1000) : ''} />
      {c.state === 'on' ? <Wave /> : null}
      {c.state === 'ended' ? <button type="button" className="line" onClick={dismiss} style={{ flex: 'none' }}>Close</button> : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {c.talk ? <button type="button" className="line" aria-pressed={c.muted} onClick={() => mute(!c.muted)}><Icon d={c.muted ? NO_MIC : MIC} />{c.muted ? 'Unmute' : 'Mute'}</button> : null}
          {c.talk && c.fin ? <button type="button" className="line" onClick={leave}>Back to Fin</button> : null}
          {!c.talk && may && c.fin ? <button type="button" className="main" onClick={() => join({ ref: c.ref, name: c.name, talk: true })}><Icon d={PHONE} />Take over</button> : null}
          {c.talk ? <button type="button" className="stop" onClick={hangUp}>{rings ? 'Cancel' : 'End call'}</button>
            : <button type="button" className="line" onClick={leave}>Stop listening</button>}
        </div>
      )}
    </section>
  );
}

/** Two soft tones every three seconds, the tab's title and, if they are allowed, a notification: someone waits a minute at most. */
function useRinging(list) {
  const sound = React.useRef(null);
  const told = React.useRef(new Set());
  React.useEffect(() => {
    // browsers let a page make a sound only after a click or a key on it
    const wake = () => { if (!sound.current && window.AudioContext) sound.current = new AudioContext(); };
    window.addEventListener('pointerdown', wake, { once: true });
    window.addEventListener('keydown', wake, { once: true });
    return () => { window.removeEventListener('pointerdown', wake); window.removeEventListener('keydown', wake); };
  }, []);
  const name = list.length ? list[0].name : '';
  React.useEffect(() => {
    for (const c of list) {
      if (told.current.has(c.ref + c.until)) continue;
      told.current.add(c.ref + c.until);
      if (document.visibilityState !== 'visible' && window.Notification && Notification.permission === 'granted') {
        const n = new Notification(c.name + ' asks for a person', { body: c.topic || 'They are waiting on a call in the app.', tag: c.ref });
        n.onclick = () => { window.focus(); n.close(); };
      }
    }
  }, [list]);
  React.useEffect(() => {
    if (!name) return undefined;
    const title = document.title;
    let n = 0;
    const ding = () => {
      if (n++ % 2 === 0) document.title = '● ' + name.split(' ')[0] + ' asks for a person'; else document.title = title;
      const ctx = sound.current;
      if (!ctx || ctx.state !== 'running' || n % 2 === 0) return;
      [[659, 0], [880, 0.22]].forEach(([hz, at]) => {
        const o = new OscillatorNode(ctx, { frequency: hz });
        const g = new GainNode(ctx, { gain: 0 });
        const t = ctx.currentTime + at;
        g.gain.linearRampToValueAtTime(0.16, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
        o.connect(g).connect(ctx.destination);
        o.start(t);
        o.stop(t + 1);
      });
    };
    ding();
    const timer = setInterval(ding, 1500);
    return () => { clearInterval(timer); document.title = title; };
  }, [name]);
}

export default function CallDock() {
  const s = useCalls();
  const here = usePathname();
  const [, tick] = React.useState(0);
  const waiting = s.waiting.filter((c) => !(s.call && s.call.ref === c.ref));
  const some = waiting.length > 0 || !!s.call;
  React.useEffect(() => {
    if (!some) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [some]);
  React.useEffect(() => { if (here === '/login' && calls().role) stopCalls(); }, [here]);
  const may = s.role !== 'Viewer';
  useRinging(React.useMemo(() => (s.call && s.call.talk && s.call.state !== 'ended' ? [] : s.waiting), [s.waiting, s.call]));
  if (!some) return null;
  return (
    <div className="cdk" aria-live="assertive">
      <style>{CSS}</style>
      {waiting.map((c) => <Waiting key={c.ref} c={c} may={may} />)}
      {s.call ? <Call c={s.call} may={may} /> : null}
    </div>
  );
}
