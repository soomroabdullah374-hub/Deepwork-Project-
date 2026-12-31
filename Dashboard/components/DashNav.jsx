'use client';
/* eslint-disable */
// Generated from the DeepWork design file DashNav.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcLink, DcStyle, dcInterp, dcList, dcStyle } from '../lib/dc';
import Logo from './Logo';
import SetNumber from './SetNumber';
import { NavContext } from '../lib/nav';
import { api, screen, shareNav, toast } from '../lib/client';

export const DESIGN_PROPS = {"active":{"editor":"enum","options":["overview","orders","calls","live","escalations","inbox","knowledge","catalogue","agent","website","analytics","emails","settings"],"default":"overview"},"$preview":{"width":240,"height":900}};

// ---- logic (from the design) ----
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { closed: {}, q: '', on: null, menu: false }; }
  renderVals() {
    const s = this.state;
    const a = this.props.active ?? 'overview';
    // live data shared by every screen (lib/nav.jsx): counts, the signed-in person, Fin's status, call minutes
    const N = this.context || {};
    const C = N.counts || {};
    const F = N.fin || {};
    const M = N.minutes || { used: 0, limit: 1000, alert: 800, renews: '', renews_long: '', pace: 0 };
    const U = N.user || { name: '', role: '', ini: '' };
    const I = {
      overview: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
      orders: 'M9 2h6v4H9zM16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 12h6M9 16h6',
      calls: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z',
      live: 'M2 12h3l2-6 4 12 3-9 2 3h6',
      escalations: 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7',
      inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z',
      knowledge: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z',
      catalogue: 'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8zM7 7h.01',
      agent: 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3',
      website: 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20M2 12h20M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10 15 15 0 0 1 4-10z',
      analytics: 'M3 3v18h18M7 15l4-4 3 3 5-6',
      emails: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
      settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15.1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z'
    };
    // group: [label, accent, tint, items]
    const G = [
      ['Today', '#D97757', 'rgba(217,119,87,.16)', [['overview', 'Overview', 'DashOverview.dc.html'], ['live', 'Live calls', 'DashLive.dc.html', C.live || 0, 'live'], ['escalations', 'Escalations', 'DashEscalations.dc.html', C.escalations || 0, 'hot'], ['orders', 'Orders', 'DashOrders.dc.html', C.orders || 0, 'warm'], ['calls', 'Calls', 'DashCalls.dc.html'], ['inbox', 'Inbox', 'DashInbox.dc.html', C.inbox || 0, 'cool']]],
      ['Run the business', '#9AB07D', 'rgba(154,176,125,.16)', [['catalogue', 'Catalogue', 'DashCatalogue.dc.html'], ['knowledge', 'Knowledge base', 'DashKnowledge.dc.html'], ['agent', 'Agent', 'DashAgent.dc.html'], ['website', 'Website', 'DashWebsite.dc.html']]],
      ['Insight', '#9FC1E3', 'rgba(159,193,227,.16)', [['analytics', 'Analytics', 'DashAnalytics.dc.html'], ['emails', 'Email log', 'DashEmails.dc.html'], ['settings', 'Settings', 'DashSettings.dc.html']]]
    ];
    const KEY = { overview: 'O', live: 'L', escalations: 'E', orders: 'R', calls: 'C', inbox: 'I', catalogue: 'S', knowledge: 'K', agent: 'A', website: 'W', analytics: 'Y', emails: 'M', settings: ',' };
    const q = s.q.trim().toLowerCase();
    const CNT = { hot: 'background:#E0634F;color:#1C1B19;animation:snPulse 1.8s ease-out infinite', live: 'background:#D97757;color:#1C1B19', warm: 'background:rgba(241,180,156,.18);color:#F1B49C', cool: 'background:rgba(159,193,227,.18);color:#C9DAEA' };
    const fin = s.on === null ? !F.paused : s.on;
    let shown = 0;
    const groups = G.map(([label, acc, tint, items], gi) => {
      const list = items.filter((x) => !q || x[1].toLowerCase().includes(q));
      shown += list.length;
      const open = q ? list.length > 0 : !s.closed[gi];
      return { label, open, openStr: String(open),
        toggle: () => this.setState({ closed: Object.assign({}, s.closed, { [gi]: !s.closed[gi] }) }),
        labelStyle: 'display:flex;align-items:center;gap:8px;min-height:28px;padding:0 10px;border:0;background:transparent;cursor:pointer;font-size:11px;font-weight:700;letter-spacing:.02em;color:#8B897F;' + (q && !list.length ? 'display:none' : ''),
        dot: 'width:6px;height:6px;border-radius:2px;background:' + acc,
        chev: 'transition:transform .3s;transform:rotate(' + (open ? 0 : -90) + 'deg)',
        items: list.map(([id, l, href, count, kind], k) => { const on = id === a;
          return { label: l, href, key: KEY[id] || l[0], icon: I[id], current: on ? 'page' : 'false', isLive: kind === 'live' && fin && !!count, hasCount: !!count, count: count ? String(count) : '',
            style: 'position:relative;display:flex;align-items:center;gap:10px;min-height:40px;padding:0 8px 0 10px;border-radius:12px;font-size:14px;animation:snIn .35s cubic-bezier(.2,.8,.2,1) ' + (gi * 60 + k * 25) + 'ms both;' + (on ? 'background:' + tint + ';color:#FAF9F5;font-weight:600' : 'color:#C9C7BE;font-weight:500'),
            bar: on ? 'position:absolute;left:-12px;top:9px;bottom:9px;width:4px;border-radius:0 4px 4px 0;background:' + acc + ';box-shadow:0 0 12px ' + acc : 'display:none',
            tile: 'width:28px;height:28px;flex:0 0 28px;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;' + (on ? 'background:' + acc + ';color:#1C1B19;box-shadow:0 4px 12px ' + tint : 'background:' + tint + ';color:' + acc),
            countStyle: 'min-width:22px;height:20px;padding:0 7px;border-radius:999px;font-size:11px;font-weight:700;line-height:20px;text-align:center;box-sizing:border-box;' + (CNT[kind] || 'background:rgba(250,249,245,.1);color:#FAF9F5') }; }) };
    });
    const on = fin;
    const noLine = on && F.line === false; // switched on, but nothing to take calls with yet
    const busy = Math.min(C.live || 0, 5);
    const back = F.until && !F.forever ? new Date(F.until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
    const n0 = (v) => Number(v || 0).toLocaleString('en-US');
    const pct = (v) => Math.max(0, Math.min(100, (v / (M.limit || 1)) * 100)).toFixed(1) + '%';
    const toggleFin = async () => {
      const next = !on;
      this.setState({ on: next });
      try {
        await api('POST', '/agent/pause', next ? { minutes: 0 } : { until_resumed: true });
        shareNav(await screen('nav'));
        toast(this, next ? 'Fin is taking calls again' : 'Fin is paused. New calls go to voicemail');
      } catch (e) {
        toast(this, e.message || 'That did not work.', true);
      }
      this.setState({ on: null });
    };
    return {
      userName: U.name, userRole: U.role, ini: U.ini, menuAria: 'Account menu, ' + U.name,
      minUsed: n0(M.used), minLimit: n0(M.limit), minNo: M.limit, isOwner: U.role === 'Owner', minPct: pct(M.used), alertPct: pct(M.alert), alertTitle: 'Alert at ' + n0(M.alert),
      minAria: n0(M.used) + ' of ' + n0(M.limit) + ' call minutes used' + (M.renews_long ? ', renews ' + M.renews_long : ''),
      minNote: (M.renews ? 'Renews ' + M.renews + ' · ' : '') + 'on pace for ' + n0(M.pace),
      q: s.q, setQ: (e) => this.setState({ q: e.target.value }),
      groups, none: !!q && shown === 0,
      statusCard: 'display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:16px;border:1px solid ' + (on && !noLine ? 'rgba(154,176,125,.25)' : 'rgba(232,194,106,.3)') + ';background:' + (on && !noLine ? 'rgba(154,176,125,.08)' : 'rgba(232,194,106,.08)') + ';transition:background-color .3s,border-color .3s',
      statusDot: 'width:9px;height:9px;flex:0 0 9px;border-radius:50%;background:' + (on && !noLine ? '#9AB07D;animation:snPulseG 1.8s ease-out infinite' : '#E8C26A'),
      statusTitle: !on ? 'Fin is paused' : noLine ? 'No calls yet' : 'Fin is online',
      statusSub: noLine ? 'Add the keys for calls on the server' : on ? busy + ' of 5 lines busy, version ' + (F.version || 1) : back ? 'Back at ' + back + ', calls go to voicemail' : 'New calls go to voicemail',
      onStr: String(on), toggleFin,
      swTrack: 'position:relative;width:38px;height:22px;flex:0 0 38px;border:0;border-radius:999px;cursor:pointer;padding:0;transition:background-color .25s;background:' + (on ? '#9AB07D' : '#4A4945'),
      swKnob: 'position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#FAF9F5;transform:translateX(' + (on ? 16 : 0) + 'px)',
      linesAria: !on ? 'All lines paused' : busy === 0 ? 'All 5 lines free' : busy === 5 ? 'All 5 lines busy' : (busy === 1 ? 'Line 1 busy' : busy === 2 ? 'Lines 1 and 2 busy' : 'Lines 1 to ' + busy + ' busy') + ', ' + (busy === 4 ? 'line 5 free' : 'lines ' + (busy + 1) + ' to 5 free'),
      lines: Array.from({ length: 5 }, (_, i) => 'flex:1;height:6px;border-radius:4px;transition:background-color .3s;background:' + (!on ? '#3A3934' : i < busy ? '#D97757;animation:snBusy 1.4s ease-in-out ' + (i * 0.3) + 's infinite' : 'rgba(154,176,125,.35)')),
      menu: s.menu, menuStr: String(s.menu), toggleMenu: () => this.setState({ menu: !s.menu })
    };
  }
}

