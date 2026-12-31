'use client';
/* eslint-disable */
// Generated from the DeepWork design file DashLive.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcLink, DcStyle, dcDir, dcInterp, dcList, dcStyle, dcText, dcWord } from '../lib/dc';
import { calls as onCall, join, leave, onCalls } from '../lib/calls';
import { api, attachData, toast } from '../lib/client';
import DashNav from './DashNav';
import DashTop from './DashTop';

export const DESIGN_PROPS = {"$preview":{"width":1440,"height":1220}};

// ---- logic (from the design) ----
const LINES = 5;
class Component extends DCLogic {
  constructor(p) {
    super(p);
    const calls = (p.data && p.data.calls) || [];
    this.state = { secs: 0, tick: 0, sel: calls.length ? calls[0].id : null, listen: null, taken: null, taking: null, wh: {}, wq: '' };
    this.seen = {};
    this.base = 0;
  }
  componentDidMount() {
    this.clock = setInterval(() => this.setState({ secs: this.state.secs + 1 }), 1000);
    this.words = setInterval(() => this.setState({ tick: this.state.tick + 1 }), 220);
    attachData(this, 'live');
    this.poll(3000);
    // calls in the app are heard and answered in this browser (lib/calls.js): fresh words at once when that changes
    this.offCalls = onCalls(() => { const c = onCall().call; const key = c ? c.ref + c.state + c.talk : ''; if (key !== this.callKey) { this.callKey = key; if (this.reload) this.reload(); } this.setState({}); });
    if (typeof Notification !== 'undefined') this.setState({ alerts: Notification.permission });
  }
  componentWillUnmount() { clearInterval(this.clock); clearInterval(this.words); if (this.offCalls) this.offCalls(); if (this.stopData) this.stopData(); }
  renderVals() {
    const S = this.state, s = S.secs;
    const mm = (x) => Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0');
    const stages = ['Greeting', 'Questions', 'Order', 'Read-back', 'Done'];
    const D = S.api || this.props.data || {};
    // the clock runs on between refreshes: call times are as of the last refresh
    if (S.api && S.api !== this.lastApi) { this.lastApi = S.api; this.base = s; }
    const elapsed = s - this.base;
    const calls = D.calls || [];
    const c = calls.find((x) => x.id === S.sel) || calls[0] || null;
    const script = c ? c.script : [];
    const li = script.length - 1;
    // the newest line appears word by word, at about the pace of speech
    const key = c ? c.id + ':' + li : '';
    if (c && li >= 0 && this.seen[key] === undefined) this.seen[key] = S.tick;
    const shown = c && li >= 0 ? S.tick - this.seen[key] : 0;
    const from = Math.max(0, li - 3);
    const lines = script.slice(from, li + 1).map(([speaker, text], k) => { const idx = from + k; const cur = idx === li; const ws = String(text).split(' '); const fin = speaker === 'Fin'; const team = !fin && speaker !== 'Caller'; const wi = cur ? Math.min(ws.length, shown) : ws.length;
      return { speaker, dir: dcDir(String(text)), ini: fin ? 'F' : team ? speaker.slice(0, 1) : c.ini,
        style: 'display:flex;gap:12px;align-items:flex-start;transition:opacity .3s;opacity:' + (cur ? 1 : idx === li - 1 ? 0.75 : 0.45),
        av: 'width:30px;height:30px;flex:none;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;background:' + (fin ? '#D97757' : team ? '#9FC1E3' : '#2F2E2A') + ';color:' + (fin || team ? '#1C1B19' : '#C9DAEA'),
        who: 'font-size:11px;font-weight:700;color:' + (fin ? '#F1B49C' : '#9FC1E3'),
        words: ws.map((t, j) => ({ t, s: cur ? (j < wi ? 'animation:lvWord .3s ease-out both' : 'display:none') : '' })),
        caret: cur && wi < ws.length ? 'display:inline-block;width:2px;height:17px;margin-left:1px;vertical-align:-2px;background:#F1B49C;animation:lvCaret .8s steps(1) infinite' : 'display:none' }; });
    const at = c ? Math.min(4, Math.max(0, c.stage)) : 0;
    const freeLines = [];
    for (let n = calls.length + 1, k = 0; n <= LINES; n++, k++) freeLines.push({ n, who: 'Free', sub: n === LINES ? 'Backup line' : (D.free || [])[k] || 'Ready for a call' });
    const rail = calls.map((x) => ({ id: x.id, n: x.line, busy: true, who: x.caller, sub: x.sub, time: mm(x.secs + elapsed) })).concat(freeLines)
      .map((r, ri) => { const on = !!c && r.id === c.id;
      return { n: r.n, busy: !!r.busy, who: r.who, sub: r.sub, time: r.time || '', sel: String(on), pick: () => { if (r.id) this.setState({ sel: r.id }); },
        style: 'display:flex;flex-direction:column;gap:5px;width:100%;padding:12px;border-radius:14px;text-align:left;cursor:' + (r.busy ? 'pointer' : 'default') + ';border:1px solid ' + (on ? '#D97757' : r.busy ? '#EBD3C7' : '#E8E6DC') + ';background:' + (on ? '#FBF1EC' : r.busy ? '#FFFFFF' : '#FBFAF7') + ';box-shadow:' + (on ? 'inset 3px 0 0 #D97757' : 'none') + ';opacity:' + (r.busy ? 1 : 0.75),
        led: 'width:8px;height:8px;border-radius:50%;background:' + (r.busy ? '#D97757;animation:lvRing 1.6s ease-out infinite' : '#B9CBA0'),
        bars: r.busy ? Array.from({ length: 20 }, (_, k) => 'flex:1;height:100%;border-radius:2px;background:#E8926F;transform-origin:center;animation:lvWave ' + (0.6 + ((k * 31 + ri * 9) % 50) / 100).toFixed(2) + 's ease-in-out ' + (((k * 47) % 60) / 100).toFixed(2) + 's infinite') : [] }; });
    const fields = (c ? c.fields : []).map(([k, v], i) => { const done = !!v;
      return { k, v: done ? v : 'Listening…',
        row: 'display:flex;align-items:center;gap:10px;min-height:32px;padding:0 10px;border-radius:10px;transition:background-color .3s;background:' + (done ? '#F6F9F2' : '#FAF9F5'),
        tick: 'width:18px;height:18px;flex:none;border-radius:50%;display:flex;align-items:center;justify-content:center;transition:background-color .3s;background:' + (done ? '#5A6B44' : '#E8E6DC') + ';color:' + (done ? '#FFFFFF' : 'transparent') + ';' + (done ? 'animation:lvTick .4s cubic-bezier(.2,.8,.2,1) both' : ''),
        vStyle: 'flex:1;font-size:13px;font-weight:' + (done ? 600 : 400) + ';color:' + (done ? '#141413' : '#A8A69D') + ';' + (done ? 'animation:lvField .4s cubic-bezier(.2,.8,.2,1) both' : '') }; });
    const mood = c ? Math.max(-1, Math.min(1, Number(c.mood) || 0)) : 0;
    const deg = -90 + (mood + 1) / 2 * 180;
    const id = c ? c.id : null;
    // whispers go to Fin through the API; they show at once and stay once the API has them
    const send = async (t) => {
      if (!id) return;
      const add = (list) => Object.assign({}, this.state.wh, { [id]: list });
      this.setState({ wh: add([...(this.state.wh[id] || []), t]) });
      try { await api('POST', '/live/' + encodeURIComponent(id) + '/whisper', { text: t }); await this.reload(); }
      catch (e) { toast(this, e.message, true); }
      this.setState({ wh: add((this.state.wh[id] || []).filter((x) => x !== t)) });
    };
    const sent = c ? c.whispers || [] : [];
    const whispers = sent.concat((S.wh[id] || []).filter((t) => !sent.includes(t))).slice(-2);
    // a call in the app is followed with its sound, and taken over, right here in the browser; a phone call rings your phone
    const inApp = !!c && c.app && c.here;
    const mine = inApp && onCall().call && onCall().call.ref === id && onCall().call.state !== 'ended' ? onCall().call : null;
    const listening = inApp ? !!mine && !mine.talk : !!id && S.listen === id;
    const taken = !!c && (c.taken || (inApp ? !!mine && mine.talk : S.taken === id));
    const who = c ? String(c.caller).split(' ')[0] : '';
    return {
      rail,
      noCalls: !c, inUse: calls.length + ' of ' + LINES, queued: String(D.waiting || 0),
      // callers who found every line busy and are waiting for Fin to ring them back (services/busy_line.py)
      busyNote: 'If all ' + LINES + ' lines are busy, new callers hear a short message and Fin calls them back within 10 minutes.'
        + (D.waiting > 1 ? ' ' + D.waiting + ' callers are waiting for that call back now.' : D.waiting === 1 ? ' One caller is waiting for that call back now.' : ''),
      idleText: 'Fin answers every call. When one comes in, you can follow it here word by word, whisper a hint to Fin, or take the call yourself.',
      idleTitle: D.phone_line ? 'No one is on the phone right now' : 'No one is on a call right now',
      f: c ? { line: c.line, caller: c.caller, ini: c.ini, topic: c.topic, time: mm(c.secs + elapsed), lines,
        bars: Array.from({ length: 48 }, (_, k) => 'flex:1;height:100%;border-radius:2px;transform-origin:center;background:' + (k % 9 === 0 ? '#F1B49C' : '#D97757') + ';opacity:' + (0.5 + (k % 4) * 0.13).toFixed(2) + ';animation:lvWave ' + (0.55 + ((k * 29) % 60) / 100).toFixed(2) + 's ease-in-out ' + (((k * 41) % 70) / 100).toFixed(2) + 's infinite'),
        steps: stages.map((label, i) => ({ label, style: 'flex:1;display:flex;flex-direction:column;gap:6px;font-size:11px;color:' + (i <= at ? '#FAF9F5' : '#8B897F'), bar: 'height:4px;border-radius:2px;transition:background-color .4s;background:' + (i < at ? '#D97757' : i === at ? '#F1B49C' : 'rgba(250,249,245,.1)') })),
        intents: (c.intents || []).map((t, i) => ({ t, style: 'height:26px;padding:0 10px;border-radius:999px;font-size:12px;font-weight:600;line-height:26px;background:rgba(217,119,87,.14);color:#F1B49C;animation:lvChip .35s cubic-bezier(.2,.8,.2,1) both' })) } : {},
      whispers,
      listeningStr: String(listening), listenLabel: listening ? 'Stop listening' : 'Listen in',
      listenStyle: 'display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 16px;border-radius:10px;font-weight:600;font-size:14px;cursor:pointer;' + (listening ? 'background:#FAF9F5;color:#141413;border:1px solid #FAF9F5' : 'background:transparent;color:#FAF9F5;border:1px solid #4A4945'),
      note: inApp ? (mine && mine.talk ? (mine.state === 'on' ? 'You are talking to ' + who + '. Fin is off the call.' : 'Connecting you to ' + who + '…')
          : c.taken ? c.by + ' is talking to ' + who + '.' : listening ? 'You are listening to the call live. The caller can not hear you.'
          : c.asking ? who + ' asks for a person. ' + Math.max(0, c.asking - elapsed) + ' s left.' : '')
        : taken ? 'Ringing your phone. Fin hands over when you answer.' : S.taking === id ? 'Calling your phone…' : listening ? 'You are following the call live. The caller can not hear you.' : '',
      lead: 'Follow what Fin is saying right now. Listening is silent. ' + (D.phone_line ? 'Taking over rings your phone.' : 'Taking over connects you right here.'),
      place: c && c.app ? 'In the app' : c ? 'Line ' + c.line : '',
      canAlert: S.alerts === 'default', alertMe: () => Notification.requestPermission().then((p) => { this.setState({ alerts: p }); if (p === 'granted') toast(this, 'You will get a notification when a caller asks for a person.'); }),
      // following a call refreshes every second instead of every three
      listen: () => {
        if (inApp) { if (listening) leave(); else join({ ref: id, name: c.caller, talk: false }); this.poll(listening ? 3000 : 1000); return; }
        this.setState({ listen: listening ? null : id }); this.poll(listening ? 3000 : 1000);
      },
      take: async () => {
        if (!id || taken || S.taking) return;
        if (inApp) { join({ ref: id, name: c.caller, talk: true }); return; }
        this.setState({ taking: id, listen: null });
        this.poll(3000);
        try { await api('POST', '/live/' + encodeURIComponent(id) + '/take'); this.setState({ taken: id }); this.reload(); }
        catch (e) { toast(this, e.message, true); }
        this.setState({ taking: null });
      },
      takeDisabled: taken || S.taking === id,
      needle: 'transform-origin:110px 110px;transform:rotate(' + deg.toFixed(1) + 'deg);transition:transform .9s cubic-bezier(.34,1.56,.64,1)',
      moodText: mood > 0.4 ? 'Pleased' : mood > 0.15 ? 'Warming up' : mood > -0.15 ? 'Neutral' : 'Getting upset',
      fields, filled: fields.filter((x) => x.v !== 'Listening…').length + ' of ' + fields.length + ' filled', total: c ? c.total : '$0',
      hints: (c ? c.hints || [] : []).map((t) => ({ t, send: () => send(t) })),
      wq: S.wq, setWq: (e) => this.setState({ wq: e.target.value }),
      sendOwn: (e) => { e.preventDefault(); const t = S.wq.trim(); if (t) { send(t); this.setState({ wq: '' }); } },
      today: (D.today || []).map(([v, l]) => ({ v, l }))
    };
  }
}

