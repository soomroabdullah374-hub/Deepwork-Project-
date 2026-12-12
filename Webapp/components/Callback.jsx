'use client';
/* eslint-disable */
// Generated from the DeepWork design file Callback.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcStyle, dcInterp, dcList, dcStyle } from '../lib/dc';
import { bookingDays, hourlySlots } from '../lib/slots';
import { DEFAULT_SITE } from '../lib/site';
import { api } from '../lib/api';
import { siteVals } from '../lib/site';
import { SiteContext } from './site/SiteProvider';

export const DESIGN_PROPS = {"$preview":{"width":1440,"height":900}};

// ---- logic (from the design) ----
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { day: 0, slot: -1, name: '', phone: '', tried: 0, done: false, av: null, busy: false, msg: '', doneWhen: '', now: Date.now() }; }
  // (gone is reset on mount: React mounts twice in development, with an unmount in between)
  componentDidMount() { this.gone = false; this.load(); this.tick = setInterval(() => this.setState({ now: Date.now() }), 60000); }
  componentWillUnmount() { this.gone = true; clearInterval(this.tick); }
  // Times the team already has booked, so they show as taken.
  async load() {
    try {
      const av = await api('GET', '/callbacks/availability?days=21');
      if (!this.gone) this.setState({ av });
    } catch (e) { /* the times still show from the opening hours; booking checks again */ }
  }
  async bookIt(date, time, label) {
    const s = this.state;
    this.setState({ busy: true, msg: '' });
    try {
      // after "Pick another time", the earlier booking moves rather than a second one being made
      const was = this.booked || {};
      const out = await api('POST', '/callbacks', { name: s.name.trim(), phone: s.phone.trim(), date, time, source: 'callback',
        replaces: was.id || null, key: was.key || '' });
      this.booked = { id: out.id, key: out.key };
      if (!this.gone) this.setState({ busy: false, done: true, doneWhen: label });
    } catch (e) {
      if (this.gone) return;
      this.setState({ busy: false, msg: e.message, tried: this.state.tried + 1 });
      if (e.status === 409) { this.setState({ slot: -1 }); this.load(); }
    }
  }
  renderVals() {
    const s = this.state;
    const site = this.context || DEFAULT_SITE;
    // the next five open days (today too, while a time is left), hourly times inside the opening hours
    const DAYS = bookingDays(site, s.av, { count: 5, slots: hourlySlots, fromToday: true, ms: s.now });
    const cd = DAYS[Math.min(s.day, DAYS.length - 1)] || null;
    const T = cd ? cd.slots : [];
    const pick = s.slot >= 0 && T[s.slot] && !T[s.slot].taken ? T[s.slot] : null;
    const label = cd && pick ? cd.w + ' ' + cd.n + ' ' + cd.mon + ' at ' + pick.t : '';
    const phoneOk = s.phone.replace(/\D/g, '').length >= 10;
    const ok = pick && s.name.trim() && phoneOk;
    const errText = !cd ? 'No call-back times are open right now. Call or send a message instead.' : s.msg || (!pick ? 'Pick a time.' : !s.name.trim() ? 'Enter your name.' : 'Enter a phone number with at least 10 digits.');
    const field = (bad) => 'width:100%;box-sizing:border-box;min-height:50px;padding:0 14px;border-radius:12px;background:#FAF9F5;font-size:15px;border:1.5px solid ' + (bad ? '#9E2F1F' : '#D1CFC5');
    const tr = s.tried > 0;
    return {
      boxStyle: 'position:relative;background:#FFFFFF;border-radius:30px;padding:36px;box-shadow:0 40px 100px rgba(0,0,0,.35);' + (s.tried ? 'animation:' + (s.tried % 2 ? 'cbwShake' : 'cbwShakeB') + ' .4s ease both' : ''),
      form: !s.done, done: s.done,
      days: DAYS.map(({ w, n }, i) => ({ w, n, on: String(i === s.day), pick: () => this.setState({ day: i, slot: -1, msg: '' }),
        style: 'display:flex;flex-direction:column;align-items:center;gap:2px;padding:12px 4px;border-radius:16px;cursor:pointer;' + (i === s.day ? 'background:#141413;color:#FAF9F5;border:1.5px solid #141413' : 'background:#FFFFFF;color:#141413;border:1.5px solid #E8E6DC') })),
      slots: T.map(({ t, taken: tk }, i) => { const on = i === s.slot && !tk; return { t, taken: tk, on: String(on), aria: t + (tk ? ', already booked' : ''), pick: () => { if (!tk) this.setState({ slot: i, msg: '' }); },
        style: 'min-height:46px;border-radius:12px;font-size:15px;font-weight:500;font-variant-numeric:tabular-nums;' + (tk ? 'background:#F3F1EA;color:#6F6E68;border:1.5px dashed #D1CFC5;text-decoration:line-through;cursor:not-allowed' : on ? 'background:#D97757;color:#1C1B19;border:1.5px solid #D97757;cursor:pointer' : 'background:#FFFFFF;color:#141413;border:1.5px solid #E8E6DC;cursor:pointer') }; }),
      name: s.name, phone: s.phone || 'your number', phoneIn: s.phone, setName: (e) => this.setState({ name: e.target.value, msg: '' }), setPhone: (e) => this.setState({ phone: e.target.value, msg: '' }),
      nameStyle: field(tr && !s.name.trim()), phoneStyle: field(tr && !phoneOk),
      err: !cd || !!s.msg || (tr && !ok), errText,
      bookLabel: s.busy ? 'Booking…' : pick ? 'Book ' + label : 'Book the call back',
      book: () => { if (s.busy || !cd) return; if (ok) this.bookIt(cd.date, pick.t, label); else this.setState({ tried: s.tried + 1 }); },
      when: s.doneWhen ? 'on ' + s.doneWhen : label ? 'on ' + label : '',
      change: () => { this.setState({ done: false, slot: -1, tried: 0, msg: '', doneWhen: '' }); this.load(); },
      tzWords: site.tz === 'Asia/Karachi' ? 'Pakistan time' : site.tzLabel + ' time'
    };
  }
}

