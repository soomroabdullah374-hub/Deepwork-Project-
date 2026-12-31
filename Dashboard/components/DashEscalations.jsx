'use client';
/* eslint-disable */
// Generated from the DeepWork design file DashEscalations.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcLink, DcStyle, dcDir, dcInterp, dcList, dcStyle, dcText } from '../lib/dc';
import { callInApp } from '../lib/calls';
import { api, attachData, toast } from '../lib/client';
import DashNav from './DashNav';
import DashTop from './DashTop';

export const DESIGN_PROPS = {"$preview":{"width":1440,"height":1240}};

// ---- logic (from the design) ----
const telHref = (phone) => /\d/.test(phone || '') ? 'tel:' + String(phone).replace(/[^0-9+]/g, '') : '#';
const firstOpen = (E, want) => {
  if (want && E.some((e) => e[0] === want)) return want;
  const open = E.find((e) => e[13] !== 'closed');
  return open ? open[0] : E.length ? E[0][0] : null;
};
class Component extends DCLogic {
  constructor(p) {
    super(p);
    const E = (p.data && p.data.E) || [];
    const sel = firstOpen(E, p.query && p.query.ref);
    const cur = E.find((e) => e[0] === sel);
    this.state = { sel, status: {}, resn: {}, res: null, note: '', noteErr: false, snoozed: false, remindAt: '', secs: 0, qtab: cur && cur[13] === 'closed' ? 1 : 0, gen: 0, busy: false };
    this.base = 0;
  }
  componentDidMount() {
    this.t = setInterval(() => this.setState({ secs: this.state.secs + 1 }), 1000);
    attachData(this, 'escalations');
    this.poll(15000);
  }
  componentWillUnmount() { clearInterval(this.t); if (this.stopData) this.stopData(); }
  renderVals() {
    const S = this.state;
    const D = S.api || this.props.data || {};
    // waiting times are as of the last refresh; the clock runs on in between
    if (S.api && S.api !== this.lastApi) { this.lastApi = S.api; this.base = S.secs; }
    const elapsed = S.secs - this.base;
    const E = D.E || [];
    const C0 = { E1: ['#EEF3F8', '#38668F'], E2: ['#EEF3F8', '#38668F'], E3: ['#EFEDE6', '#5E5D59'], E4: ['#FBF3DF', '#7A5C0E'], E5: ['#F3EEF8', '#5E4A7A'], E6: ['#F3EEF8', '#5E4A7A'], E7: ['#FBEDE9', '#9E2F1F'], E8: ['#FBF3DF', '#7A5C0E'] };
    const C = new Proxy(C0, { get: (o, k) => o[k] || ['#EFEDE6', '#5E5D59'] });
    const ago = (x) => { const h = Math.floor(x / 3600), m = Math.floor((x % 3600) / 60), s = x % 60; return h ? h + 'h ' + String(m).padStart(2, '0') + 'm' : m + ':' + String(s).padStart(2, '0'); };
    const rows = E.map((e) => { const st = e[13] === 'closed' ? 'closed' : S.status[e[0]] === 'closed' ? 'closed' : e[13]; return { e, st, open: st === 'open' || st === 'taken' }; });
    const shown = rows.filter((r) => S.qtab === 0 ? r.open : !r.open);
    const queue = shown.map(({ e, st, open }) => { const waited = e[6] != null ? e[6] + elapsed : 0; const frac = open ? Math.min(1, waited / e[14]) : 1; const over = open && waited > e[14]; const on = e[0] === S.sel;
      return { caller: e[3], short: e[7], codeLabel: e[1] + ' ' + e[2], cur: on ? 'true' : 'false', ini: e[3].split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase(),
        age: open ? (st === 'taken' ? 'You are on it · ' : '') + ago(waited) + ' waiting' + (over ? ', past target' : '') : 'Resolved',
        ageStyle: "font-family:'JetBrains Mono',monospace;font-size:12px;font-weight:500;color:" + (over ? '#9E2F1F;animation:esBlink 1.6s ease-in-out infinite' : open ? '#7A5C0E' : '#5A6B44'),
        ring: (frac * 100).toFixed(1) + ' 100', ringC: !open ? '#788C5D' : over ? '#C2412D' : '#C99A2E',
        av: 'position:absolute;inset:8px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;background:' + C[e[1]][0] + ';color:' + C[e[1]][1],
        code: 'display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:999px;font-size:10px;font-weight:700;white-space:nowrap;background:' + C[e[1]][0] + ';color:' + C[e[1]][1],
        card: 'width:100%;display:flex;align-items:center;gap:12px;padding:14px;border-radius:16px;cursor:pointer;color:#141413;background:#FFFFFF;border:1px solid ' + (on ? '#D97757' : '#E8E6DC') + ';box-shadow:' + (on ? '0 0 0 3px rgba(217,119,87,.15)' : 'none') + ';' + (over ? 'animation:esShake .5s ease 1s 1' : ''),
        pick: () => this.setState({ sel: e[0], res: null, note: '', noteErr: false, snoozed: false, gen: S.gen + 1 }) }; });
    const cur = rows.find((r) => r.e[0] === S.sel) || rows.find((r) => r.e[0] === firstOpen(E));
    const e = cur ? cur.e : ['', 'E3', '', '', '', '', null, '', '', false, false, '', '', 'closed', 1800, [], '', ''];
    const waited = e[6] != null ? e[6] + elapsed : 0;
    const ref = e[0];
    const first = (e[3] || '').split(' ')[0] || 'the caller';
    const act = async (path, ok) => {
      this.setState({ busy: true });
      try { const out = await api('POST', '/escalations/' + encodeURIComponent(ref) + path); await this.reload(); if (ok) toast(this, typeof ok === 'function' ? ok(out) : ok); return out; }
      catch (err) { toast(this, err.message, true); return null; }
      finally { this.setState({ busy: false }); }
    };
    const resOpts = ['Called back', 'Solved on the call', 'Callback booked', 'No action needed'];
    const openN = rows.filter((r) => r.open).length;
    const REASONS = D.REASONS || [];
    const top = Math.max(1, ...REASONS.map((r) => r[1]));
    const gaps = D.gaps || 0;
    return {
      tops: [[String(openN), 'waiting', openN > 0], [String(D.resolved14 || 0), 'resolved in 14 days', false], [D.typical || '—', 'typical response', false]].map(([v, l, hot]) => ({ v, l,
        box: 'display:flex;flex-direction:column;gap:2px;padding:10px 16px;border-radius:14px;background:' + (hot ? '#FBEDE9' : '#FFFFFF') + ';border:1px solid ' + (hot ? '#EBC3B9' : '#E8E6DC'),
        num: "font-family:'Source Serif 4',Georgia,serif;font-size:28px;line-height:30px;font-variant-numeric:tabular-nums;color:" + (hot ? '#9E2F1F' : '#141413') })),
      qtabs: [['Waiting', openN], ['Resolved', rows.length - openN]].map(([label, n], i) => ({ label, n: String(n), sel: String(S.qtab === i), pick: () => this.setState({ qtab: i }),
        style: 'position:relative;z-index:1;flex:1;height:34px;border:0;background:none;cursor:pointer;font-size:13px;font-weight:600;color:' + (S.qtab === i ? '#141413' : '#6F6E68') })),
      qInk: 'position:absolute;top:3px;bottom:3px;width:calc(50% - 3px);border-radius:9px;background:#FFFFFF;box-shadow:0 1px 3px rgba(20,20,19,.12);transition:left .3s cubic-bezier(.2,.8,.2,1);left:' + (S.qtab === 0 ? '3px' : '50%'),
      queue, qEmpty: queue.length === 0,
      reasons: REASONS.map(([l, n, c], i) => ({ l, n: String(n), bar: 'display:block;height:100%;border-radius:4px;transform-origin:left;animation:esBar .8s cubic-bezier(.2,.8,.2,1) ' + (0.3 + i * 0.08) + 's both;width:' + (n / top * 100) + '%;background:' + c })),
      gapsText: gaps === 0 ? 'No open knowledge gaps right now' : gaps === 1 ? '1 knowledge gap could be fixed with an answer' : gaps + ' knowledge gaps could be fixed with an answer',
      telHref: telHref(e[4]), noTel: !e[18] && telHref(e[4]) === '#',      // their number was hidden: nothing to call
      callHref: e[19] ? 'DashCall.dc.html?ref=' + encodeURIComponent(e[19]) : '', orderHref: 'DashOrders.dc.html' + (e[20] ? '?order=' + encodeURIComponent(e[20]) : ''),
      remindText: "We'll remind you at " + S.remindAt + '.',
      has: !!cur,
      detailStyle: 'background:#FFFFFF;border:1px solid #E8E6DC;border-radius:22px;overflow:hidden;animation:' + (S.gen % 2 ? 'esFadeB' : 'esFade') + ' .4s cubic-bezier(.2,.8,.2,1) both',
      d: { caller: e[3], first, phone: e[4], when: e[5], summary: e[8], order: e[11], quote: e[12], script: e[16],
        ini: (e[3] || '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase(), codeLabel: e[1] + ' · ' + e[2],
        status: cur && cur.st === 'taken' ? 'You are handling it' : cur && cur.open ? 'Waiting for a person' : 'Resolved',
        answered: e[9] ? 'You answered the transfer' : 'Transfer was missed', cb: e[10] ? 'Callback promised' : 'No callback promised',
        open: !!cur && cur.open, closed: !!cur && !cur.open, resolution: e[17] || S.resn[e[0]] || 'Resolved',
        clock: ago(waited), clockStyle: "font-family:'JetBrains Mono',monospace;font-size:24px;color:#9E2F1F",
        slaText: waited > e[14] ? 'past the ' + (e[14] / 60 >= 60 ? e[14] / 3600 + ' h' : e[14] / 60 + ' min') + ' target' : 'within target',
        head: 'padding:22px 24px;display:flex;flex-wrap:wrap;align-items:center;gap:16px;border-bottom:1px solid #EFEDE6;background:' + (cur && cur.open ? 'linear-gradient(90deg,#FBEDE9,#FFFFFF 70%)' : 'linear-gradient(90deg,#F1F5EC,#FFFFFF 70%)'),
        avatar: 'width:56px;height:56px;border-radius:18px;display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:700;background:' + C[e[1]][0] + ';color:' + C[e[1]][1],
        codeChip: 'display:inline-flex;align-items:center;height:28px;padding:0 10px;border-radius:999px;font-size:12px;font-weight:600;background:' + C[e[1]][0] + ';color:' + C[e[1]][1],
        chain: (e[15] || []).map(([t, sub, at, icon], i, arr) => { const last = i === arr.length - 1;
          return { t, sub, at, icon, row: 'position:relative;display:flex;gap:12px;align-items:flex-start;animation:esChain .4s cubic-bezier(.2,.8,.2,1) ' + (0.15 + i * 0.12) + 's both',
            dot: 'position:relative;z-index:1;width:20px;height:20px;flex:none;border-radius:50%;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 3px #FAF9F5;background:' + (last && cur && cur.open ? '#C2412D' : '#141413') + ';color:#FFFFFF' }; }) },
      res: resOpts.map((r) => ({ label: r, on: String(r === S.res), pick: () => this.setState({ res: r, noteErr: false }),
        style: 'height:36px;padding:0 14px;border-radius:999px;font-size:13px;font-weight:500;cursor:pointer;transition:all .15s;' + (r === S.res ? 'background:#1C1B19;color:#FAF9F5;border:1px solid #1C1B19' : 'background:#FFFFFF;color:#141413;border:1px solid #DEDBD0') })),
      note: S.note, setNote: (ev) => this.setState({ note: ev.target.value }), noteErr: S.noteErr, snoozed: S.snoozed,
      noteStyle: 'width:100%;box-sizing:border-box;padding:10px 12px;border-radius:10px;font-size:14px;resize:vertical;border:1px solid ' + (S.noteErr ? '#B3402F' : '#DEDBD0'),
      takeLabel: cur && cur.st === 'taken' ? 'You are on it' : "I'll take it",
      takeStyle: 'height:42px;padding:0 14px;border-radius:10px;font-weight:600;font-size:14px;cursor:pointer;' + (cur && cur.st === 'taken' ? 'background:#EEF3E8;color:#3F4B30;border:1px solid #C9D6BA' : 'background:#FFFFFF;color:#141413;border:1px solid #DEDBD0'),
      // claim it, so the team knows someone is on it
      take: () => { if (!cur || cur.st === 'taken' || S.busy) return; act('/take?call=false', 'Marked as yours.'); },
      // with the phone settings, the studio phone rings you and connects the caller; otherwise your own dialer opens
      callNow: async (ev) => {
        ev.preventDefault();
        if (S.busy) return;
        if (e[18]) {      // they have the app: it rings there, and you talk right here (lib/calls.js)
          this.setState({ busy: true });
          await callInApp(e[3], () => api('POST', '/escalations/' + encodeURIComponent(ref) + '/take?call=true'));
          await this.reload();
          this.setState({ busy: false });
          return;
        }
        const out = await act('/take?call=true');
        if (out && out.ringing) toast(this, 'Ringing your phone now. Answer it and we connect you to ' + first + '.');
        else if (out) window.location.href = telHref(e[4]);
      },
      snooze: async () => {
        const out = await act('/remind');
        if (out) this.setState({ snoozed: true, remindAt: out.at });
      },
      closeIt: async () => {
        if (!S.res) { this.setState({ noteErr: true }); return; }
        if (S.busy) return;
        this.setState({ busy: true, noteErr: false });
        try {
          await api('POST', '/escalations/' + encodeURIComponent(ref) + '/resolve', { resolution: S.res, note: S.note.trim() });
          this.setState({ status: Object.assign({}, this.state.status, { [ref]: 'closed' }), resn: Object.assign({}, this.state.resn, { [ref]: S.res }), note: '', res: null });
          await this.reload();
          toast(this, 'Marked resolved.');
        } catch (err) { toast(this, err.message, true); }
        this.setState({ busy: false });
      }
    };
  }
}

const CSS = "body{margin:0;background:#F6F4EE}\n.dw a{color:#B5532F}\n.dw button,.dw input,.dw textarea{font-family:Inter,Arial,sans-serif}\n.dw button:focus-visible,.dw a:focus-visible,.dw input:focus-visible,.dw textarea:focus-visible{outline:3px solid #B5532F;outline-offset:2px}\n@keyframes esUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}\n@keyframes esFade{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}\n@keyframes esFadeB{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}\n@keyframes esChain{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}\n@keyframes esLine{from{transform:scaleY(0)}to{transform:scaleY(1)}}\n@keyframes esStamp{0%{opacity:0;transform:scale(2.2) rotate(-14deg)}60%{opacity:1;transform:scale(.92) rotate(-8deg)}100%{transform:scale(1) rotate(-8deg)}}\n@keyframes esShake{0%,100%{transform:none}20%{transform:translateX(-3px)}40%{transform:translateX(3px)}60%{transform:translateX(-2px)}80%{transform:translateX(2px)}}\n@keyframes esBlink{0%,100%{opacity:1}50%{opacity:.35}}\n@keyframes esBar{from{transform:scaleX(0)}to{transform:scaleX(1)}}\n.dw .in{animation:esUp .5s cubic-bezier(.2,.8,.2,1) both}\n.dw .q{transition:transform .2s cubic-bezier(.2,.8,.2,1),box-shadow .2s,border-color .2s}\n.dw .q:hover{transform:translateY(-2px);box-shadow:0 12px 26px rgba(20,20,19,.08)}\n.dw .act{transition:background-color .15s,transform .15s}.dw .act:hover{transform:translateY(-1px)}\n@media (prefers-reduced-motion: reduce){.dw *{animation:none!important;transition:none!important}}";

export default class DashEscalations extends Component {
  render() {
    const __dc = this.renderVals() || {};
    return (<>
      <DcStyle css={CSS} />
      <div className="dw" style={{ display: "flex", alignItems: "stretch", background: "#F6F4EE", color: "#141413", fontFamily: "Inter, Arial, sans-serif", minHeight: "100vh" }}><div style={{ flex: "0 0 240px", background: "#1C1B19" }}><DashNav active="escalations" /></div><div style={{ flex: "1 1 0", minWidth: "0" }}><DashTop crumb="Escalations" /><main style={{ padding: "28px", maxWidth: "1200px", display: "flex", flexDirection: "column", gap: "18px" }}><header className="in" style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "12px 24px" }}><div style={{ flex: "1 1 360px" }}><h1 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "36px", lineHeight: "42px", letterSpacing: "-0.01em" }}>Escalations</h1><p style={{ margin: "6px 0 0", fontSize: "15px", color: "#5E5D59" }}>Calls Fin handed to a person. Oldest and most urgent first.</p></div><div style={{ display: "flex", gap: "10px" }}>{dcList(__dc.tops).map((t, $index) => (<React.Fragment key={$index}><div style={dcStyle(t?.box)}><span style={dcStyle(t?.num)}>{dcInterp(t?.v)}</span><span style={{ fontSize: "12px", color: "#6F6E68" }}>{dcInterp(t?.l)}</span></div></React.Fragment>))}</div></header><div style={{ display: "grid", gridTemplateColumns: "360px minmax(0, 1fr)", gap: "18px", alignItems: "start" }}><div className="in" style={{ animationDelay: "60ms", display: "flex", flexDirection: "column", gap: "12px" }}><div role="tablist" aria-label="Queue filter" style={{ position: "relative", display: "flex", padding: "3px", borderRadius: "12px", background: "#EDEAE2" }}><span aria-hidden="true" style={dcStyle(__dc.qInk)} />{dcList(__dc.qtabs).map((qt, $index) => (<React.Fragment key={$index}><button type="button" role="tab" aria-selected={qt?.sel} onClick={qt?.pick} style={dcStyle(qt?.style)}>{dcInterp(qt?.label)}{" "}<span style={{ fontVariantNumeric: "tabular-nums", opacity: ".7" }}>{dcInterp(qt?.n)}</span></button></React.Fragment>))}</div>{dcList(__dc.queue).map((e, $index) => (<React.Fragment key={$index}><button type="button" className="q" onClick={e?.pick} aria-current={e?.cur} style={dcStyle(e?.card)}><span style={{ position: "relative", width: "52px", height: "52px", flex: "none" }}><svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true" style={{ transform: "rotate(-90deg)" }}><circle cx="26" cy="26" r="22" fill="none" stroke="#F0EEE7" strokeWidth="4" /><circle cx="26" cy="26" r="22" fill="none" stroke={e?.ringC} strokeWidth="4" strokeLinecap="round" pathLength="100" strokeDasharray={e?.ring} style={{ transition: "stroke-dasharray 1s linear" }} /></svg><span style={dcStyle(e?.av)}>{dcInterp(e?.ini)}</span></span><span style={{ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "4px", textAlign: "left" }}><span style={{ display: "flex", alignItems: "center", gap: "6px" }}><b style={{ fontSize: "15px", fontWeight: "600" }}>{dcInterp(e?.caller)}</b><span style={dcStyle(e?.code)}>{dcInterp(e?.codeLabel)}</span></span><span style={{ fontSize: "13px", lineHeight: "18px", color: "#5E5D59" }}>{dcInterp(e?.short)}</span><span style={dcStyle(e?.ageStyle)}>{dcInterp(e?.age)}</span></span></button></React.Fragment>))}{(__dc.qEmpty) ? (<><div style={{ padding: "28px 18px", border: "1.5px dashed #C9D6BA", borderRadius: "16px", background: "#F6F9F2", textAlign: "center", fontSize: "14px", color: "#3F4B30" }}>Nobody is waiting. Nice work.</div></>) : null}<section aria-labelledby="why-t" style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "16px", padding: "16px", display: "flex", flexDirection: "column", gap: "10px" }}><h2 id="why-t" style={{ margin: "0", fontSize: "13px", fontWeight: "700", color: "#5E5D59" }}>Why Fin hands over, last 14 days</h2>{dcList(__dc.reasons).map((rs, $index) => (<React.Fragment key={$index}><div style={{ display: "grid", gridTemplateColumns: "112px minmax(0, 1fr) 22px", alignItems: "center", gap: "10px", fontSize: "12px" }}><span style={{ color: "#3D3D3A" }}>{dcInterp(rs?.l)}</span><span style={{ height: "8px", borderRadius: "4px", background: "#F4F2EC", overflow: "hidden" }}><span style={dcStyle(rs?.bar)} /></span><b style={{ fontWeight: "600", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{dcInterp(rs?.n)}</b></div></React.Fragment>))}<DcLink href="DashKnowledge.dc.html" style={{ fontSize: "12px", fontWeight: "600", textDecoration: "none" }}>{dcInterp(__dc.gapsText)}</DcLink></section></div>{(__dc.has) ? (<><section aria-label="Escalation detail" style={dcStyle(__dc.detailStyle)}><div style={dcStyle(__dc.d?.head)}><span style={dcStyle(__dc.d?.avatar)}>{dcInterp(__dc.d?.ini)}</span><div style={{ flex: "1 1 220px", minWidth: "0" }}><div style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "28px", lineHeight: "34px" }}>{dcInterp(__dc.d?.caller)}</div><div style={{ fontSize: "13px", color: "#5E5D59" }}>{dcInterp(__dc.d?.phone)}{" · "}{dcInterp(__dc.d?.when)}{" · "}{dcInterp(__dc.d?.status)}</div></div>{(__dc.d?.open) ? (<><div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "2px", marginRight: "6px" }}><span style={dcStyle(__dc.d?.clockStyle)}>{dcInterp(__dc.d?.clock)}</span><span style={{ fontSize: "11px", color: "#9E2F1F" }}>{dcInterp(__dc.d?.slaText)}</span></div></>) : null}</div><div style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: "18px", position: "relative" }}>{(__dc.d?.closed) ? (<><span aria-hidden="true" style={{ position: "absolute", right: "30px", top: "14px", padding: "6px 14px", border: "3px solid #5A6B44", borderRadius: "10px", color: "#5A6B44", fontSize: "16px", fontWeight: "800", letterSpacing: ".04em", animation: "esStamp .55s cubic-bezier(.2,.8,.2,1) both", background: "rgba(255,255,255,.85)" }}>RESOLVED</span></>) : null}<div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}><span style={dcStyle(__dc.d?.codeChip)}>{dcInterp(__dc.d?.codeLabel)}</span><span style={{ display: "inline-flex", alignItems: "center", height: "28px", padding: "0 10px", borderRadius: "999px", background: "#F2EFE8", fontSize: "12px", fontWeight: "500" }}>{dcInterp(__dc.d?.answered)}</span><span style={{ display: "inline-flex", alignItems: "center", height: "28px", padding: "0 10px", borderRadius: "999px", background: "#F2EFE8", fontSize: "12px", fontWeight: "500" }}>{dcInterp(__dc.d?.cb)}</span></div><p style={{ margin: "0", fontSize: "15px", lineHeight: "24px", color: "#3D3D3A" }} dir={dcDir(__dc.d?.summary)}>{dcInterp(__dc.d?.summary)}</p><div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: "14px" }}><div style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "16px", borderRadius: "16px", background: "#FAF9F5" }}><span style={{ fontSize: "11px", fontWeight: "700", color: "#8B897F" }}>How it got here</span><div style={{ position: "relative", display: "flex", flexDirection: "column", gap: "12px", paddingLeft: "4px" }}><span aria-hidden="true" style={{ position: "absolute", left: "13px", top: "10px", bottom: "10px", width: "2px", background: "#E8E6DC", transformOrigin: "top", animation: "esLine .8s cubic-bezier(.2,.8,.2,1) .1s both" }} />{dcList(__dc.d?.chain).map((c, $index) => (<React.Fragment key={$index}><div style={dcStyle(c?.row)}><span style={dcStyle(c?.dot)}><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={c?.icon} /></svg></span><span style={{ flex: "1", display: "flex", flexDirection: "column", gap: "1px" }}><span style={{ fontSize: "13px", fontWeight: "600" }}>{dcInterp(c?.t)}</span><span style={{ fontSize: "12px", color: "#6F6E68" }}>{dcInterp(c?.sub)}</span></span><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "11px", color: "#8B897F" }}>{dcInterp(c?.at)}</span></div></React.Fragment>))}</div></div><div style={{ display: "flex", flexDirection: "column", gap: "12px" }}><div style={{ padding: "14px 16px", borderLeft: "3px solid #D97757", background: "#FDF6F2", borderRadius: "0 14px 14px 0" }}><div style={{ fontSize: "11px", fontWeight: "700", color: "#8B897F", marginBottom: "4px" }}>Last thing they said</div><div style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "17px", lineHeight: "25px" }} dir={dcDir(__dc.d?.quote)}>{dcInterp(__dc.d?.quote)}</div></div><div style={{ padding: "14px 16px", border: "1px solid #EFEDE6", borderRadius: "14px" }}><div style={{ fontSize: "11px", fontWeight: "700", color: "#8B897F", marginBottom: "4px" }}>Related order</div><DcLink href={__dc.orderHref} style={{ fontSize: "14px", fontWeight: "600", textDecoration: "none" }}>{dcInterp(__dc.d?.order)}</DcLink></div><div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "14px 16px", borderRadius: "14px", background: "#F3F6FA" }}><div style={{ display: "flex", alignItems: "center", gap: "8px" }}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#38668F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg><span style={{ fontSize: "11px", fontWeight: "700", color: "#38668F" }}>What you could say</span></div><span style={{ fontSize: "13px", lineHeight: "20px", color: "#1E3A55" }}>{dcInterp(__dc.d?.script)}</span></div></div></div>{(__dc.d?.open) ? (<><div style={{ display: "flex", flexDirection: "column", gap: "12px", padding: "16px", borderRadius: "16px", border: "1px solid #E8E6DC" }}><div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}><DcLink href={__dc.telHref} onClick={__dc.callNow} className="act" aria-disabled={__dc.noTel ? "true" : undefined} tabIndex={__dc.noTel ? -1 : undefined} style={{ opacity: __dc.noTel ? 0.35 : 1, pointerEvents: __dc.noTel ? "none" : "auto", display: "inline-flex", alignItems: "center", gap: "8px", height: "42px", padding: "0 16px", borderRadius: "10px", background: "#B5532F", color: "#FFFFFF", textDecoration: "none", fontWeight: "600", fontSize: "14px" }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7" /></svg>{"Call " + dcText(__dc.d?.first) + " now"}</DcLink><button type="button" className="act" onClick={__dc.take} style={dcStyle(__dc.takeStyle)}>{dcInterp(__dc.takeLabel)}</button><button type="button" className="act" onClick={__dc.snooze} style={{ height: "42px", padding: "0 14px", border: "1px solid #DEDBD0", borderRadius: "10px", background: "#FFFFFF", fontWeight: "600", fontSize: "14px", color: "#141413", cursor: "pointer" }}>Remind me in 1 h</button>{__dc.callHref ? (<DcLink href={__dc.callHref} style={{ display: "inline-flex", alignItems: "center", height: "42px", padding: "0 6px", fontSize: "14px", fontWeight: "600", textDecoration: "none" }}>Read transcript</DcLink>) : null}</div><span style={{ fontSize: "13px", fontWeight: "600", marginTop: "4px" }}>How was it resolved?</span><div role="radiogroup" aria-label="Resolution" style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>{dcList(__dc.res).map((r, $index) => (<React.Fragment key={$index}><button type="button" role="radio" aria-checked={r?.on} onClick={r?.pick} style={dcStyle(r?.style)}>{dcInterp(r?.label)}</button></React.Fragment>))}</div><div style={{ display: "flex", gap: "8px", alignItems: "flex-start" }}><label style={{ flex: "1" }}><span style={{ position: "absolute", left: "-9999px" }}>Note for the team</span><textarea rows="2" value={__dc.note} onChange={__dc.setNote} placeholder="What happened? The team and Fin will see this." style={dcStyle(__dc.noteStyle)} /></label><button type="button" onClick={__dc.closeIt} style={{ height: "44px", padding: "0 18px", border: "0", borderRadius: "10px", background: "#1C1B19", color: "#FAF9F5", fontWeight: "600", fontSize: "14px", cursor: "pointer", whiteSpace: "nowrap" }}>Mark resolved</button></div>{(__dc.noteErr) ? (<><span style={{ fontSize: "13px", color: "#B3402F" }}>Pick how it was resolved first.</span></>) : null}{(__dc.snoozed) ? (<><span role="status" style={{ fontSize: "13px", color: "#5E5D59" }}>{dcInterp(__dc.remindText)}</span></>) : null}</div></>) : null}{(__dc.d?.closed) ? (<><div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "14px 16px", borderRadius: "14px", background: "#EEF3E8", fontSize: "14px" }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#5A6B44" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg><span>{"Resolved: "}<b style={{ fontWeight: "600" }}>{dcInterp(__dc.d?.resolution)}</b>{". Fin will mention this if "}{dcInterp(__dc.d?.first)}{" calls again."}</span></div></>) : null}</div></section></>) : null}</div></main></div></div>
    </>);
  }
}
DashEscalations.displayName = "DashEscalations";
DashEscalations.designTitle = "Dashboard: Escalations";
DashEscalations.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500&family=JetBrains+Mono:wght@500&display=swap"];
