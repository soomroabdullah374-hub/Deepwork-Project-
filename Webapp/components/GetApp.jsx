'use client';
/* eslint-disable */
// From the DeepWork design file GetApp.dc.html: the "get the app" dialog, shown over the page by site/AppDialog.jsx.
import React from 'react';
import { DCLogic, DcLink, DcStyle, dcInterp, dcList, dcStyle } from '../lib/dc';
import { encode } from 'uqr';
import { api } from '../lib/api';
import { DEFAULT_SITE, siteVals } from '../lib/site';
import { CallPreview, CallbackPreview } from './AppPreview';
import StoreButton, { missingStore } from './site/StoreButton';
import { SiteContext } from './site/SiteProvider';

class Component extends DCLogic {
  constructor(p) { super(p); this.state = { mode: (p && p.intent === 'callback') ? 1 : 0, to: '', tried: 0, sent: false, busy: false, msg: '', origin: '', store: (p && p.store) || '' }; }
  // The code opens this website's own get-the-app page on the phone, at the same choice.
  // (gone is reset on mount: React mounts twice in development, with an unmount in between)
  componentDidMount() { this.gone = false; this.setState({ origin: window.location.origin }); }
  qr(open) {
    if (!this.state.origin) return { d: '', size: 29 };
    const text = this.state.origin + '/get-app' + (open ? '?open=' + open : '');
    if (!this._qr || this._qr.text !== text) {
      const code = encode(text, { ecc: 'M', border: 0 });
      const on = [];
      code.data.forEach((row, y) => row.forEach((dark, x) => { if (dark) on.push('M' + x + ' ' + y + 'h1v1h-1z'); }));
      this._qr = { text, d: on.join(''), size: code.size };
    }
    return this._qr;
  }
  async sendLink() {
    const to = this.state.to.trim();
    this.setState({ busy: true, msg: '' });
    try {
      await api('POST', '/app-link', { to });
      if (!this.gone) this.setState({ busy: false, sent: true });
    } catch (e) {
      if (!this.gone) this.setState({ busy: false, msg: e.message, tried: this.state.tried + 1 });
    }
  }
  componentWillUnmount() { this.gone = true; }
  renderVals() {
    const s = this.state;
    const site = this.context || DEFAULT_SITE;
    const cb = s.mode === 1;
    const digits = s.to.replace(/\D/g, '').length;
    const ok = digits >= 10 || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.to.trim());
    const bad = s.tried > 0 && !ok;
    const qr = this.qr(cb ? 'callback' : this.props.open);
    return {
      isCall: !cb, isCb: cb,
      previewNote: cb ? 'Booking a call back in the app' : 'A call with Fin, inside the app',
      modes: [['Talk to Fin', 0], ['Book a call back', 1]].map(([t, k]) => ({ t, on: String(s.mode === k), pick: () => this.setState({ mode: k }),
        style: 'min-height:40px;padding:0 18px;border:0;border-radius:10px;font-size:14px;font-weight:600;cursor:pointer;transition:background-color .2s,color .2s;' + (s.mode === k ? 'background:#141413;color:#FAF9F5' : 'background:transparent;color:#5E5D59') })),
      swap: 'animation:' + (cb ? 'gaSwapB' : 'gaSwap') + ' .4s ease both',
      title: cb ? 'Book your call back in the DeepWork app' : 'Install the app to talk to Fin',
      lede: cb ? 'Pick a day and time in the app. ' + (site.owner || 'Amina') + ' calls you inside the app, or on your phone if you prefer, and you get a reminder before the call.' : 'Fin answers inside the DeepWork app, over the internet. There is no number to dial and no call charge. Install it once, then tap the ring and talk.',
      qr: qr.d, qrBox: '0 0 ' + qr.size + ' ' + qr.size,
      ios: site.app.ios, android: site.app.android, miss: { ios: () => this.setState({ store: 'ios' }), android: () => this.setState({ store: 'android' }) }, missing: missingStore(site, s.store),
      showSend: !s.sent, sent: s.sent, to: s.sent ? s.to.trim() : s.to, err: bad || !!s.msg, errText: s.msg || 'Enter a phone number with at least 10 digits, or an email address.', sendText: s.busy ? 'Sending…' : 'Send link',
      sendBox: 'display:flex;flex-direction:column;gap:8px;' + (s.tried ? 'animation:' + (s.tried % 2 ? 'gaShake' : 'gaShakeB') + ' .4s ease both' : ''),
      toStyle: 'flex:1;min-width:0;min-height:50px;box-sizing:border-box;padding:0 14px;border-radius:12px;background:#FAF9F5;font-size:15px;border:1.5px solid ' + (bad ? '#9E2F1F' : '#D1CFC5'),
      setTo: (e) => this.setState({ to: e.target.value, msg: '' }),
      send: (e) => { e.preventDefault(); if (s.busy) return; if (ok) this.sendLink(); else this.setState({ tried: s.tried + 1 }); },
      resend: () => this.setState({ sent: false, tried: 0, msg: '' }),
      steps: [['Step 1', 'Install the free app on iPhone or Android'], ['Step 2', 'Sign in with Google or your email'], cb ? ['Step 3', 'Pick a day and time for the call'] : ['Step 3', 'Tap the ring and start talking']].map(([n, t]) => ({ n, t }))
    };
  }
}