const CSS = "body{margin:0}\n.dwcb button,.dwcb input{font:inherit}\n.dwcb :focus-visible{outline:3px solid #B5532F;outline-offset:2px;border-radius:8px}\n.dwcb input:focus{outline:none;border-color:#141413!important;box-shadow:0 0 0 4px rgba(217,119,87,.25)}\n@keyframes cbwIn{from{opacity:0;transform:translateY(30px) scale(.96)}to{opacity:1;transform:none}}\n@keyframes cbwFade{from{opacity:0}to{opacity:1}}\n@keyframes cbwRing{0%,100%{transform:rotate(0)}10%{transform:rotate(-18deg)}20%{transform:rotate(16deg)}30%{transform:rotate(-12deg)}40%{transform:rotate(10deg)}50%{transform:rotate(0)}}\n@keyframes cbwWaveO{from{transform:scale(.7);opacity:.7}to{transform:scale(1.8);opacity:0}}\n@keyframes cbwShake{0%,100%{transform:none}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}\n@keyframes cbwShakeB{0%,100%{transform:none}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}\n.dwcb .slot{transition:background-color .2s,color .2s,transform .2s,border-color .2s}\n.dwcb .slot:hover{transform:translateY(-2px)}\n@media (prefers-reduced-motion: reduce){.dwcb *{animation:none!important;transition:none!important}}";

