'use client';
/* eslint-disable */
// Generated from the DeepWork design file DashInbox.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcLink, DcStyle, dcDir, dcInterp, dcList, dcStyle } from '../lib/dc';
import { callInApp } from '../lib/calls';
import { api, attachData, toast } from '../lib/client';
import DashNav from './DashNav';
import DashTop from './DashTop';
import Logo from './Logo';

export const DESIGN_PROPS = {"$preview":{"width":1440,"height":1100}};

/** A message with a line break stays in lines, each in the direction of its language. */
const linesOf = (text) => String(text || '').split('\n').map((t, k) => <span key={k} style={{ display: 'block', minHeight: '14px' }} dir={dcDir(t)}>{dcInterp(t)}</span>);

// ---- logic (from the design) ----
class Component extends DCLogic {
  constructor(p) {
    super(p);
    const D = p.data || {};
    const M = D.M || [];
    // ?m=m12 (from a notification) opens that message; otherwise the first one that still needs someone
    const first = M.find((m) => m.id === (p.query && p.query.m)) || M.find((m) => !m.done) || null;
    this.state = { tab: first && first.done ? 'Done' : 'Open', sel: first ? first.id : null, read: first ? { [first.id]: true } : {}, done: {}, tone: 0, reply: null, sending: false, ring: 0, toast: null, gen: 0 };
    this.tm = [];
    this.ver = {};        // bumped on each change to a message, so a late answer from the server can not undo a newer change
    this.pending = null;  // a reply waiting out its 5 second undo window
    this.onKey = this.onKey.bind(this);
    this.onHide = () => this.flush(true);
  }
  componentDidMount() {
    attachData(this, 'inbox');
    this.poll(20000);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('pagehide', this.onHide);
    this.componentDidUpdate();
  }
  componentDidUpdate() {
    // opening a message marks it as seen for the whole team
    if (this.shown && this.shown !== this.lastSeen) { this.lastSeen = this.shown; this.seen(this.shown); }
  }
  componentWillUnmount() {
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('pagehide', this.onHide);
    this.flush();
    this.stopData();
    this.tm.forEach(clearTimeout); clearInterval(this.ci); clearInterval(this.ty);
  }
  seen(id) {
    if (!this.state.read[id]) this.setState({ read: Object.assign({}, this.state.read, { [id]: true }) });
    const m = (((this.state.api || this.props.data || {}).M) || []).find((x) => x.id === id);
    this.posted = this.posted || {};
    if (!m || m.read || m.done || this.posted[id]) return;
    this.posted[id] = true;
    api('POST', '/inbox/' + id + '/read').catch(() => { this.posted[id] = false; });
  }
  bump(id) { return (this.ver[id] = (this.ver[id] || 0) + 1); }
  // forget what this screen assumed about a message (once the server's data shows it, or when the change failed)
  drop(id, v) {
    if (this.__gone || this.ver[id] !== v || !(id in this.state.done)) return;
    const dn = Object.assign({}, this.state.done);
    delete dn[id];
    this.setState({ done: dn });
  }
  settle(id, v) { if (this.reload) this.reload().then((d) => { if (d) this.drop(id, v); }); }
  mark(id, how, v) {
    api('POST', '/inbox/' + id + '/done', { how }).then(() => this.settle(id, v)).catch((e) => { this.drop(id, v); toast(this, e.message, true); });
  }
  // send the reply that is waiting out its undo window, now
  flush(closing) {
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    clearTimeout(p.timer);
    if (closing) {
      // the page is closing: the browser finishes this request on its own
      try {
        fetch('/api/backend/inbox/' + p.id + '/reply', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'deepwork' }, body: JSON.stringify({ text: p.text }) });
      } catch (e) { /* nothing more can be done while the page closes */ }
      return;
    }
    api('POST', '/inbox/' + p.id + '/reply', { text: p.text })
      .then(() => this.settle(p.id, p.v))
      .catch((e) => { this.drop(p.id, p.v); toast(this, 'Your reply to ' + p.name + ' was not sent. ' + e.message, true); });
  }
  // J and K move through the list, E marks done, R goes to the reply
  onKey(e) {
    const t = e.target;
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || !this.vals) return;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    const k = (e.key || '').toLowerCase();
    if (k === 'j' || k === 'k') { e.preventDefault(); this.vals.move(k === 'j' ? 1 : -1); }
    else if (k === 'e') { e.preventDefault(); this.vals.markDone(); }
    else if (k === 'r') {
      const box = document.querySelector('main textarea');
      if (box) { e.preventDefault(); box.focus(); }
    }
  }
  typeOut(i) {
    clearInterval(this.ty);
    this.setState({ tone: i, reply: null, typed: 0 });
    this.ty = setInterval(() => { const n = (this.state.typed || 0) + 4; if (n >= 400) { clearInterval(this.ty); this.setState({ typed: null }); } else this.setState({ typed: n }); }, 16);
  }
  renderVals() {
    const s = this.state;
    const D = s.api || this.props.data || {};
    const M = D.M || [];
    const DUE = D.DUE || {};
    const CTX = D.CTX || {};
    // what this screen just did counts until the server's data has caught up
    const doneText = (m) => (m.id in s.done ? s.done[m.id] : m.done ? m.how || 'Handled' : '');
    const isOpen = (m) => !doneText(m);
    const F = { Open: isOpen, 'Call backs': (m) => m.call && isOpen(m), Messages: (m) => !m.call && isOpen(m), Done: (m) => !isOpen(m) };
    const list = M.filter(F[s.tab]);
    const sel = M.find((m) => m.id === s.sel && list.includes(m)) || list[0];
    const drafts = (sel && sel.replies) || [];
    const full = s.reply ?? (drafts[s.tone] || drafts[0] || '');
    const typing = s.typed != null && s.reply === null && s.typed < full.length;
    const reply = typing ? full.slice(0, s.typed) : full;
    const col = { 'Call back': ['#FBF3DF', '#7A5C0E'], Message: ['#E4EEF7', '#38668F'] };
    const av = (m, big) => 'width:' + (big ? 52 : 40) + 'px;height:' + (big ? 52 : 40) + 'px;flex:0 0 auto;border-radius:' + (big ? 16 : 12) + 'px;display:inline-flex;align-items:center;justify-content:center;font-weight:600;font-size:' + (big ? 17 : 14) + 'px;background:' + (m.call ? '#F1B49C' : '#C9DAEA') + ';color:#1C1B19';
    const chip = (m) => 'display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:999px;font-size:11px;font-weight:600;background:' + (col[m.kind] || col.Message)[0] + ';color:' + (col[m.kind] || col.Message)[1];
    const finish = (txt, after, extra) => {
      if (!sel) return;
      const id = sel.id;
      this.flush();  // a reply still in its undo window goes now: its Undo button is about to be replaced
      const v = this.bump(id);
      clearInterval(this.ci);
      this.setState({ done: Object.assign({}, this.state.done, { [id]: txt }), toast: Object.assign({ id, txt, name: sel.name }, extra), reply: null, sending: false, ring: 0 });
      this.tm.push(setTimeout(() => { if (this.state.toast && this.state.toast.id === id) this.setState({ toast: null }); }, 5000));
      if (after) after(id, v);
    };
    const open = (m) => { clearInterval(this.ci); clearInterval(this.ty); this.setState({ sel: m.id, read: Object.assign({}, s.read, { [m.id]: true }), reply: null, typed: null, tone: 0, ring: 0, gen: s.gen + 1 }); };
    const firstName = (m) => (m.name || '').split(' ')[0];
    const openN = M.filter(isOpen).length;
    const out = {
      openCount: openN ? openN + ' need you. Fin drafts a reply for each one.' : 'All caught up. Fin will add anything new here.',
      tabs: Object.keys(F).map((t) => { const on = t === s.tab; return { n: t, c: String(M.filter(F[t]).length), on: String(on), pick: () => this.setState({ tab: t, reply: null, gen: s.gen + 1 }),
        style: 'display:inline-flex;align-items:center;gap:7px;min-height:36px;padding:0 12px;border:0;border-radius:9px;cursor:pointer;font-size:13px;font-weight:500;' + (on ? 'background:#FFFFFF;color:#141413;box-shadow:0 1px 4px rgba(20,20,19,.1)' : 'background:transparent;color:#5E5D59'),
        cStyle: 'min-width:20px;height:20px;padding:0 5px;box-sizing:border-box;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;font-size:11px;' + (on ? 'background:#141413;color:#FAF9F5' : 'background:#E2DED3;color:#5E5D59') }; }),
      items: list.map((m, i) => { const cur = sel && m.id === sel.id; const dt = doneText(m); const unread = !(m.read || s.read[m.id]) && !dt;
        const due = !dt && DUE[m.id] && DUE[m.id][0] && DUE[m.id][0] !== 'Done' ? DUE[m.id] : null;
        return { name: m.name, ini: m.ini, when: m.when, kind: m.kind, preview: m.body, isDone: !!dt, doneText: dt, cur: String(!!cur),
          open: () => open(m),
          row: 'width:100%;display:flex;align-items:flex-start;gap:12px;padding:14px 16px;border:0;border-bottom:1px solid #EFEDE6;cursor:pointer;animation:dwUp .4s cubic-bezier(.2,.8,.2,1) ' + (i * 50) + 'ms both;' + (cur ? 'background:#FBEDE6;box-shadow:inset 3px 0 0 #D97757' : 'background:#FFFFFF') + (dt ? ';opacity:.7' : ''),
          avatar: av(m), chip: chip(m), due: due ? due[0] : '', dueStyle: !due ? 'display:none' : 'display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 7px;border-radius:999px;font-size:11px;font-weight:600;background:' + (due[1] ? '#FBEDE9;color:#9E2F1F;animation:ibDue 1.8s ease-in-out infinite' : '#F2EFE8;color:#6F6E68'), nameStyle: 'font-size:14px;' + (unread ? 'font-weight:700' : 'font-weight:500'),
          unread: unread ? 'width:9px;height:9px;margin-top:6px;border-radius:50%;background:#D97757;flex:0 0 9px' : 'width:9px;flex:0 0 9px' }; }),
      ctx: sel ? (CTX[sel.id] || []).map(([k, v, sub, href]) => ({ k, v, sub, href })) : [],
      empty: list.length === 0, hasSel: !!sel,
      pane: 'flex:2 1 480px;background:#FFFFFF;border:1px solid #E8E6DC;border-radius:20px;overflow:hidden;animation:' + (s.gen % 2 ? 'dwIn' : 'dwInB') + ' .45s cubic-bezier(.2,.8,.2,1) both',
      d: sel ? { name: sel.name, ini: sel.ini, contact: sel.contact, kind: sel.kind, body: sel.body, isCall: !!sel.call, avatar: av(sel, true), chip: chip(sel), facts: (sel.facts || []).map(([k, v]) => ({ k, v })), voicemail: sel.voicemail ? '/api/backend/inbox/' + sel.id + '/voicemail' : '' } : { facts: [] },
      ringing: s.ring > 0, canCall: s.ring === 0, inCall: s.ring > 0,
      phoneBtn: 'position:relative;width:44px;height:44px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:' + (s.ring ? '#D97757' : '#2A2925') + ';color:' + (s.ring ? '#1C1B19' : '#F1B49C'),
      phoneIco: s.ring ? 'animation:dwRing 1.2s ease-in-out infinite' : '',
      callTitle: s.ring ? 'Calling ' + (sel ? sel.name.split(' ')[0] : '') + ', ' + Math.floor(s.ring / 60) + ':' + String(s.ring % 60).padStart(2, '0') : 'Ready to call',
      callSub: s.ring ? 'How did it go?' : sel && sel.ring ? 'It rings in the DeepWork app on their phone' : (sel ? sel.contact : ''),
      call: () => {
        if (!sel) return;
        const id = sel.id, who = firstName(sel);
        // their DeepWork app rings, and you talk right here (lib/calls.js); answering marks the message as done
        if (sel.ring) { callInApp(sel.name, () => api('POST', '/inbox/' + id + '/call')).then(() => this.reload && this.reload()); return; }
        const stop = (msg) => { clearInterval(this.ci); this.setState({ ring: 0 }); toast(this, msg, true); };
        clearInterval(this.ci);
        this.setState({ ring: 1 });
        this.ci = setInterval(() => this.setState({ ring: this.state.ring + 1 }), 1000);
        // ring the owner's phone and connect it to the customer; without the phone settings, dial from this device
        api('POST', '/inbox/' + id + '/call').then((r) => {
          if (r.ringing) toast(this, 'Your phone is ringing. Pick up to be connected to ' + who + '.');
          else if (r.phone) window.location.href = 'tel:' + r.phone.replace(/[^+\d]/g, '');
          else stop('There is no phone number for ' + who + '.');
        }).catch((e) => stop(e.message));
      },
      outcomes: [['Reached them', 'Called'], ['No answer', 'No answer, retry later'], ['Rescheduled', 'Rescheduled']].map(([n, t]) => ({ n, pick: () => { clearInterval(this.ci); if (t === 'Called' || t === 'Rescheduled') finish(t, (id, v) => this.mark(id, t, v)); else this.setState({ ring: 0 }); } })),
      tones: ['Warm', 'Short', 'Friendly'].map((n, i) => ({ n, on: String(i === s.tone && s.reply === null), pick: () => this.typeOut(i),
        style: 'min-height:34px;padding:0 12px;border-radius:999px;cursor:pointer;font-size:13px;font-weight:500;' + (i === s.tone && s.reply === null ? 'background:#141413;color:#FAF9F5;border:1px solid #141413' : 'background:#FFFFFF;color:#141413;border:1px solid #D1CFC5') })),
      reply, setReply: (e) => this.setState({ reply: e.target.value }), replyCount: typing ? 'Fin is writing…' : reply.length + ' characters · reads in about ' + Math.max(5, Math.round(reply.split(' ').length / 4)) + ' s', typingNow: typing,
      sending: s.sending, sendLabel: s.sending ? 'Sending' : 'Send reply',
      sendStyle: 'display:inline-flex;align-items:center;gap:8px;min-height:46px;padding:0 20px;border:0;border-radius:12px;background:#B5532F;color:#FFFFFF;font-weight:600;cursor:pointer;' + (s.sending ? 'opacity:.75' : ''),
      send: () => {
        if (s.sending || !sel) return;
        const text = (typing ? full : reply).trim();
        if (!text) { toast(this, 'Write a reply first.', true); return; }
        const via = sel.app ? 'app' : sel.email ? 'email' : sel.phone && D.canText ? 'text' : '';
        if (!via) {
          toast(this, sel.phone ? 'Texts are not set up yet and there is no email for ' + firstName(sel) + '. Call them, then mark it done.'
            : 'There is no email or phone number for ' + firstName(sel) + '. Mark it done once it is handled.', true);
          return;
        }
        // it goes out when the 5 second undo window closes
        const name = sel.name;
        finish('Replied', (id, v) => { this.pending = { id, v, text, name, timer: setTimeout(() => this.flush(), 5000) }; }, { via });
      },
      doneLabel: sel && !isOpen(sel) ? 'Done' : 'Mark done',
      markDone: () => { if (sel && isOpen(sel)) finish('Handled', (id, v) => this.mark(id, 'Handled', v)); },
      toast: !!s.toast, toastText: s.toast ? (s.toast.txt === 'Replied' ? (s.toast.via === 'text' ? 'Text sent to ' : 'Reply sent to ') : s.toast.txt + ': ') + s.toast.name : '',
      undo: () => {
        const t = s.toast;
        if (!t) return;
        const v = this.bump(t.id);
        const p = this.pending && this.pending.id === t.id ? this.pending : null;
        if (p) {
          // the reply has not gone out yet: keep it, with the words as they were
          clearTimeout(p.timer);
          this.pending = null;
          const dn = Object.assign({}, this.state.done);
          delete dn[t.id];
          this.setState({ done: dn, toast: null, sel: t.id, tab: 'Open', reply: p.text });
          return;
        }
        this.setState({ done: Object.assign({}, this.state.done, { [t.id]: '' }), toast: null, sel: t.id, tab: 'Open' });
        api('POST', '/inbox/' + t.id + '/reopen').then(() => this.settle(t.id, v)).catch((e) => { this.drop(t.id, v); toast(this, e.message, true); });
      },
      move: (step) => {
        if (!list.length) return;
        const next = list[Math.min(list.length - 1, Math.max(0, (sel ? list.indexOf(sel) : -1) + step))];
        if (next && next !== sel) open(next);
      },
      vmError: () => toast(this, 'The voicemail could not be played. Check the phone settings, or call them back.', true)
    };
    this.shown = sel ? sel.id : null;
    this.vals = out;
    return out;
  }
}