const CSS = "@media (max-width: 960px){.ga .ga-phone{display:none!important}.ga .ga-room{padding:24px!important}}\n.ga button,.ga input,.ga a{font:inherit}\n.ga :focus-visible{outline:3px solid #B5532F;outline-offset:2px;border-radius:10px}\n.ga input:focus{outline:none;border-color:#141413!important;box-shadow:0 0 0 4px rgba(217,119,87,.25)}\n.ga .st{transition:transform .2s,box-shadow .2s}\n.ga .st:hover{transform:translateY(-2px);box-shadow:0 12px 24px rgba(20,20,19,.18)}\n@keyframes gaIn{from{opacity:0;transform:translateY(30px) scale(.96)}to{opacity:1;transform:none}}\n@keyframes gaFade{from{opacity:0}to{opacity:1}}\n@keyframes gaSpin{to{transform:rotate(360deg)}}\n@keyframes gaRip{0%{transform:scale(.8);opacity:.55}100%{transform:scale(1.6);opacity:0}}\n@keyframes gaScan{0%,100%{transform:translateY(0)}50%{transform:translateY(118px)}}\n@keyframes gaSwap{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}\n@keyframes gaSwapB{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}\n@keyframes gaShake{0%,100%{transform:none}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}\n@keyframes gaShakeB{0%,100%{transform:none}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}\n@media (prefers-reduced-motion: reduce){.ga *{animation:none!important;transition:none!important}}";

