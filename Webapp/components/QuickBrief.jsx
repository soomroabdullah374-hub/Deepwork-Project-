'use client';
/* eslint-disable */
// Generated from the DeepWork design file QuickBrief.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcLink, DcStyle, dcInterp, dcList, dcStyle } from '../lib/dc';
import { api } from '../lib/api';

export const DESIGN_PROPS = {"tone":{"editor":"enum","options":["light","dark","clay"],"default":"light"},"align":{"editor":"enum","options":["left","right"],"default":"left"},"up":{"editor":"boolean","default":false},"label":{"editor":"text","default":"Send a written brief"},"$preview":{"width":460,"height":560}};

// ---- logic (from the design) ----
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { open: false, area: 0, name: '', email: '', msg: '', tried: 0, sending: false, done: false, ref: '', failed: '' }; this.tm = []; }
  componentDidMount() { this.gone = false; }
  componentWillUnmount() { this.gone = true; this.tm.forEach(clearTimeout); }
  // "Send brief": the brief goes to the team's inbox like a contact message, and the API gives its reference
  async sendBrief(topic) {
    const s = this.state;
    if (s.sending) return;
    this.setState({ sending: true, failed: '' });
    try {
      const out = await api('POST', '/contact', { name: s.name.trim(), email: s.email.trim(), topic, body: s.msg.trim(), source: 'brief' });
      if (!this.gone) this.setState({ sending: false, done: true, ref: (out && out.ref) || '' });
    } catch (e) {
      if (!this.gone) this.setState({ sending: false, failed: e.message || 'Please try again.' });
    }
  }
  renderVals() {
    const s = this.state;
    const tone = this.props.tone ?? 'light';
    const right = (this.props.align ?? 'left') === 'right';
    const up = this.props.up === true || this.props.up === 'true';
    const okEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.email);
    const ok = s.name.trim() && okEmail && s.msg.trim().length >= 10;
    const t = s.tried > 0;
    const field = (bad) => 'width:100%;box-sizing:border-box;min-height:42px;padding:10px 12px;border-radius:12px;background:#FFFFFF;font-size:14px;line-height:21px;color:#141413;border:1.5px solid ' + (bad ? '#9E2F1F' : '#D1CFC5');
    const B = { light: 'background:#FFFFFF;color:#141413;border:1px solid #D1CFC5', dark: 'background:transparent;color:#FAF9F5;border:1px solid #5E5D59', clay: 'background:#D97757;color:#1C1B19;border:1px solid #D97757' };
    const AR = ['Website or app', 'AI', 'Data', 'Video', 'Animation', 'Design'];
    return {
      open: s.open, openStr: String(s.open), label: this.props.label ?? 'Send a written brief',
      toggle: () => this.setState({ open: !s.open }), close: () => this.setState({ open: false }),
      btn: 'display:inline-flex;align-items:center;gap:9px;min-height:52px;padding:0 22px;border-radius:14px;cursor:pointer;font-weight:500;font-size:16px;' + B[tone] + (s.open ? ';box-shadow:0 0 0 4px rgba(217,119,87,.25)' : ''),
      panel: 'position:absolute;z-index:70;width:420px;max-width:calc(100vw - 40px);box-sizing:border-box;padding:20px;border-radius:24px;background:#FAF9F5;border:1px solid #E8E6DC;box-shadow:0 30px 70px rgba(20,20,19,.25);animation:qbIn .35s cubic-bezier(.2,.8,.2,1) both;' + (up ? 'bottom:64px;' : 'top:64px;') + (right ? 'right:0' : 'left:0'),
      formStyle: 'display:flex;flex-direction:column;gap:12px;' + (s.tried ? 'animation:' + (s.tried % 2 ? 'qbShake' : 'qbShakeB') + ' .4s ease both' : ''),
      form: !s.done, done: s.done,
      areas: AR.map((n, i) => ({ n, on: String(i === s.area), pick: () => this.setState({ area: i }),
        style: 'min-height:32px;padding:0 11px;border-radius:999px;cursor:pointer;font-size:12px;font-weight:500;' + (i === s.area ? 'background:#141413;color:#FAF9F5;border:1px solid #141413' : 'background:#FFFFFF;color:#141413;border:1px solid #D1CFC5') })),
      name: s.name, email: s.email, msg: s.msg,
      setName: (e) => this.setState({ name: e.target.value }), setEmail: (e) => this.setState({ email: e.target.value }), setMsg: (e) => this.setState({ msg: e.target.value }),
      nameStyle: field(t && !s.name.trim()), emailStyle: field(t && !okEmail), msgStyle: field(t && s.msg.trim().length < 10) + ';resize:vertical',
      count: s.msg.length + ' / 600',
      err: (t && !ok) || !!s.failed,
      errText: t && !ok ? (!s.name.trim() ? 'Enter your name.' : !okEmail ? 'Enter an email like name@company.com.' : 'Write at least 10 characters so we know what you need.')
        : 'Sorry, that did not go through. ' + s.failed,
      sending: s.sending, sendLabel: s.sending ? 'Sending' : 'Send brief',
      send: (e) => { e.preventDefault(); if (!ok) { this.setState({ tried: s.tried + 1 }); return; } this.sendBrief(AR[s.area]); },
      first: s.name.trim().split(' ')[0] || 'there', ref: s.ref,
      reset: () => this.setState({ done: false, msg: '', tried: 0, ref: '', failed: '' })
    };
  }
}