export default class Callback extends Component {
  render() {
    const __dc = Object.assign(this.renderVals() || {}, siteVals(this.context));
    return (<>
      <DcStyle css={CSS} />
      <div className="dwcb" role="presentation" onKeyDown={(e) => { if (e.key === "Escape" && this.props.onClose) this.props.onClose(); }} style={{ position: "fixed", inset: "0", zIndex: "1000", display: "flex", overflowY: "auto", padding: "24px 12px", boxSizing: "border-box", fontFamily: "Inter, Arial, sans-serif", color: "#141413" }}><div aria-hidden="true" style={{ position: "absolute", inset: "0", padding: "120px 140px", display: "none", flexDirection: "column", gap: "22px", filter: "blur(3px)" }}><span style={{ height: "80px", width: "62%", borderRadius: "16px", background: "#E8E6DC" }} /><span style={{ height: "80px", width: "48%", borderRadius: "16px", background: "#E8E6DC" }} /><span style={{ height: "24px", width: "40%", borderRadius: "8px", background: "#EFEDE6" }} /><span style={{ position: "absolute", right: "140px", top: "120px", width: "520px", height: "600px", borderRadius: "30px", background: "#1C1B19" }} /></div><div onClick={this.props.onClose} style={{ position: "fixed", inset: "0", background: "rgba(20,20,19,.5)", animation: "cbwFade .4s ease both" }} /><div role="dialog" aria-modal="true" aria-labelledby="cb-title" style={{ position: "relative", margin: "auto", width: "min(640px, 100%)", animation: "cbwIn .55s cubic-bezier(.2,.8,.2,1) both" }}><div style={dcStyle(__dc.boxStyle)}><button type="button" aria-label="Close" onClick={this.props.onClose} autoFocus style={{ position: "absolute", right: "18px", top: "18px", width: "44px", height: "44px", border: "0", borderRadius: "14px", background: "#F3F1EA", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#141413" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>{(__dc.form) ? (<><div style={{ display: "flex", flexDirection: "column", gap: "22px" }}><div><h2 id="cb-title" style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "36px", letterSpacing: "-0.02em" }}>Book a call back</h2><p style={{ margin: "8px 0 0", fontSize: "16px", lineHeight: "25px", color: "#5E5D59" }}>{"A person from our team rings you at the time you pick. Times are " + __dc.tzWords + "."}</p></div><div role="group" aria-label="Day" style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: "8px" }}>{dcList(__dc.days).map((d, $index) => (<React.Fragment key={$index}><button type="button" className="slot" aria-pressed={d?.on} onClick={d?.pick} style={dcStyle(d?.style)}><span style={{ fontSize: "12px", opacity: ".8" }}>{dcInterp(d?.w)}</span><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "24px" }}>{dcInterp(d?.n)}</span></button></React.Fragment>))}</div><div role="group" aria-label="Time" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "8px" }}>{dcList(__dc.slots).map((t, $index) => (<React.Fragment key={$index}><button type="button" className="slot" aria-pressed={t?.on} disabled={t?.taken} onClick={t?.pick} aria-label={t?.aria} style={dcStyle(t?.style)}>{dcInterp(t?.t)}</button></React.Fragment>))}</div><div style={{ display: "flex", gap: "12px" }}><div style={{ flex: "1", display: "flex", flexDirection: "column", gap: "6px" }}><label htmlFor="cb-name" style={{ fontSize: "14px", fontWeight: "600" }}>Name</label><input id="cb-name" type="text" autoComplete="name" value={__dc.name} onChange={__dc.setName} style={dcStyle(__dc.nameStyle)} /></div><div style={{ flex: "1", display: "flex", flexDirection: "column", gap: "6px" }}><label htmlFor="cb-phone" style={{ fontSize: "14px", fontWeight: "600" }}>Phone</label><input id="cb-phone" type="tel" autoComplete="tel" value={__dc.phoneIn} onChange={__dc.setPhone} placeholder="+92 300 0000000" style={dcStyle(__dc.phoneStyle)} /></div></div>{(__dc.err) ? (<><p role="alert" style={{ margin: "-8px 0 0", fontSize: "14px", color: "#9E2F1F" }}>{dcInterp(__dc.errText)}</p></>) : null}<button type="button" onClick={__dc.book} style={{ minHeight: "56px", border: "0", borderRadius: "14px", background: "#B5532F", color: "#FFFFFF", fontWeight: "600", fontSize: "16px", cursor: "pointer" }}>{dcInterp(__dc.bookLabel)}</button></div></>) : null}{(__dc.done) ? (<><div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "18px", textAlign: "center", padding: "30px 0 10px", animation: "cbwFade .4s ease both" }}><div style={{ position: "relative", width: "110px", height: "110px", display: "flex", alignItems: "center", justifyContent: "center" }}><span style={{ position: "absolute", inset: "0", borderRadius: "50%", border: "3px solid #D97757", animation: "cbwWaveO 1.6s ease-out infinite" }} /><span style={{ position: "absolute", inset: "0", borderRadius: "50%", border: "3px solid #D97757", animation: "cbwWaveO 1.6s ease-out .8s infinite" }} /><span style={{ width: "80px", height: "80px", borderRadius: "50%", background: "#1C1B19", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#F1B49C" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ animation: "cbwRing 1.6s ease-in-out infinite" }}><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" /></svg></span></div><h2 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "36px" }}>{"We'll ring you "}{dcInterp(__dc.when)}</h2><p style={{ margin: "0", fontSize: "16px", lineHeight: "26px", color: "#5E5D59", maxWidth: "40ch" }}>{__dc.siteOwner + " will call "}{dcInterp(__dc.phone)}{". You'll get a text the hour before. To change the time, reply to that text."}</p><button type="button" onClick={__dc.change} style={{ minHeight: "46px", padding: "0 18px", borderRadius: "12px", border: "1px solid #D1CFC5", background: "#FFFFFF", cursor: "pointer", fontWeight: "500" }}>Pick another time</button></div></>) : null}</div></div></div>
    </>);
  }
}
Callback.contextType = SiteContext;
Callback.displayName = "Callback";
Callback.designTitle = "DeepWork: book a call back";
Callback.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,500;0,8..60,600&display=swap"];
