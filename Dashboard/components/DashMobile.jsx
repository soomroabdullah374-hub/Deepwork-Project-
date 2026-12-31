'use client';
/* eslint-disable */
// Generated from the DeepWork design file DashMobile.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcLink, DcStyle, dcInterp, dcList, dcStyle } from '../lib/dc';
import { callInApp } from '../lib/calls';
import { NavContext } from '../lib/nav';
import { attachData, api, screen, shareNav, toast } from '../lib/client';
import Logo from './Logo';

export const DESIGN_PROPS = {"$preview":{"width":390,"height":1000}};

// ---- logic (from the design) ----
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { taken: null, secs: 0 }; }
  componentDidMount() { this.t = setInterval(() => this.setState({ secs: this.state.secs + 1 }), 1000); attachData(this, 'mobile'); this.poll(30000); }
  componentWillUnmount() { clearInterval(this.t); if (this.stopData) this.stopData(); }
  renderVals() {
    const S = this.state;
    const D = S.api || this.props.data || {};
    const N = this.context || {};
    const B = (N.top || {}).banner;
    const CK = N.clock || { sec: 0 };
    if (this._n !== N) { this._n = N; this._nSecs = S.secs; }
    const since = S.secs - (this._nSecs || 0);
    const s = B ? Math.max(0, B.wait + since) : 0;
    const tk = S.taken;
    const ini = (name) => String(name || '').split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
    const tday = ((CK.sec || 0) + since) % 86400;
    const L = D.lines || { live: 0, free: 5 };
    const T = { 'Needs review': ['#FBF3DF', '#7A5C0E'], 'New': ['#E4EEF7', '#38668F'], 'Confirmed': ['#EEF3E8', '#5A6B44'], 'In progress': ['#FBEDE6', '#8A3E22'], 'In review': ['#F3EEF8', '#5E4A7A'], 'Delivered': ['#EEF3E8', '#5A6B44'] };
    const tabs = [
      ['Home', 'DashMobile.dc.html', 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z', true],
      ['Live', 'DashLive.dc.html', 'M2 12h3l2-6 4 12 3-9 2 3h6'],
      ['People', 'DashEscalations.dc.html', 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7'],
      ['Orders', 'DashOrders.dc.html', 'M9 2h6v4H9zM16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2'],
      ['More', 'DashSettings.dc.html', 'M4 6h16M4 12h16M4 18h16']
    ];
    return {
      bars: Array.from({ length: 28 }, (_, k) => 'flex:1;height:100%;border-radius:2px;transform-origin:center;background:#E8926F;animation:dmWave ' + (0.7 + ((k * 23) % 50) / 100) + 's ease-in-out ' + (((k * 41) % 70) / 100) + 's infinite'),
      banner: !!B && !tk, taken: !!tk,
      take: async () => {
        if (!B) return;
        const mine = { ref: B.ref, name: B.name };
        if (B.app) {      // a customer in the app: you talk right here (lib/calls.js)
          await callInApp(B.name, () => api('POST', '/escalations/' + encodeURIComponent(mine.ref) + '/take'));
          screen('nav').then(shareNav).catch(() => {});
          return;
        }
        this.setState({ taken: mine });
        try { const r = await api('POST', '/escalations/' + encodeURIComponent(mine.ref) + '/take'); this.setState({ taken: Object.assign({}, mine, { ringing: !!r.ringing }) }); }
        catch (e) { this.setState({ taken: null }); toast(this, e.message || 'That did not work.', true); }
        screen('nav').then(shareNav).catch(() => {});
      },
      takenText: !tk ? '' : tk.ringing === false ? "You have it. Call " + tk.name + " back from Escalations." : 'Ringing your phone for ' + tk.name + '…',
      clock: (s >= 3600 ? Math.floor(s / 3600) + ':' + String(Math.floor((s % 3600) / 60)).padStart(2, '0') : String(Math.floor(s / 60)).padStart(2, '0')) + ':' + String(s % 60).padStart(2, '0'),
      banIni: B ? ini(B.name) : '', banTitle: B ? B.name + ' needs you' : '',
      banHref: 'DashEscalations.dc.html' + (B ? '?ref=' + encodeURIComponent(B.ref) : ''),
      banSub: B ? ((B.rule ? B.rule + ' ' : '') + String(B.short || '').replace(/\.\s+/g, ' · ').replace(/^./, (c) => c.toLowerCase())) : '',
      dayTime: (D.day || '') + ' · ' + String(Math.floor(tday / 3600)).padStart(2, '0') + ':' + String(Math.floor((tday % 3600) / 60)).padStart(2, '0'),
      me: ini((N.user || {}).name), hello: D.hello || '',
      liveText: L.live + (L.live === 1 ? ' call live' : ' calls live'), freeText: L.free + (L.free === 1 ? ' line free' : ' lines free'),
      kpis: (D.kpis || []).map((k) => ({ ...k, vs: "font-family:'Source Serif 4',Georgia,serif;font-size:32px;line-height:36px;color:" + (k.bad ? '#9E2F1F' : '#141413'), ss: 'font-size:12px;font-weight:600;color:' + (k.bad ? '#9E2F1F' : k.warn ? '#7A5C0E' : k.good ? '#5A6B44' : '#5E5D59') })),
      orders: (D.orders || []).map(([cust, status, when, total, num]) => ({
        cust, status, when, total, ini: ini(cust), href: num ? 'DashOrders.dc.html?order=' + encodeURIComponent(num) : 'DashOrders.dc.html',
        av: 'width:36px;height:36px;border-radius:12px;flex:none;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;background:' + (T[status] || T.New)[0] + ';color:' + (T[status] || T.New)[1] })),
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
      <div className="dwmo" style={{ width: "100%", minHeight: "100vh", background: "#F6F4EE", color: "#141413", fontFamily: "Inter, Arial, sans-serif" }}><header style={{ background: "#1C1B19", color: "#FAF9F5", padding: "16px 16px 20px", borderRadius: "0 0 24px 24px", display: "flex", flexDirection: "column", gap: "16px" }}><div style={{ display: "flex", alignItems: "center", gap: "10px" }}><Logo size="26" variant="mark" tone="dark" live="true" /><span style={{ flex: "1", fontSize: "13px", color: "#A8A69D" }}>{__dc.dayTime}</span><span style={{ width: "32px", height: "32px", borderRadius: "50%", background: "#F6E4DB", color: "#8A3E22", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "12px", fontWeight: "600" }}>{__dc.me}</span></div><h1 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "28px", lineHeight: "34px" }}>{__dc.hello}</h1><DcLink href="DashLive.dc.html" style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "14px", borderRadius: "16px", background: "rgba(217,119,87,.12)", border: "1px solid rgba(217,119,87,.3)", color: "#FAF9F5", textDecoration: "none" }}><div style={{ display: "flex", alignItems: "center", gap: "8px" }}><span style={{ fontSize: "13px", fontWeight: "600" }}>{__dc.liveText}</span><span style={{ marginLeft: "auto", fontSize: "12px", color: "#F1B49C" }}>{__dc.freeText}</span></div><div aria-hidden="true" style={{ display: "flex", alignItems: "center", gap: "3px", height: "26px" }}>{dcList(__dc.bars).map((b, $index) => (<React.Fragment key={$index}><span style={dcStyle(b)} /></React.Fragment>))}</div></DcLink></header>{(__dc.banner) ? (<><div className="in" role="alert" style={{ margin: "14px 16px 0", padding: "14px", borderRadius: "16px", background: "#FFFFFF", border: "1.5px solid #E5A99A", display: "flex", flexDirection: "column", gap: "12px" }}><div style={{ display: "flex", gap: "10px", alignItems: "center" }}><span style={{ width: "36px", height: "36px", borderRadius: "12px", background: "#FBEDE9", color: "#9E2F1F", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "13px", fontWeight: "600" }}>{__dc.banIni}</span><span style={{ flex: "1", display: "flex", flexDirection: "column" }}><b style={{ fontSize: "14px" }}>{__dc.banTitle}</b><span style={{ fontSize: "12px", color: "#5E5D59" }}>{__dc.banSub}</span></span><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "12px", color: "#9E2F1F" }}>{dcInterp(__dc.clock)}</span></div><div style={{ display: "flex", gap: "8px" }}><DcLink href={__dc.banHref} style={{ flex: "1", display: "flex", alignItems: "center", justifyContent: "center", height: "44px", borderRadius: "12px", border: "1px solid #DEDBD0", color: "#141413", textDecoration: "none", fontWeight: "600", fontSize: "14px" }}>Details</DcLink><button type="button" onClick={__dc.take} style={{ flex: "1", height: "44px", border: "0", borderRadius: "12px", background: "#B5532F", color: "#FFFFFF", fontFamily: "Inter, Arial, sans-serif", fontWeight: "600", fontSize: "14px" }}>I'll take it</button></div></div></>) : null}{(__dc.taken) ? (<><div role="status" className="in" style={{ margin: "14px 16px 0", padding: "12px 14px", borderRadius: "14px", background: "#EEF3E8", fontSize: "14px" }}>{__dc.takenText}</div></>) : null}<main style={{ padding: "14px 16px 20px", display: "flex", flexDirection: "column", gap: "14px" }}><div className="in" style={{ animationDelay: "80ms", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "10px" }}>{dcList(__dc.kpis).map((k, $index) => (<React.Fragment key={$index}><DcLink href={k?.href} style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "16px", padding: "14px", display: "flex", flexDirection: "column", gap: "4px", textDecoration: "none", color: "#141413" }}><span style={{ fontSize: "12px", color: "#5E5D59", fontWeight: "500" }}>{dcInterp(k?.l)}</span><span style={dcStyle(k?.vs)}>{dcInterp(k?.v)}</span><span style={dcStyle(k?.ss)}>{dcInterp(k?.s)}</span></DcLink></React.Fragment>))}</div><h2 style={{ margin: "4px 0 0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "20px" }}>Latest orders</h2><div className="in" style={{ animationDelay: "160ms", background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "18px", overflow: "hidden" }}>{dcList(__dc.orders).map((o, $index) => (<React.Fragment key={$index}><DcLink href={o?.href} style={{ display: "flex", alignItems: "center", gap: "12px", padding: "12px 14px", borderBottom: "1px solid #F0EEE7", color: "#141413", textDecoration: "none" }}><span style={dcStyle(o?.av)}>{dcInterp(o?.ini)}</span><span style={{ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "2px" }}><span style={{ fontSize: "14px", fontWeight: "600" }}>{dcInterp(o?.cust)}</span><span style={{ fontSize: "12px", color: "#5E5D59" }}>{dcInterp(o?.status)}{" · "}{dcInterp(o?.when)}</span></span><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "17px" }}>{dcInterp(o?.total)}</span></DcLink></React.Fragment>))}</div></main><nav aria-label="Dashboard" style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", padding: "6px 6px 10px", background: "#FFFFFF", borderTop: "1px solid #E8E6DC" }}>{dcList(__dc.tabs).map((t, $index) => (<React.Fragment key={$index}><DcLink href={t?.href} aria-current={t?.cur} style={dcStyle(t?.style)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={t?.icon} /></svg>{dcInterp(t?.label)}</DcLink></React.Fragment>))}</nav></div>
    </>);
  }
}
DashMobile.contextType = NavContext;
DashMobile.displayName = "DashMobile";
DashMobile.designTitle = "Dashboard on a phone";
DashMobile.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600&family=JetBrains+Mono:wght@500&display=swap"];