const CSS = "body{margin:0}\n.qb button,.qb input,.qb textarea{font:inherit}\n.qb :focus-visible{outline:3px solid #B5532F;outline-offset:2px;border-radius:10px}\n.qb input:focus,.qb textarea:focus{outline:none;border-color:#141413!important;box-shadow:0 0 0 4px rgba(217,119,87,.22)}\n@keyframes qbIn{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:none}}\n@keyframes qbSpin{to{transform:rotate(360deg)}}\n@keyframes qbCheck{from{stroke-dashoffset:30}to{stroke-dashoffset:0}}\n@keyframes qbShake{0%,100%{transform:none}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}\n@keyframes qbShakeB{0%,100%{transform:none}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}\n.qb .tg{transition:transform .2s,background-color .2s,box-shadow .2s}\n.qb .tg:hover{transform:translateY(-2px)}\n.qb .ch{transition:background-color .2s,color .2s}\n@media (prefers-reduced-motion: reduce){.qb *{animation:none!important;transition:none!important}}";

export default class QuickBrief extends Component {
  render() {
    const __dc = this.renderVals() || {};
    return (<>
      <DcStyle css={CSS} />
      <div className="qb" style={{ position: "relative", display: "inline-block", fontFamily: "Inter, Arial, sans-serif", color: "#141413" }}><button type="button" className="tg" onClick={__dc.toggle} aria-expanded={__dc.openStr} aria-controls="qb-panel" style={dcStyle(__dc.btn)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>{dcInterp(__dc.label)}</button>{(__dc.open) ? (<><div id="qb-panel" role="dialog" aria-label="Send a written brief" style={dcStyle(__dc.panel)}>{(__dc.done) ? (<><div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "10px" }}><svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="#5A6B44" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#EEF3E8" stroke="none" /><path d="M7 12.5l3.2 3.2L17 9" strokeDasharray="30" style={{ animation: "qbCheck .5s ease .1s both" }} /></svg><div style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "24px", lineHeight: "30px" }}>{"Brief received, "}{dcInterp(__dc.first)}</div><p style={{ margin: "0", fontSize: "14px", lineHeight: "22px", color: "#5E5D59" }}>{"A person replies to "}{dcInterp(__dc.email)}{" within one working day. Your reference is "}<span style={{ fontFamily: "'JetBrains Mono', monospace", color: "#141413" }}>{dcInterp(__dc.ref)}</span>.</p><div style={{ display: "flex", gap: "8px", marginTop: "4px" }}><button type="button" onClick={__dc.reset} style={{ minHeight: "40px", padding: "0 14px", borderRadius: "10px", border: "1px solid #D1CFC5", background: "#FFFFFF", cursor: "pointer", fontSize: "13px" }}>Send another</button><button type="button" onClick={__dc.close} style={{ minHeight: "40px", padding: "0 14px", border: "0", borderRadius: "10px", background: "#141413", color: "#FAF9F5", cursor: "pointer", fontSize: "13px", fontWeight: "600" }}>Done</button></div></div></>) : null}{(__dc.form) ? (<><form onSubmit={__dc.send} noValidate="novalidate" style={dcStyle(__dc.formStyle)}><div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "10px" }}><div><div style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "24px", lineHeight: "28px" }}>Send a written brief</div><div style={{ fontSize: "13px", color: "#5E5D59", marginTop: "4px" }}>Three lines is enough. A person replies within a working day.</div></div><button type="button" onClick={__dc.close} aria-label="Close" style={{ width: "36px", height: "36px", flex: "0 0 36px", border: "0", borderRadius: "10px", background: "#F3F1EA", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#141413" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button></div><div role="group" aria-label="What is it about" style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>{dcList(__dc.areas).map((a, $index) => (<React.Fragment key={$index}><button type="button" className="ch" aria-pressed={a?.on} onClick={a?.pick} style={dcStyle(a?.style)}>{dcInterp(a?.n)}</button></React.Fragment>))}</div><div style={{ display: "flex", gap: "8px" }}><label style={{ flex: "1", display: "flex", flexDirection: "column", gap: "4px" }}><span style={{ fontSize: "12px", fontWeight: "600" }}>Name</span><input type="text" autoComplete="name" value={__dc.name} onChange={__dc.setName} style={dcStyle(__dc.nameStyle)} /></label><label style={{ flex: "1.3", display: "flex", flexDirection: "column", gap: "4px" }}><span style={{ fontSize: "12px", fontWeight: "600" }}>Email</span><input type="email" autoComplete="email" value={__dc.email} onChange={__dc.setEmail} style={dcStyle(__dc.emailStyle)} /></label></div><label style={{ display: "flex", flexDirection: "column", gap: "4px" }}><span style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", fontWeight: "600" }}><span>What do you need?</span><span style={{ fontWeight: "400", color: "#5E5D59" }}>{dcInterp(__dc.count)}</span></span><textarea rows="3" onChange={__dc.setMsg} placeholder="For example: a website for my bakery, ready before March" style={dcStyle(__dc.msgStyle)} defaultValue={`${(__dc.msg) ?? ""}`} /></label>{(__dc.err) ? (<><span role="alert" style={{ fontSize: "12px", color: "#9E2F1F" }}>{dcInterp(__dc.errText)}</span></>) : null}<div style={{ display: "flex", alignItems: "center", gap: "10px" }}><button type="submit" disabled={__dc.sending} style={{ display: "inline-flex", alignItems: "center", gap: "8px", minHeight: "46px", padding: "0 18px", border: "0", borderRadius: "12px", background: "#B5532F", color: "#FFFFFF", fontWeight: "600", cursor: "pointer" }}>{(__dc.sending) ? (<><span style={{ width: "14px", height: "14px", borderRadius: "50%", border: "2px solid rgba(255,255,255,.4)", borderTopColor: "#FFFFFF", animation: "qbSpin .7s linear infinite" }} /></>) : null}{dcInterp(__dc.sendLabel)}</button><DcLink href="Request.dc.html" style={{ fontSize: "13px", fontWeight: "600", color: "#B5532F", textDecoration: "none" }}>Use the full form</DcLink></div></form></>) : null}</div></>) : null}</div>
    </>);
  }
}
QuickBrief.displayName = "QuickBrief";
QuickBrief.designTitle = "Quick brief";
QuickBrief.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,500&family=JetBrains+Mono:wght@500&display=swap"];