export default class GetApp extends Component {
  render() {
    const __dc = Object.assign(this.renderVals() || {}, siteVals(this.context));
    return (<>
      <DcStyle css={CSS} />
      <div className="ga" style={{ position: "fixed", inset: "0", zIndex: "1000", overflowY: "auto", fontFamily: "Inter, Arial, sans-serif", color: "#141413" }}><div onClick={this.props.onClose} style={{ position: "fixed", inset: "0", background: "rgba(20,20,19,.62)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", animation: "gaFade .35s ease both" }} /><div className="ga-room" style={{ minHeight: "100%", display: "flex", alignItems: "center", justifyContent: "center", padding: "40px", boxSizing: "border-box", pointerEvents: "none" }}><div role="dialog" tabIndex={-1} aria-modal="true" aria-labelledby="ga-title" style={{ outline: "none", position: "relative", width: "min(1000px, 100%)", pointerEvents: "auto", animation: "gaIn .5s cubic-bezier(.2,.8,.2,1) both" }}><div style={{ display: "flex", borderRadius: "32px", overflow: "hidden", background: "#FFFFFF", boxShadow: "0 40px 100px rgba(0,0,0,.35)" }}><div className="ga-phone" style={{ position: "relative", flex: "0 0 340px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "16px", padding: "32px 0", background: "#1C1B19", overflow: "hidden" }}><span aria-hidden="true" style={{ position: "absolute", left: "-140px", bottom: "-160px", width: "460px", height: "460px", borderRadius: "50%", background: "radial-gradient(closest-side, rgba(217,119,87,.28), transparent)" }} /><div aria-hidden="true" inert style={{ position: "relative", width: "234px", height: "484px", borderRadius: "38px", background: "#0E0E0D", padding: "10px", boxSizing: "border-box", boxShadow: "0 30px 60px rgba(0,0,0,.45), inset 0 0 0 1.5px #3A3934" }}><div style={{ position: "relative", width: "214px", height: "464px", borderRadius: "29px", overflow: "hidden", pointerEvents: "none" }}><div style={{ width: "390px", height: "844px", transform: "scale(.55)", transformOrigin: "0 0" }}>{this.props.preview ? (__dc.isCb ? <CallbackPreview /> : <CallPreview />) : null}</div></div></div><span style={{ position: "relative", fontSize: "13px", color: "#A8A69D" }}>{dcInterp(__dc.previewNote)}</span></div><div style={{ position: "relative", flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "20px", padding: "28px 32px 28px 40px" }}><div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px" }}><div role="radiogroup" aria-label="What you want to do" style={{ display: "flex", padding: "4px", borderRadius: "14px", background: "#F3F1EA" }}>{dcList(__dc.modes).map((m, $index) => (<React.Fragment key={$index}><button type="button" role="radio" aria-checked={m?.on} onClick={m?.pick} style={dcStyle(m?.style)}>{dcInterp(m?.t)}</button></React.Fragment>))}</div><button type="button" onClick={this.props.onClose} aria-label="Close" style={{ border: "0", padding: "0", cursor: "pointer", flex: "0 0 44px", width: "44px", height: "44px", borderRadius: "14px", background: "#F3F1EA", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#141413" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button></div><div style={dcStyle(__dc.swap)}><h2 id="ga-title" style={{ margin: "0", maxWidth: "18ch", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "36px", lineHeight: "42px", letterSpacing: "-0.02em" }}>{dcInterp(__dc.title)}</h2><p style={{ margin: "12px 0 0", maxWidth: "46ch", fontSize: "16px", lineHeight: "25px", color: "#5E5D59" }}>{dcInterp(__dc.lede)}</p></div><div style={{ display: "flex", gap: "22px", alignItems: "stretch" }}><div style={{ flex: "0 0 auto", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", padding: "14px", borderRadius: "22px", border: "1px solid #E8E6DC", background: "#FAF9F5" }}><span role="img" aria-label="QR code that opens the DeepWork app download page" style={{ position: "relative", display: "block", width: "128px", height: "128px", padding: "8px", boxSizing: "border-box", borderRadius: "12px", background: "#FFFFFF", overflow: "hidden" }}><svg width="112" height="112" viewBox={__dc.qrBox} shapeRendering="crispEdges" aria-hidden="true"><path d={__dc.qr} fill="#141413" /></svg><span aria-hidden="true" style={{ position: "absolute", left: "8px", right: "8px", top: "4px", height: "2px", background: "#D97757", boxShadow: "0 0 10px #D97757", animation: "gaScan 2.6s ease-in-out infinite" }} /></span><span style={{ fontSize: "12px", color: "#5E5D59", textAlign: "center", lineHeight: "16px" }}>Scan with your<br />phone camera</span></div><div style={{ flex: "1", display: "flex", flexDirection: "column", gap: "10px", justifyContent: "center" }}><StoreButton href={__dc.ios} onMissing={__dc.miss.ios} className="st" style={{ display: "flex", alignItems: "center", gap: "12px", minHeight: "58px", padding: "0 18px", borderRadius: "16px", background: "#141413", color: "#FAF9F5", textDecoration: "none" }}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="3" /><path d="M11 18h2" /></svg><span style={{ display: "flex", flexDirection: "column" }}><span style={{ fontSize: "12px", color: "#C9C7BE" }}>Download for iPhone</span><span style={{ fontSize: "17px", fontWeight: "600" }}>App Store</span></span></StoreButton><StoreButton href={__dc.android} onMissing={__dc.miss.android} className="st" style={{ display: "flex", alignItems: "center", gap: "12px", minHeight: "58px", padding: "0 18px", borderRadius: "16px", background: "#141413", color: "#FAF9F5", textDecoration: "none" }}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 3l14 9-14 9z" /></svg><span style={{ display: "flex", flexDirection: "column" }}><span style={{ fontSize: "12px", color: "#C9C7BE" }}>Download for Android</span><span style={{ fontSize: "17px", fontWeight: "600" }}>Google Play</span></span></StoreButton>{__dc.missing ? <span role="status" style={{ fontSize: "13px", lineHeight: "19px", color: "#5E5D59" }}>{__dc.missing}</span> : null}</div></div>{(__dc.showSend) ? (<><form onSubmit={__dc.send} style={dcStyle(__dc.sendBox)}><label htmlFor="ga-to" style={{ fontSize: "14px", fontWeight: "600" }}>Or send the download link to your phone</label><div style={{ display: "flex", gap: "8px" }}><input id="ga-to" type="text" inputMode="email" autoComplete="tel" value={__dc.to} onChange={__dc.setTo} placeholder="Phone number or email" style={dcStyle(__dc.toStyle)} /><button type="submit" style={{ minHeight: "50px", padding: "0 22px", border: "0", borderRadius: "12px", background: "#B5532F", color: "#FFFFFF", fontWeight: "600", cursor: "pointer" }}>{dcInterp(__dc.sendText)}</button></div>{(__dc.err) ? (<><span role="alert" style={{ fontSize: "13px", color: "#9E2F1F" }}>{dcInterp(__dc.errText)}</span></>) : null}</form></>) : null}{(__dc.sent) ? (<><div role="status" style={{ display: "flex", alignItems: "center", gap: "12px", padding: "14px 16px", borderRadius: "16px", background: "#EEF3E8", color: "#3F4B30", animation: "gaFade .4s ease both" }}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg><span style={{ flex: "1", fontSize: "15px" }}>{"Link sent to "}<b>{dcInterp(__dc.to)}</b>. Open it on your phone to install.</span><button type="button" onClick={__dc.resend} style={{ minHeight: "40px", padding: "0 12px", border: "0", borderRadius: "10px", background: "transparent", color: "#3F4B30", fontWeight: "600", cursor: "pointer", textDecoration: "underline" }}>Change</button></div></>) : null}<div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "10px" }}>{dcList(__dc.steps).map((s, $index) => (<React.Fragment key={$index}><div style={{ display: "flex", flexDirection: "column", gap: "4px", padding: "12px 14px", borderRadius: "16px", background: "#FAF9F5", border: "1px solid #EFEDE6" }}><span style={{ fontSize: "12px", fontWeight: "600", color: "#B5532F" }}>{dcInterp(s?.n)}</span><span style={{ fontSize: "14px", lineHeight: "20px" }}>{dcInterp(s?.t)}</span></div></React.Fragment>))}</div><div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px 16px", paddingTop: "14px", borderTop: "1px solid #EFEDE6", fontSize: "14px", color: "#5E5D59" }}><span>Not ready to install?</span><DcLink href="Request.dc.html" style={{ color: "#B5532F", fontWeight: "600" }}>Send your brief on the website</DcLink><DcLink href={__dc.siteMailto} style={{ color: "#B5532F", fontWeight: "600" }}>{"Email " + __dc.siteEmail}</DcLink></div></div></div></div></div></div>
    </>);
  }
}
GetApp.displayName = "GetApp";
GetApp.contextType = SiteContext;