const CSS = "body{margin:0;background:#F6F4EE}\n.dw a{color:#B5532F}.dw a:hover{color:#9A4426}\n.dw button,.dw input,.dw textarea{font:inherit}\n.dw :focus-visible{outline:3px solid #B5532F;outline-offset:2px;border-radius:6px}\n.dw textarea:focus,.dw input:focus{outline:none;border-color:#141413!important;box-shadow:0 0 0 4px rgba(217,119,87,.22)}\n@keyframes dwUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}\n@keyframes dwIn{from{opacity:0;transform:translateX(18px)}to{opacity:1;transform:none}}\n@keyframes dwInB{from{opacity:0;transform:translateX(18px)}to{opacity:1;transform:none}}\n@keyframes dwRing{0%,100%{transform:rotate(0)}15%{transform:rotate(-16deg)}30%{transform:rotate(14deg)}45%{transform:rotate(-10deg)}60%{transform:rotate(0)}}\n@keyframes dwRipple{from{transform:scale(.7);opacity:.6}to{transform:scale(2);opacity:0}}\n@keyframes dwToast{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:none}}\n@keyframes dwDrain{from{transform:scaleX(1)}to{transform:scaleX(0)}}\n@keyframes dwSpin{to{transform:rotate(360deg)}}\n@keyframes dwCheck{from{stroke-dashoffset:30}to{stroke-dashoffset:0}}\n.dw main>section{animation:dwUp .55s cubic-bezier(.2,.8,.2,1) both}\n.dw .it{transition:background-color .15s,box-shadow .2s}.dw .it:hover{background:#FBF8F3}\n.dw .tp{transition:background-color .2s,transform .2s}.dw .tp:hover{transform:translateY(-2px);background:#FBEDE6}\n@keyframes ibShimmer{from{background-position:200% 0}to{background-position:-200% 0}}\n@keyframes ibDue{0%,100%{opacity:1}50%{opacity:.5}}\n@media (prefers-reduced-motion: reduce){.dw *{animation:none!important;transition:none!important}}";