const CSS = "body{margin:0;background:#1C1B19}\n.sn a{text-decoration:none}\n.sn button,.sn input{font:inherit}\n.sn :focus-visible{outline:2px solid #F1B49C;outline-offset:2px;border-radius:10px}\n.sn input:focus{outline:none;border-color:#5E5D59!important;background:#2A2925!important}\n@keyframes snIn{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}\n@keyframes snWave{0%,100%{transform:scaleY(.3)}50%{transform:scaleY(1)}}\n@keyframes snPulse{0%{box-shadow:0 0 0 0 rgba(224,99,79,.6)}100%{box-shadow:0 0 0 7px rgba(224,99,79,0)}}\n@keyframes snPulseG{0%{box-shadow:0 0 0 0 rgba(154,176,125,.6)}100%{box-shadow:0 0 0 7px rgba(154,176,125,0)}}\n@keyframes snBusy{0%,100%{opacity:1}50%{opacity:.45}}\n@keyframes snPop{from{opacity:0;transform:translateY(8px) scale(.97)}to{opacity:1;transform:none}}\n.sn .it{transition:background-color .2s,color .2s}\n.sn .it:hover{background:rgba(250,249,245,.06);color:#FAF9F5}\n.sn .it .tile{transition:transform .25s cubic-bezier(.2,.8,.2,1),background-color .25s}\n.sn .it:hover .tile{transform:scale(1.08) rotate(-4deg)}\n.sn .gl{transition:color .2s}.sn .gl:hover{color:#FAF9F5}\n.sn .ub{transition:background-color .2s}.sn .ub:hover{background:rgba(250,249,245,.06)}\n.sn .sw span{transition:transform .25s cubic-bezier(.2,.8,.2,1)}\n.sn .it .kb{opacity:0;transform:translateX(4px);transition:opacity .2s,transform .2s}\n.sn .it:hover .kb{opacity:1;transform:none}\n.sn .it:hover .cnt{opacity:0}\n.sn .cnt{transition:opacity .2s}\n@keyframes snFill{from{width:0}}\n@media (prefers-reduced-motion: reduce){.sn *{animation:none!important;transition:none!important}}";