const CSS = "body{margin:0;background:#F6F4EE}\n.dw a{color:#B5532F}\n.dw button,.dw input{font-family:Inter,Arial,sans-serif}\n.dw button:focus-visible,.dw a:focus-visible,.dw input:focus-visible{outline:3px solid #B5532F;outline-offset:2px}\n@keyframes lvUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}\n@keyframes lvWave{0%,100%{transform:scaleY(.2)}50%{transform:scaleY(1)}}\n@keyframes lvRing{0%{box-shadow:0 0 0 0 rgba(217,119,87,.55)}100%{box-shadow:0 0 0 12px rgba(217,119,87,0)}}\n@keyframes lvWord{from{opacity:0;filter:blur(3px)}to{opacity:1;filter:none}}\n@keyframes lvField{0%{transform:scale(.9);opacity:0}60%{transform:scale(1.04);opacity:1}100%{transform:none}}\n@keyframes lvTick{0%{transform:scale(0)}70%{transform:scale(1.3)}100%{transform:scale(1)}}\n@keyframes lvChip{from{opacity:0;transform:translateY(6px) scale(.9)}to{opacity:1;transform:none}}\n@keyframes lvCaret{0%,100%{opacity:1}50%{opacity:0}}\n@keyframes lvSweep{from{transform:translateX(-100%)}to{transform:translateX(100%)}}\n.dw .in{animation:lvUp .5s cubic-bezier(.2,.8,.2,1) both}\n.dw .ln{transition:background-color .2s,border-color .2s,transform .2s cubic-bezier(.2,.8,.2,1)}\n.dw .ln:hover{transform:translateX(3px)}\n@media (prefers-reduced-motion: reduce){.dw *{animation:none!important;transition:none!important}}";