export default class DashInbox extends Component {
  render() {
    const __dc = this.renderVals() || {};
    return (<>
      <DcStyle css={CSS} />
      <div className="dw" style={{ display: "flex", flexWrap: "wrap", alignItems: "stretch", background: "#F6F4EE", color: "#141413", fontFamily: "Inter, Arial, sans-serif", minHeight: "100vh" }}><div style={{ flex: "0 0 240px", background: "#1C1B19" }}><DashNav active="inbox" /></div><div style={{ flex: "999 1 560px", minWidth: "0", position: "relative" }}><DashTop crumb="Inbox" /><main style={{ padding: "28px", maxWidth: "1240px", display: "flex", flexDirection: "column", gap: "16px" }}><section style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "12px" }}><div style={{ marginRight: "auto" }}><h1 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "34px", lineHeight: "40px" }}>Inbox</h1><p style={{ margin: "4px 0 0", fontSize: "14px", color: "#5E5D59" }} aria-live="polite">{dcInterp(__dc.openCount)}</p></div><div role="group" aria-label="Filter" style={{ display: "inline-flex", padding: "4px", borderRadius: "12px", background: "#EFEDE6" }}>{dcList(__dc.tabs).map((t, $index) => (<React.Fragment key={$index}><button type="button" aria-pressed={t?.on} onClick={t?.pick} style={dcStyle(t?.style)}>{dcInterp(t?.n)}<span style={dcStyle(t?.cStyle)}>{dcInterp(t?.c)}</span></button></React.Fragment>))}</div></section><section style={{ display: "flex", flexWrap: "wrap", gap: "16px", alignItems: "flex-start" }}><div style={{ flex: "1 1 340px", maxWidth: "420px", background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "20px", overflow: "hidden" }}>{dcList(__dc.items).map((m, $index) => (<React.Fragment key={$index}><button type="button" className="it" onClick={m?.open} aria-current={m?.cur} style={dcStyle(m?.row)}><span style={dcStyle(m?.avatar)}>{dcInterp(m?.ini)}</span><span style={{ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "3px", textAlign: "left" }}><span style={{ display: "flex", alignItems: "center", gap: "8px" }}><span style={dcStyle(m?.nameStyle)}>{dcInterp(m?.name)}</span><span style={{ marginLeft: "auto", fontSize: "12px", color: "#5E5D59", whiteSpace: "nowrap" }}>{dcInterp(m?.when)}</span></span><span style={{ display: "flex", alignItems: "center", gap: "6px" }}><span style={dcStyle(m?.chip)}>{dcInterp(m?.kind)}</span><span style={dcStyle(m?.dueStyle)}>{dcInterp(m?.due)}</span>{(m?.isDone) ? (<><span style={{ fontSize: "12px", color: "#3F4B30" }}>{dcInterp(m?.doneText)}</span></>) : null}</span><span style={{ fontSize: "13px", color: "#5E5D59", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{dcInterp(m?.preview)}</span></span><span style={dcStyle(m?.unread)} aria-hidden="true" /></button></React.Fragment>))}<div style={{ display: "flex", gap: "14px", padding: "10px 16px", background: "#FCFBF8", fontSize: "11px", color: "#8B897F" }}><span><b style={{ fontWeight: "600", color: "#5E5D59", border: "1px solid #DEDBD0", borderRadius: "4px", padding: "0 5px", background: "#FFFFFF" }}>J</b>{" "}<b style={{ fontWeight: "600", color: "#5E5D59", border: "1px solid #DEDBD0", borderRadius: "4px", padding: "0 5px", background: "#FFFFFF" }}>K</b>{" move"}</span><span><b style={{ fontWeight: "600", color: "#5E5D59", border: "1px solid #DEDBD0", borderRadius: "4px", padding: "0 5px", background: "#FFFFFF" }}>E</b>{" done"}</span><span><b style={{ fontWeight: "600", color: "#5E5D59", border: "1px solid #DEDBD0", borderRadius: "4px", padding: "0 5px", background: "#FFFFFF" }}>R</b>{" reply"}</span></div>{(__dc.empty) ? (<><div style={{ padding: "40px 20px", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" }}><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#5A6B44" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" strokeDasharray="30" style={{ animation: "dwCheck .6s ease both" }} /></svg><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "20px" }}>All caught up</span><span style={{ fontSize: "14px", color: "#5E5D59" }}>Nothing in this view needs you.</span></div></>) : null}</div>{(__dc.hasSel) ? (<><div style={dcStyle(__dc.pane)}><div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "14px", padding: "20px 22px", borderBottom: "1px solid #EFEDE6" }}><span style={dcStyle(__dc.d?.avatar)}>{dcInterp(__dc.d?.ini)}</span><div style={{ flex: "1", minWidth: "200px" }}><div style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "24px" }}>{dcInterp(__dc.d?.name)}</div><div style={{ fontSize: "13px", color: "#5E5D59" }}>{dcInterp(__dc.d?.contact)}</div></div><span style={dcStyle(__dc.d?.chip)}>{dcInterp(__dc.d?.kind)}</span></div><div style={{ padding: "20px 22px", display: "flex", flexDirection: "column", gap: "16px" }}><div style={{ display: "flex", flexWrap: "wrap", gap: "8px", fontSize: "13px" }}>{dcList(__dc.d?.facts).map((f, $index) => (<React.Fragment key={$index}><span style={{ display: "inline-flex", alignItems: "center", gap: "6px", height: "30px", padding: "0 11px", borderRadius: "999px", background: "#F3F1EA" }}><span style={{ color: "#5E5D59" }}>{dcInterp(f?.k)}</span><span style={{ fontWeight: "600" }}>{dcInterp(f?.v)}</span></span></React.Fragment>))}</div><blockquote style={{ margin: "0", padding: "16px 18px", borderRadius: "16px", background: "#FAF9F5", border: "1px solid #EFEDE6", fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "18px", lineHeight: "28px" }}>{linesOf(__dc.d?.body)}</blockquote>{(__dc.d?.voicemail) ? (<><audio controls preload="none" src={__dc.d?.voicemail} onError={__dc.vmError} aria-label="Voicemail" style={{ width: "100%", height: "40px" }} /></>) : null}<div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "8px" }}>{dcList(__dc.ctx).map((cx, $index) => (<React.Fragment key={$index}><div style={{ display: "flex", flexDirection: "column", gap: "3px", padding: "12px", borderRadius: "12px", border: "1px solid #EFEDE6", background: "#FCFBF8" }}><span style={{ fontSize: "11px", fontWeight: "700", color: "#8B897F" }}>{dcInterp(cx?.k)}</span>{cx?.href ? <DcLink href={cx.href} style={{ fontSize: "13px", fontWeight: "600", textDecoration: "none" }}>{cx.v}</DcLink> : <span style={{ fontSize: "13px", fontWeight: "600" }}>{dcInterp(cx?.v)}</span>}<span style={{ fontSize: "12px", color: "#6F6E68" }}>{dcInterp(cx?.sub)}</span></div></React.Fragment>))}</div>{(__dc.d?.isCall) ? (<><div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "14px", padding: "16px", borderRadius: "18px", background: "#1C1B19", color: "#FAF9F5" }}><span style={{ position: "relative", width: "52px", height: "52px", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{(__dc.ringing) ? (<><span style={{ position: "absolute", inset: "0", borderRadius: "50%", border: "2px solid #D97757", animation: "dwRipple 1.4s ease-out infinite" }} /></>) : null}<span style={dcStyle(__dc.phoneBtn)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={dcStyle(__dc.phoneIco)}><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" /></svg></span></span><span style={{ flex: "1", minWidth: "160px", display: "flex", flexDirection: "column", gap: "2px" }}><span style={{ fontWeight: "600" }}>{dcInterp(__dc.callTitle)}</span><span style={{ fontSize: "13px", color: "#C9C7BE" }}>{dcInterp(__dc.callSub)}</span></span>{(__dc.canCall) ? (<><button type="button" onClick={__dc.call} style={{ minHeight: "44px", padding: "0 18px", border: "0", borderRadius: "12px", background: "#D97757", color: "#1C1B19", fontWeight: "600", cursor: "pointer" }}>Call now</button></>) : null}{(__dc.inCall) ? (<><div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>{dcList(__dc.outcomes).map((o, $index) => (<React.Fragment key={$index}><button type="button" onClick={o?.pick} style={{ minHeight: "40px", padding: "0 12px", borderRadius: "10px", border: "1px solid #5E5D59", background: "#2A2925", color: "#FAF9F5", cursor: "pointer", fontSize: "13px" }}>{dcInterp(o?.n)}</button></React.Fragment>))}</div></>) : null}</div></>) : null}<div style={{ display: "flex", flexDirection: "column", gap: "10px" }}><div style={{ display: "flex", alignItems: "center", gap: "8px" }}><Logo size="18" variant="mark" tone="light" /><span style={{ fontSize: "14px", fontWeight: "600" }}>Reply drafted by Fin</span><span style={{ fontSize: "12px", color: "#5E5D59" }}>Edit before sending</span></div><div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>{dcList(__dc.tones).map((t, $index) => (<React.Fragment key={$index}><button type="button" className="tp" onClick={t?.pick} aria-pressed={t?.on} style={dcStyle(t?.style)}>{dcInterp(t?.n)}</button></React.Fragment>))}</div><label><span style={{ position: "absolute", left: "-9999px" }}>Reply</span><textarea rows="5" dir="auto" onChange={__dc.setReply} style={{ width: "100%", boxSizing: "border-box", padding: "14px", border: "1.5px solid #D1CFC5", borderRadius: "14px", background: "#FAF9F5", fontSize: "15px", lineHeight: "23px", resize: "vertical" }} value={__dc.reply ?? ""} /></label>{(__dc.typingNow) ? (<><span aria-hidden="true" style={{ display: "block", height: "3px", marginTop: "-6px", borderRadius: "2px", background: "linear-gradient(90deg, transparent, #D97757, transparent)", backgroundSize: "200% 100%", animation: "ibShimmer 1s linear infinite" }} /></>) : null}<div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}><button type="button" onClick={__dc.send} disabled={__dc.sending} style={dcStyle(__dc.sendStyle)}>{(__dc.sending) ? (<><span style={{ width: "15px", height: "15px", borderRadius: "50%", border: "2.5px solid rgba(255,255,255,.4)", borderTopColor: "#FFFFFF", animation: "dwSpin .7s linear infinite" }} /></>) : null}{dcInterp(__dc.sendLabel)}</button><button type="button" onClick={__dc.markDone} style={{ minHeight: "46px", padding: "0 16px", borderRadius: "12px", border: "1px solid #D1CFC5", background: "#FFFFFF", cursor: "pointer", fontWeight: "500" }}>{dcInterp(__dc.doneLabel)}</button><span style={{ marginLeft: "auto", fontSize: "12px", color: "#5E5D59" }}>{dcInterp(__dc.replyCount)}</span></div></div></div></div></>) : null}</section></main>{(__dc.toast) ? (<><div role="status" style={{ position: "fixed", right: "28px", bottom: "28px", zIndex: "30", display: "flex", alignItems: "center", gap: "14px", padding: "14px 16px 14px 18px", borderRadius: "16px", background: "#1C1B19", color: "#FAF9F5", boxShadow: "0 20px 50px rgba(20,20,19,.35)", overflow: "hidden", animation: "dwToast .4s cubic-bezier(.2,.8,.2,1) both" }}><span style={{ fontSize: "14px" }}>{dcInterp(__dc.toastText)}</span><button type="button" onClick={__dc.undo} style={{ minHeight: "36px", padding: "0 12px", borderRadius: "10px", border: "1px solid #5E5D59", background: "#2A2925", color: "#F1B49C", fontWeight: "600", cursor: "pointer" }}>Undo</button><span style={{ position: "absolute", left: "0", right: "0", bottom: "0", height: "3px", background: "#D97757", transformOrigin: "left", animation: "dwDrain 5s linear both" }} /></div></>) : null}</div></div>
    </>);
  }
}
DashInbox.displayName = "DashInbox";
DashInbox.designTitle = "Dashboard: Inbox";
DashInbox.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600&family=JetBrains+Mono:wght@500&display=swap"];