export default class DashNav extends Component {
  render() {
    const __dc = this.renderVals() || {};
    return (<>
      <DcStyle css={CSS} />
      <nav className="sn" aria-label="Dashboard" style={{ position: "relative", width: "240px", boxSizing: "border-box", minHeight: "900px", padding: "16px 12px 14px", background: "#1C1B19", color: "#EDEBE4", fontFamily: "Inter, Arial, sans-serif", display: "flex", flexDirection: "column", gap: "14px", borderRight: "1px solid #2A2925" }}><DcLink href="DashOverview.dc.html" aria-label="DeepWork operations, overview" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", padding: "4px 6px 4px 8px", color: "#FAF9F5" }}><Logo size="24" variant="wordmark" tone="dark" live="true" /><span style={{ display: "inline-flex", alignItems: "center", height: "22px", padding: "0 8px", borderRadius: "999px", background: "rgba(217,119,87,.16)", color: "#F1B49C", fontSize: "11px", fontWeight: "600", letterSpacing: ".01em" }}>Operations</span></DcLink><label style={{ position: "relative", display: "block" }}><span style={{ position: "absolute", left: "-9999px" }}>Filter the menu</span><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#8B897F" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" style={{ position: "absolute", left: "12px", top: "11px" }}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg><input type="search" value={__dc.q} onChange={__dc.setQ} placeholder="Jump to" style={{ width: "100%", boxSizing: "border-box", height: "38px", padding: "0 44px 0 34px", border: "1px solid #34332F", borderRadius: "12px", background: "#242320", color: "#FAF9F5", fontSize: "13px" }} /><span aria-hidden="true" style={{ position: "absolute", right: "8px", top: "9px", height: "20px", padding: "0 6px", borderRadius: "6px", border: "1px solid #3A3934", color: "#A8A69D", fontSize: "11px", lineHeight: "20px" }}>⌘K</span></label><div style={{ display: "flex", flexDirection: "column", gap: "12px", flex: "1" }}>{dcList(__dc.groups).map((g, $index) => (<React.Fragment key={$index}><div style={{ display: "flex", flexDirection: "column", gap: "2px" }}><button type="button" className="gl" onClick={g?.toggle} aria-expanded={g?.openStr} style={dcStyle(g?.labelStyle)}><span style={dcStyle(g?.dot)} aria-hidden="true" /><span style={{ flex: "1", textAlign: "left" }}>{dcInterp(g?.label)}</span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={dcStyle(g?.chev)}><path d="m6 9 6 6 6-6" /></svg></button>{(g?.open) ? (<>{dcList(g?.items).map((it, $index) => (<React.Fragment key={$index}><DcLink href={it?.href} className="it" aria-current={it?.current} style={dcStyle(it?.style)}><span style={dcStyle(it?.bar)} aria-hidden="true" /><span className="tile" style={dcStyle(it?.tile)} aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={it?.icon} /></svg></span><span style={{ flex: "1" }}>{dcInterp(it?.label)}</span>{(it?.isLive) ? (<><span aria-hidden="true" style={{ display: "inline-flex", alignItems: "center", gap: "2px", height: "12px", marginRight: "2px" }}><span style={{ width: "2px", height: "100%", borderRadius: "2px", background: "#D97757", animation: "snWave .7s ease-in-out infinite" }} /><span style={{ width: "2px", height: "100%", borderRadius: "2px", background: "#D97757", animation: "snWave .7s ease-in-out .15s infinite" }} /><span style={{ width: "2px", height: "100%", borderRadius: "2px", background: "#D97757", animation: "snWave .7s ease-in-out .3s infinite" }} /></span></>) : null}<span style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "flex-end", minWidth: "34px" }}>{(it?.hasCount) ? (<><span className="cnt" style={dcStyle(it?.countStyle)}>{dcInterp(it?.count)}</span></>) : null}<span className="kb" aria-hidden="true" style={{ position: "absolute", right: "0", display: "inline-flex", gap: "2px" }}><span style={{ height: "18px", minWidth: "16px", padding: "0 4px", boxSizing: "border-box", borderRadius: "5px", border: "1px solid #44433E", color: "#A8A69D", fontSize: "10px", fontWeight: "600", lineHeight: "16px", textAlign: "center" }}>G</span><span style={{ height: "18px", minWidth: "16px", padding: "0 4px", boxSizing: "border-box", borderRadius: "5px", border: "1px solid #44433E", color: "#FAF9F5", fontSize: "10px", fontWeight: "600", lineHeight: "16px", textAlign: "center" }}>{dcInterp(it?.key)}</span></span></span></DcLink></React.Fragment>))}</>) : null}</div></React.Fragment>))}{(__dc.none) ? (<><span style={{ padding: "8px 10px", fontSize: "13px", color: "#A8A69D" }}>{"Nothing matches \""}{dcInterp(__dc.q)}{"\""}</span></>) : null}</div><div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "12px", borderRadius: "16px", background: "#242320", border: "1px solid #2F2E2A" }}><div style={{ display: "flex", alignItems: "baseline", gap: "6px" }}><span style={{ flex: "1", fontSize: "12px", fontWeight: "600", color: "#EDEBE4" }}>Call minutes</span><span style={{ fontSize: "12px", color: "#A8A69D" }}><b style={{ color: "#FAF9F5", fontWeight: "700" }}>{__dc.minUsed}</b>{" of "}<SetNumber text={__dc.minLimit} can={__dc.isOwner} dark field="minutes_limit" value={__dc.minNo} min={10} max={1000000} label="Call minutes a month" hint="A note tells you when 80% are used. Calls go on after that." saved="Call minutes saved" /></span></div><div style={{ position: "relative", height: "8px", borderRadius: "6px", background: "#34332F", overflow: "hidden" }} role="img" aria-label={__dc.minAria}><span style={{ position: "absolute", left: "0", top: "0", bottom: "0", width: __dc.minPct, borderRadius: "6px", background: "linear-gradient(90deg,#D97757,#F1B49C)", animation: "snFill 1.2s cubic-bezier(.2,.8,.2,1) .3s both" }} /><span style={{ position: "absolute", left: __dc.alertPct, top: "-2px", bottom: "-2px", width: "2px", background: "#5E5D59" }} title={__dc.alertTitle} /></div><span style={{ fontSize: "11px", color: "#8B897F" }}>{__dc.minNote}</span></div><div style={dcStyle(__dc.statusCard)}><div style={{ display: "flex", alignItems: "center", gap: "10px" }}><span style={dcStyle(__dc.statusDot)} aria-hidden="true" /><span style={{ flex: "1", display: "flex", flexDirection: "column", gap: "1px" }}><span style={{ fontSize: "13px", fontWeight: "700", color: "#FAF9F5" }}>{dcInterp(__dc.statusTitle)}</span><span style={{ fontSize: "11px", color: "#A8A69D" }}>{dcInterp(__dc.statusSub)}</span></span><button type="button" role="switch" className="sw" aria-checked={__dc.onStr} aria-label="Fin takes new calls" onClick={__dc.toggleFin} style={dcStyle(__dc.swTrack)}><span style={dcStyle(__dc.swKnob)} /></button></div><div style={{ display: "flex", gap: "5px" }} aria-label={__dc.linesAria}>{dcList(__dc.lines).map((l, $index) => (<React.Fragment key={$index}><span style={dcStyle(l)} /></React.Fragment>))}</div></div><div style={{ position: "relative" }}><button type="button" className="ub" onClick={__dc.toggleMenu} aria-expanded={__dc.menuStr} aria-label={__dc.menuAria} style={{ width: "100%", display: "flex", alignItems: "center", gap: "10px", padding: "8px", border: "0", borderRadius: "14px", background: "transparent", color: "#FAF9F5", cursor: "pointer", textAlign: "left" }}><span style={{ position: "relative", width: "34px", height: "34px", flex: "0 0 34px", borderRadius: "11px", background: "#F1B49C", color: "#1C1B19", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: "700", fontSize: "12px" }}>{__dc.ini}<span style={{ position: "absolute", right: "-2px", bottom: "-2px", width: "10px", height: "10px", borderRadius: "50%", background: "#9AB07D", border: "2px solid #1C1B19" }} /></span><span style={{ flex: "1", display: "flex", flexDirection: "column", gap: "1px" }}><span style={{ fontSize: "13px", fontWeight: "600" }}>{__dc.userName}</span><span style={{ fontSize: "11px", color: "#A8A69D" }}>{__dc.userRole}</span></span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#A8A69D" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="5" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="12" cy="19" r="1" /></svg></button>{(__dc.menu) ? (<><div style={{ position: "absolute", left: "0", right: "0", bottom: "58px", padding: "6px", borderRadius: "16px", background: "#2A2925", border: "1px solid #3A3934", boxShadow: "0 20px 40px rgba(0,0,0,.4)", display: "flex", flexDirection: "column", animation: "snPop .25s cubic-bezier(.2,.8,.2,1) both" }}><DcLink href="DashSettings.dc.html" className="ub" style={{ display: "flex", alignItems: "center", minHeight: "38px", padding: "0 10px", borderRadius: "10px", color: "#EDEBE4", fontSize: "13px" }}>Settings</DcLink><DcLink href="Main.dc.html" className="ub" style={{ display: "flex", alignItems: "center", minHeight: "38px", padding: "0 10px", borderRadius: "10px", color: "#EDEBE4", fontSize: "13px" }}>View the website</DcLink><DcLink href="DashLogin.dc.html?signout=1" className="ub" style={{ display: "flex", alignItems: "center", minHeight: "38px", padding: "0 10px", borderRadius: "10px", color: "#F1B49C", fontSize: "13px" }}>Sign out</DcLink></div></>) : null}</div></nav>
    </>);
  }
}
DashNav.contextType = NavContext;
DashNav.displayName = "DashNav";
DashNav.designTitle = "Dashboard sidebar";
DashNav.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Source+Serif+4:opsz,wght@8..60,500;8..60,600&display=swap"];