export default class DashLive extends Component {
  render() {
    const __dc = this.renderVals() || {};
    return (<>
      <DcStyle css={CSS} />
      <div className="dw" style={{ display: "flex", alignItems: "stretch", background: "#F6F4EE", color: "#141413", fontFamily: "Inter, Arial, sans-serif", minHeight: "100vh" }}><div style={{ flex: "0 0 240px", background: "#1C1B19" }}><DashNav active="live" /></div><div style={{ flex: "1 1 0", minWidth: "0" }}><DashTop crumb="Live calls" /><main style={{ padding: "28px", maxWidth: "1200px", display: "flex", flexDirection: "column", gap: "18px" }}><header className="in" style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "12px 20px" }}><div style={{ flex: "1 1 360px" }}><h1 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "36px", lineHeight: "42px", letterSpacing: "-0.01em" }}>Live calls</h1><p style={{ margin: "6px 0 0", fontSize: "15px", color: "#5E5D59" }}>{__dc.lead}</p></div>{__dc.canAlert ? <button type="button" onClick={__dc.alertMe} style={{ height: "34px", padding: "0 12px", borderRadius: "999px", border: "1px solid #DEDBD0", background: "#FFFFFF", color: "#141413", fontSize: "13px", fontWeight: "600", cursor: "pointer" }}>Notify me when a caller asks for a person</button> : null}<span style={{ display: "inline-flex", alignItems: "center", gap: "8px", height: "34px", padding: "0 12px", borderRadius: "999px", background: "#FFFFFF", border: "1px solid #E8E6DC", fontSize: "13px", color: "#5E5D59" }}><span style={{ width: "8px", height: "8px", borderRadius: "50%", background: __dc.noCalls ? "#B9CBA0" : "#D97757", animation: __dc.noCalls ? "none" : "lvRing 1.6s ease-out infinite" }} aria-hidden="true" /><b style={{ color: "#141413", fontWeight: "600" }}>{dcInterp(__dc.inUse)}</b>{" lines in use · " + __dc.queued + " waiting in queue"}</span></header><div style={{ display: "grid", gridTemplateColumns: "250px minmax(0, 1fr) 290px", gap: "16px", alignItems: "start" }}><nav className="in" aria-label="Phone lines" style={{ animationDelay: "60ms", display: "flex", flexDirection: "column", gap: "8px" }}>{dcList(__dc.rail).map((r, $index) => (<React.Fragment key={$index}><button type="button" className="ln" onClick={r?.pick} aria-pressed={r?.sel} style={dcStyle(r?.style)}><span style={{ display: "flex", alignItems: "center", gap: "8px" }}><span style={dcStyle(r?.led)} aria-hidden="true" /><span style={{ fontSize: "12px", fontWeight: "700" }}>{"Line "}{dcInterp(r?.n)}</span><span style={{ marginLeft: "auto", fontFamily: "'JetBrains Mono', monospace", fontSize: "12px", color: "#8A3E22" }}>{dcInterp(r?.time)}</span></span><span style={{ fontSize: "13px", fontWeight: "600", textAlign: "left", color: "#141413" }}>{dcInterp(r?.who)}</span><span style={{ fontSize: "12px", textAlign: "left", color: "#6F6E68" }}>{dcInterp(r?.sub)}</span>{(r?.busy) ? (<><span aria-hidden="true" style={{ display: "flex", alignItems: "center", gap: "2px", height: "16px" }}>{dcList(r?.bars).map((b, $index) => (<React.Fragment key={$index}><span style={dcStyle(b)} /></React.Fragment>))}</span></>) : null}</button></React.Fragment>))}<div style={{ padding: "12px", borderRadius: "14px", border: "1.5px dashed #DEDBD0", fontSize: "12px", lineHeight: "18px", color: "#6F6E68" }}>{__dc.busyNote}</div></nav>{(__dc.noCalls) ? (<section className="in" aria-labelledby="idle-t" style={{ gridColumn: "2 / 4", animationDelay: "120ms", background: "#1C1B19", color: "#FAF9F5", borderRadius: "22px", padding: "40px 32px", minHeight: "380px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "12px", textAlign: "center" }}><span aria-hidden="true" style={{ width: "52px", height: "52px", borderRadius: "16px", background: "#2F2E2A", display: "flex", alignItems: "center", justifyContent: "center", color: "#F1B49C" }}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7" /></svg></span><h2 id="idle-t" style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "26px" }}>{__dc.idleTitle}</h2><p style={{ margin: "0", maxWidth: "460px", fontSize: "15px", lineHeight: "23px", color: "#C9C7BE" }}>{dcInterp(__dc.idleText)}</p></section>) : (<><section className="in" aria-labelledby="focus-t" style={{ animationDelay: "120ms", background: "#1C1B19", color: "#FAF9F5", borderRadius: "22px", padding: "22px", display: "flex", flexDirection: "column", gap: "16px", boxShadow: "0 22px 44px rgba(28,27,25,.2)", overflow: "hidden", position: "relative" }}><div style={{ display: "flex", alignItems: "center", gap: "12px" }}><span style={{ width: "44px", height: "44px", borderRadius: "14px", background: "#2F2E2A", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "13px", fontWeight: "700", color: "#F1B49C", animation: "lvRing 1.8s ease-out infinite" }}>{dcInterp(__dc.f?.ini)}</span><span style={{ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "2px" }}><b id="focus-t" style={{ fontSize: "17px", fontWeight: "600" }}>{dcInterp(__dc.f?.caller)}</b><span style={{ fontSize: "12px", color: "#A8A69D" }}>{dcInterp(__dc.place)}{" · "}{dcInterp(__dc.f?.topic)}</span></span><span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "2px" }}><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "22px", color: "#F1B49C" }}>{dcInterp(__dc.f?.time)}</span><span style={{ fontSize: "11px", color: "#8B897F" }}>on the call</span></span></div><div aria-hidden="true" style={{ position: "relative", display: "flex", alignItems: "center", gap: "3px", height: "54px", padding: "0 2px" }}>{dcList(__dc.f?.bars).map((b, $index) => (<React.Fragment key={$index}><span style={dcStyle(b)} /></React.Fragment>))}<span style={{ position: "absolute", inset: "0", background: "linear-gradient(90deg, transparent, rgba(250,249,245,.08), transparent)", animation: "lvSweep 2.8s linear infinite" }} /></div><ol aria-label="Call stage" style={{ display: "flex", gap: "6px", margin: "0", padding: "0", listStyle: "none" }}>{dcList(__dc.f?.steps).map((s, $index) => (<React.Fragment key={$index}><li style={dcStyle(s?.style)}><span style={dcStyle(s?.bar)} />{dcInterp(s?.label)}</li></React.Fragment>))}</ol><div aria-live="polite" style={{ display: "flex", flexDirection: "column", gap: "14px", minHeight: "250px", padding: "16px", borderRadius: "16px", background: "rgba(250,249,245,.04)", border: "1px solid rgba(250,249,245,.08)" }}>{dcList(__dc.f?.lines).map((l, $index) => (<React.Fragment key={$index}><div style={dcStyle(l?.style)}><span style={dcStyle(l?.av)}>{dcInterp(l?.ini)}</span><span style={{ flex: "1", display: "flex", flexDirection: "column", gap: "3px" }}><span style={dcStyle(l?.who)}>{dcInterp(l?.speaker)}</span><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "17px", lineHeight: "26px" }} dir={l?.dir}>{dcList(l?.words).map((w, $index) => (<React.Fragment key={$index}><span style={dcStyle(w?.s)}>{dcWord(w?.t, l?.dir)}{" "}</span></React.Fragment>))}<span style={dcStyle(l?.caret)} /></span></span></div></React.Fragment>))}{dcList(__dc.whispers).map((wh, $index) => (<React.Fragment key={$index}><div style={{ alignSelf: "center", display: "inline-flex", alignItems: "center", gap: "8px", padding: "6px 12px", borderRadius: "999px", background: "rgba(159,193,227,.14)", color: "#C9DAEA", fontSize: "12px", animation: "lvChip .35s cubic-bezier(.2,.8,.2,1) both" }}><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>{"You told Fin: " + dcText(wh)}</div></React.Fragment>))}</div><div style={{ display: "flex", flexWrap: "wrap", gap: "6px", minHeight: "28px" }}><span style={{ fontSize: "11px", fontWeight: "700", color: "#8B897F", alignSelf: "center", marginRight: "4px" }}>Fin heard</span>{dcList(__dc.f?.intents).map((it, $index) => (<React.Fragment key={$index}><span style={dcStyle(it?.style)}>{dcInterp(it?.t)}</span></React.Fragment>))}</div><div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px", paddingTop: "14px", borderTop: "1px solid rgba(250,249,245,.08)" }}><button type="button" onClick={__dc.listen} aria-pressed={__dc.listeningStr} style={dcStyle(__dc.listenStyle)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 18v-6a9 9 0 0 1 18 0v6M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" /></svg>{dcInterp(__dc.listenLabel)}</button><button type="button" onClick={__dc.take} disabled={__dc.takeDisabled} style={{ display: "inline-flex", alignItems: "center", gap: "8px", height: "40px", padding: "0 16px", border: "0", borderRadius: "10px", background: "#D97757", color: "#1C1B19", fontWeight: "700", fontSize: "14px", cursor: __dc.takeDisabled ? "default" : "pointer", opacity: __dc.takeDisabled ? 0.55 : 1 }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7" /></svg>Take over</button><span role="status" style={{ fontSize: "13px", color: "#C9C7BE" }}>{dcInterp(__dc.note)}</span></div></section><aside className="in" style={{ animationDelay: "180ms", display: "flex", flexDirection: "column", gap: "14px" }}><section aria-labelledby="mood-t" style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "18px", padding: "16px 18px", display: "flex", flexDirection: "column", gap: "6px" }}><h2 id="mood-t" style={{ margin: "0", fontSize: "13px", fontWeight: "700", color: "#5E5D59" }}>Caller mood right now</h2><div style={{ position: "relative", width: "220px", height: "122px", margin: "4px auto 0" }}><svg width="220" height="122" viewBox="0 0 220 122" aria-hidden="true"><path d="M20 110 A90 90 0 0 1 64 32" fill="none" stroke="#E8B4A8" strokeWidth="14" strokeLinecap="round" /><path d="M72 27 A90 90 0 0 1 148 27" fill="none" stroke="#E8E6DC" strokeWidth="14" /><path d="M156 32 A90 90 0 0 1 200 110" fill="none" stroke="#B9CBA0" strokeWidth="14" strokeLinecap="round" /><g style={dcStyle(__dc.needle)}><line x1="110" y1="110" x2="110" y2="34" stroke="#141413" strokeWidth="3" strokeLinecap="round" /></g><circle cx="110" cy="110" r="8" fill="#141413" /><circle cx="110" cy="110" r="3" fill="#FAF9F5" /></svg></div><div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", color: "#8B897F", padding: "0 6px" }}><span>Upset</span><span>Neutral</span><span>Pleased</span></div><b style={{ textAlign: "center", fontSize: "15px", fontWeight: "600", marginTop: "4px" }}>{dcInterp(__dc.moodText)}</b></section><section aria-labelledby="draft-t" style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "18px", padding: "16px 18px", display: "flex", flexDirection: "column", gap: "10px" }}><div style={{ display: "flex", alignItems: "baseline" }}><h2 id="draft-t" style={{ margin: "0 auto 0 0", fontSize: "13px", fontWeight: "700", color: "#5E5D59" }}>Order Fin is filling in</h2><span style={{ fontSize: "12px", color: "#6F6E68" }}>{dcInterp(__dc.filled)}</span></div>{dcList(__dc.fields).map((fd, $index) => (<React.Fragment key={$index}><div style={dcStyle(fd?.row)}><span style={dcStyle(fd?.tick)}><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg></span><span style={{ width: "66px", fontSize: "12px", color: "#6F6E68" }}>{dcInterp(fd?.k)}</span><span style={dcStyle(fd?.vStyle)}>{dcInterp(fd?.v)}</span></div></React.Fragment>))}<div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", paddingTop: "10px", borderTop: "1px dashed #DEDBD0" }}><span style={{ fontSize: "12px", color: "#6F6E68" }}>Total so far</span><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "24px", fontVariantNumeric: "tabular-nums" }}>{dcInterp(__dc.total)}</span></div></section><section aria-labelledby="wh-t" style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "18px", padding: "16px 18px", display: "flex", flexDirection: "column", gap: "10px" }}><h2 id="wh-t" style={{ margin: "0", fontSize: "13px", fontWeight: "700", color: "#5E5D59" }}>Whisper to Fin</h2><span style={{ fontSize: "12px", lineHeight: "18px", color: "#6F6E68" }}>Only Fin hears this. It uses it in its next reply.</span><div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>{dcList(__dc.hints).map((h, $index) => (<React.Fragment key={$index}><button type="button" onClick={h?.send} style={{ height: "30px", padding: "0 10px", border: "1px solid #E8E6DC", borderRadius: "999px", background: "#FAF9F5", fontSize: "12px", fontWeight: "500", color: "#141413", cursor: "pointer" }}>{dcInterp(h?.t)}</button></React.Fragment>))}</div><form onSubmit={__dc.sendOwn} style={{ display: "flex", gap: "6px" }}><label style={{ flex: "1" }}><span style={{ position: "absolute", left: "-9999px" }}>Your message to Fin</span><input type="text" value={__dc.wq} onChange={__dc.setWq} placeholder="Type a hint" style={{ width: "100%", boxSizing: "border-box", height: "36px", padding: "0 10px", border: "1px solid #DEDBD0", borderRadius: "10px", fontSize: "13px" }} /></label><button type="submit" style={{ height: "36px", padding: "0 12px", border: "0", borderRadius: "10px", background: "#141413", color: "#FAF9F5", fontSize: "13px", fontWeight: "600", cursor: "pointer" }}>Send</button></form></section></aside></>)}</div><section className="in" style={{ animationDelay: "240ms", background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "18px", padding: "16px 22px", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px 30px" }}><h2 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "19px" }}>Today so far</h2>{dcList(__dc.today).map((td, $index) => (<React.Fragment key={$index}><span style={{ fontSize: "14px", color: "#5E5D59" }}><b style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "22px", color: "#141413", fontWeight: "500" }}>{dcInterp(td?.v)}</b>{" "}{dcInterp(td?.l)}</span></React.Fragment>))}<DcLink href="DashCalls.dc.html" style={{ marginLeft: "auto", fontSize: "14px", fontWeight: "600", textDecoration: "none" }}>All calls and transcripts</DcLink></section></main></div></div>
    </>);
  }
}
DashLive.displayName = "DashLive";
DashLive.designTitle = "Dashboard: Live calls";
DashLive.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500&family=JetBrains+Mono:wght@500&display=swap"];
