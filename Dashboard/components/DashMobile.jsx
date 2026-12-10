'use client';
/* eslint-disable */
// Generated from the DeepWork design file DashMobile.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcLink, DcStyle, dcInterp, dcList, dcStyle } from '../lib/dc';
import Logo from './Logo';

export const DESIGN_PROPS = {"$preview":{"width":390,"height":1000}};

// ---- logic (from the design) ----
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { taken: false, secs: 102 }; }
  componentDidMount() { this.t = setInterval(() => this.setState({ secs: this.state.secs + 1 }), 1000); }
  componentWillUnmount() { clearInterval(this.t); }
  renderVals() {
    const s = this.state.secs;
    const T = { 'Needs review': ['#FBF3DF', '#7A5C0E'], 'New': ['#E4EEF7', '#38668F'] };
    const tabs = [
      ['Home', 'DashMobile.dc.html', 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z', true],
      ['Live', 'DashLive.dc.html', 'M2 12h3l2-6 4 12 3-9 2 3h6'],
      ['People', 'DashEscalations.dc.html', 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7'],
      ['Orders', 'DashOrders.dc.html', 'M9 2h6v4H9zM16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2'],
      ['More', 'DashSettings.dc.html', 'M4 6h16M4 12h16M4 18h16']
    ];
    return {
      bars: Array.from({ length: 28 }, (_, k) => 'flex:1;height:100%;border-radius:2px;transform-origin:center;background:#E8926F;animation:dmWave ' + (0.7 + ((k * 23) % 50) / 100) + 's ease-in-out ' + (((k * 41) % 70) / 100) + 's infinite'),
      banner: !this.state.taken, taken: this.state.taken, take: () => this.setState({ taken: true }),
      clock: String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'),
      kpis: [
        { l: 'Orders today', v: '4', s: '1 by phone', href: 'DashOrders.dc.html' }, { l: 'Open orders', v: '49', s: '10 need review', warn: true, href: 'DashOrders.dc.html' },
        { l: 'Calls today', v: '7', s: '6 answered', good: true, href: 'DashCalls.dc.html' }, { l: 'Waiting on you', v: '2', s: '1 callback owed', bad: true, href: 'DashEscalations.dc.html' }
      ].map((k) => ({ ...k, vs: "font-family:'Source Serif 4',Georgia,serif;font-size:32px;line-height:36px;color:" + (k.bad ? '#9E2F1F' : '#141413'), ss: 'font-size:12px;font-weight:600;color:' + (k.bad ? '#9E2F1F' : k.warn ? '#7A5C0E' : k.good ? '#5A6B44' : '#5E5D59') })),
      orders: [['Maria Costa', 'Needs review', '20:33', 'Quote'], ['Sana Malik', 'New', '12:09', '$340'], ['Bilal Ahmed', 'Needs review', '18:54', '$5,200'], ['James Wright', 'New', '10:52', '$150']].map(([cust, status, when, total]) => ({
        cust, status, when, total, ini: cust.split(' ').map((w) => w[0]).join(''),
        av: 'width:36px;height:36px;border-radius:12px;flex:none;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;background:' + T[status][0] + ';color:' + T[status][1] })),
      tabs: tabs.map(([label, href, icon, cur]) => ({ label, href, icon, cur: cur ? 'page' : 'false',
        style: 'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:52px;border-radius:12px;text-decoration:none;font-size:11px;font-weight:600;' + (cur ? 'color:#B5532F;background:#FBF1EC' : 'color:#5E5D59') }))
    };
  }
}

const CSS = "body{margin:0}\n.dwmo button:focus-visible,.dwmo a:focus-visible{outline:3px solid #E8A488;outline-offset:2px}\n@keyframes dmWave{0%,100%{transform:scaleY(.25)}50%{transform:scaleY(1)}}\n@keyframes dmUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}\n.dwmo .in{animation:dmUp .5s cubic-bezier(.2,.8,.2,1) both}\n@media (prefers-reduced-motion: reduce){.dwmo *{animation:none!important}}";

export default class DashMobile extends Component {
  render() {
    const __dc = this.renderVals() || {};
    return (<>
      <DcStyle css={CSS} />
      <div className="dwmo" style={{ width: "100%", minHeight: "100vh", background: "#F6F4EE", color: "#141413", fontFamily: "Inter, Arial, sans-serif" }}><header style={{ background: "#1C1B19", color: "#FAF9F5", padding: "16px 16px 20px", borderRadius: "0 0 24px 24px", display: "flex", flexDirection: "column", gap: "16px" }}><div style={{ display: "flex", alignItems: "center", gap: "10px" }}><Logo size="26" variant="mark" tone="dark" live="true" /><span style={{ flex: "1", fontSize: "13px", color: "#A8A69D" }}>Thursday · 22:34</span><span style={{ width: "32px", height: "32px", borderRadius: "50%", background: "#F6E4DB", color: "#8A3E22", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "12px", fontWeight: "600" }}>AK</span></div><h1 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "28px", lineHeight: "34px" }}>Good evening, Amina</h1><DcLink href="DashLive.dc.html" style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "14px", borderRadius: "16px", background: "rgba(217,119,87,.12)", border: "1px solid rgba(217,119,87,.3)", color: "#FAF9F5", textDecoration: "none" }}><div style={{ display: "flex", alignItems: "center", gap: "8px" }}><span style={{ fontSize: "13px", fontWeight: "600" }}>2 calls live</span><span style={{ marginLeft: "auto", fontSize: "12px", color: "#F1B49C" }}>3 lines free</span></div><div aria-hidden="true" style={{ display: "flex", alignItems: "center", gap: "3px", height: "26px" }}>{dcList(__dc.bars).map((b, $index) => (<React.Fragment key={$index}><span style={dcStyle(b)} /></React.Fragment>))}</div></DcLink></header>{(__dc.banner) ? (<><div className="in" role="alert" style={{ margin: "14px 16px 0", padding: "14px", borderRadius: "16px", background: "#FFFFFF", border: "1.5px solid #E5A99A", display: "flex", flexDirection: "column", gap: "12px" }}><div style={{ display: "flex", gap: "10px", alignItems: "center" }}><span style={{ width: "36px", height: "36px", borderRadius: "12px", background: "#FBEDE9", color: "#9E2F1F", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "13px", fontWeight: "600" }}>AS</span><span style={{ flex: "1", display: "flex", flexDirection: "column" }}><b style={{ fontSize: "14px" }}>Ali Siddiqui needs you</b><span style={{ fontSize: "12px", color: "#5E5D59" }}>E7 angry caller · order late</span></span><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "12px", color: "#9E2F1F" }}>{dcInterp(__dc.clock)}</span></div><div style={{ display: "flex", gap: "8px" }}><DcLink href="DashEscalations.dc.html" style={{ flex: "1", display: "flex", alignItems: "center", justifyContent: "center", height: "44px", borderRadius: "12px", border: "1px solid #DEDBD0", color: "#141413", textDecoration: "none", fontWeight: "600", fontSize: "14px" }}>Details</DcLink><button type="button" onClick={__dc.take} style={{ flex: "1", height: "44px", border: "0", borderRadius: "12px", background: "#B5532F", color: "#FFFFFF", fontFamily: "Inter, Arial, sans-serif", fontWeight: "600", fontSize: "14px" }}>I'll take it</button></div></div></>) : null}{(__dc.taken) ? (<><div role="status" className="in" style={{ margin: "14px 16px 0", padding: "12px 14px", borderRadius: "14px", background: "#EEF3E8", fontSize: "14px" }}>Ringing your phone for Ali Siddiqui…</div></>) : null}<main style={{ padding: "14px 16px 20px", display: "flex", flexDirection: "column", gap: "14px" }}><div className="in" style={{ animationDelay: "80ms", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "10px" }}>{dcList(__dc.kpis).map((k, $index) => (<React.Fragment key={$index}><DcLink href={k?.href} style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "16px", padding: "14px", display: "flex", flexDirection: "column", gap: "4px", textDecoration: "none", color: "#141413" }}><span style={{ fontSize: "12px", color: "#5E5D59", fontWeight: "500" }}>{dcInterp(k?.l)}</span><span style={dcStyle(k?.vs)}>{dcInterp(k?.v)}</span><span style={dcStyle(k?.ss)}>{dcInterp(k?.s)}</span></DcLink></React.Fragment>))}</div><h2 style={{ margin: "4px 0 0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "20px" }}>Latest orders</h2><div className="in" style={{ animationDelay: "160ms", background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "18px", overflow: "hidden" }}>{dcList(__dc.orders).map((o, $index) => (<React.Fragment key={$index}><DcLink href="DashOrders.dc.html" style={{ display: "flex", alignItems: "center", gap: "12px", padding: "12px 14px", borderBottom: "1px solid #F0EEE7", color: "#141413", textDecoration: "none" }}><span style={dcStyle(o?.av)}>{dcInterp(o?.ini)}</span><span style={{ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "2px" }}><span style={{ fontSize: "14px", fontWeight: "600" }}>{dcInterp(o?.cust)}</span><span style={{ fontSize: "12px", color: "#5E5D59" }}>{dcInterp(o?.status)}{" · "}{dcInterp(o?.when)}</span></span><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "17px" }}>{dcInterp(o?.total)}</span></DcLink></React.Fragment>))}</div></main><nav aria-label="Dashboard" style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", padding: "6px 6px 10px", background: "#FFFFFF", borderTop: "1px solid #E8E6DC" }}>{dcList(__dc.tabs).map((t, $index) => (<React.Fragment key={$index}><DcLink href={t?.href} aria-current={t?.cur} style={dcStyle(t?.style)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={t?.icon} /></svg>{dcInterp(t?.label)}</DcLink></React.Fragment>))}</nav></div>
    </>);
  }
}
DashMobile.displayName = "DashMobile";
DashMobile.designTitle = "Dashboard on a phone";
DashMobile.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600&family=JetBrains+Mono:wght@500&display=swap"];
