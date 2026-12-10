'use client';
/* eslint-disable */
// Generated from the DeepWork design file DashLogin.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcLink, DcStyle, dcInterp, dcList, dcStyle } from '../lib/dc';
import Logo from './Logo';

export const DESIGN_PROPS = {"$preview":{"width":1440,"height":900}};

// ---- logic (from the design) ----
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { fails: 0, done: false, show: false, n: 0, err: '', busy: false, invite: null, inviteErr: '', welcome: null, pulse: null, forgot: false }; this.v = { e: '', p: '' }; }
  componentDidMount() {
    if (this.props.signout) fetch('/api/session', { method: 'DELETE', headers: { 'X-Requested-With': 'deepwork' } }).catch(() => {});
    try { const p = JSON.parse(localStorage.getItem('dw_pulse') || 'null'); if (Array.isArray(p) && p.length === 3) this.setState({ pulse: p }); } catch (e) {}
    if (this.props.invite) {
      fetch('/api/session?invite=' + encodeURIComponent(this.props.invite), { cache: 'no-store' })
        .then((r) => r.json().then((b) => ({ ok: r.ok, b })))
        .then(({ ok, b }) => this.setState(ok ? { invite: b } : { inviteErr: b.message || 'This invite link does not work.' }))
        .catch(() => this.setState({ inviteErr: 'Could not check the invite link. Try again in a minute.' }));
    }
  }
  componentWillUnmount() { clearTimeout(this.go); }
  async signIn() {
    if (this.state.busy) return;
    const inv = !!(this.props.invite && this.state.invite);
    const name = this.v.e.trim(), pass = this.v.p;
    if (inv ? !name : !name.includes('@')) return this.setState({ fails: this.state.fails + 1, err: inv ? 'Enter your name.' : 'Enter your email address.' });
    if (pass.length < (inv ? 8 : 1)) return this.setState({ fails: this.state.fails + 1, err: inv ? 'Choose a password of at least 8 characters.' : 'Enter your password.' });
    this.setState({ busy: true, err: '' });
    let r, b;
    try {
      r = await fetch('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'deepwork' },
        body: JSON.stringify(inv ? { invite: this.props.invite, name, password: pass } : { email: name, password: pass }) });
      b = await r.json().catch(() => ({}));
    } catch (e) {
      return this.setState({ busy: false, fails: this.state.fails + 1, err: 'No connection. Check your internet and try again.' });
    }
    if (!r.ok) {
      const left = typeof b.left === 'number' ? b.left : null;
      return this.setState({ busy: false, fails: this.state.fails + 1,
        err: r.status === 401 && left > 0 ? 'Email or password is wrong. ' + left + ' more ' + (left === 1 ? 'try' : 'tries') + ' before the account locks for 15 minutes.' : (b.message || 'Sign in did not work. Try again.') });
    }
    let status = '';
    try {
      const nav = await (await fetch('/api/backend/screens/nav', { cache: 'no-store' })).json();
      const e = (nav.counts && nav.counts.escalations) || 0, l = (nav.counts && nav.counts.live) || 0;
      const a = e ? e + (e === 1 ? ' caller is' : ' callers are') + ' waiting for you' : '', c = l ? 'Fin is on ' + l + (l === 1 ? ' call' : ' calls') + ' right now' : '';
      status = a && c ? a + ' and ' + c + '.' : a ? a + '.' : c ? c + '.' : 'Nothing is waiting for you right now.';
      if (nav.pulse) localStorage.setItem('dw_pulse', JSON.stringify(nav.pulse));
    } catch (e) {}
    this.setState({ done: true, busy: false, welcome: { first: ((b.user && b.user.name) || '').split(' ')[0], status } });
    this.go = setTimeout(() => { window.location.href = this.props.next || '/'; }, 1800);
  }
  renderVals() {
    const inv = !!(this.props.invite && this.state.invite);
    const W = this.state.welcome || {};
    const next = this.props.next || '/';
    const foot = this.state.inviteErr ? this.state.inviteErr
      : this.state.forgot ? 'Ask the studio owner to remove you and send a new invite from Settings. Owners can reset their own password on the server with scripts/create_user.py.'
      : inv ? 'You were invited to join as ' + (this.state.invite.role || 'Staff') + '. Your password must be at least 8 characters.'
      : this.props.expired ? 'Your session ended. Sign in again to carry on.' : '';
    return {
      bars: Array.from({ length: 48 }, (_, k) => 'flex:1;height:100%;border-radius:3px;transform-origin:center;background:' + (k % 7 === 0 ? '#F1B49C' : '#D97757') + ';opacity:' + (0.35 + ((k * 13) % 7) / 10) + ';animation:dwWave ' + (0.8 + ((k * 31) % 70) / 100) + 's ease-in-out ' + (((k * 17) % 90) / 100) + 's infinite'),
      done: this.state.done, form: !this.state.done, wrong: !!this.state.err, errText: this.state.err,
      passType: this.state.show ? 'text' : 'password', showLabel: this.state.show ? 'Hide' : 'Show',
      toggleShow: () => this.setState({ show: !this.state.show }),
      setEmail: (e) => { this.v.e = e.target.value; }, setPass: (e) => { this.v.p = e.target.value; },
      submit: (e) => { e.preventDefault(); this.signIn(); },
      pulse: this.state.pulse, pulseCalls: this.state.pulse && this.state.pulse[0], pulseOrders: this.state.pulse && this.state.pulse[1], pulseReply: this.state.pulse && this.state.pulse[2],
      first: W.first || 'there', status: W.status || '', next, goLabel: next === '/' ? 'Go to Overview' : 'Continue',
      title: inv ? 'Join the team' : 'Sign in', sub: inv ? 'Invited as ' + this.state.invite.email + '.' : 'For the DeepWork team.',
      firstLabel: inv ? 'Your name' : 'Email', firstType: inv ? 'text' : 'email', firstAuto: inv ? 'name' : 'username', passAuto: inv ? 'new-password' : 'current-password',
      submitLabel: this.state.busy ? (inv ? 'Creating your account…' : 'Signing in…') : (inv ? 'Create account' : 'Sign in'), busy: this.state.busy,
      forgot: (e) => { e.preventDefault(); this.setState({ forgot: !this.state.forgot }); },
      foot, hasFoot: !!foot
    };
  }
}

const CSS = "body{margin:0}\n.dw button:focus-visible,.dw a:focus-visible,.dw input:focus{outline:3px solid #B5532F;outline-offset:1px}\n@keyframes dwWave{0%,100%{transform:scaleY(.15)}50%{transform:scaleY(1)}}\n@keyframes dwUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}\n@keyframes dwBig{from{stroke-dasharray:0 238.76}to{stroke-dasharray:191.01 238.76}}\n@keyframes dwBigDot{0%{transform:scale(0)}65%{transform:scale(1.35)}100%{transform:scale(1)}}\n@keyframes dwShake{0%,100%{transform:none}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}\n.dw .in{animation:dwUp .6s cubic-bezier(.2,.8,.2,1) both}\n@media (prefers-reduced-motion: reduce){.dw *{animation:none!important}}";

export default class DashLogin extends Component {
  render() {
    const __dc = this.renderVals() || {};
    return (<>
      <DcStyle css={CSS} />
      <div className="dw" style={{ width: "100%", minHeight: "100vh", display: "flex", fontFamily: "Inter, Arial, sans-serif", color: "#141413", background: "#FAF9F5" }}><aside style={{ flex: "0 0 620px", background: "#1C1B19", color: "#FAF9F5", padding: "48px 56px", boxSizing: "border-box", display: "flex", flexDirection: "column", position: "relative", overflow: "hidden" }}><div><Logo size="28" variant="wordmark" tone="dark" /></div><svg aria-hidden="true" width="520" height="520" viewBox="0 0 100 100" style={{ position: "absolute", right: "-170px", top: "-150px", opacity: ".14", pointerEvents: "none" }}><circle cx="50" cy="50" r="38" fill="none" stroke="#D97757" strokeWidth="15" strokeLinecap="round" strokeDasharray="191.01 238.76" transform="rotate(-90 50 50)" style={{ animation: "dwBig 2.2s cubic-bezier(.2,.8,.2,1) both" }} /><circle cx="27.7" cy="19.3" r="7.5" fill="#F1B49C" style={{ transformBox: "fill-box", transformOrigin: "center", animation: "dwBigDot .7s cubic-bezier(.2,.8,.2,1) 2s both" }} /></svg><div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: "28px" }}><div aria-hidden="true" style={{ display: "flex", alignItems: "center", gap: "4px", height: "120px" }}>{dcList(__dc.bars).map((b, $index) => (<React.Fragment key={$index}><span style={dcStyle(b)} /></React.Fragment>))}</div><p className="in" style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "36px", lineHeight: "46px", letterSpacing: "-0.01em", maxWidth: "15em" }}>Every call answered. Every order in one place.</p>{(__dc.pulse) ? (<><div className="in" style={{ animationDelay: "120ms", display: "flex", gap: "36px" }}><div><div style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "30px", color: "#F1B49C" }}>{dcInterp(__dc.pulseCalls)}</div><div style={{ fontSize: "13px", color: "#A8A69D" }}>calls this fortnight</div></div><div><div style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "30px", color: "#F1B49C" }}>{dcInterp(__dc.pulseOrders)}</div><div style={{ fontSize: "13px", color: "#A8A69D" }}>orders by phone</div></div><div><div style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "30px", color: "#F1B49C" }}>{dcInterp(__dc.pulseReply)}</div><div style={{ fontSize: "13px", color: "#A8A69D" }}>typical reply</div></div></div></>) : null}</div></aside><div style={{ flex: "1", display: "flex", alignItems: "center", justifyContent: "center", padding: "48px" }}><div className="in" style={{ width: "400px", display: "flex", flexDirection: "column", gap: "24px" }}>{(__dc.done) ? (<><div style={{ display: "flex", flexDirection: "column", gap: "16px" }}><span style={{ width: "52px", height: "52px", borderRadius: "16px", background: "#EEF3E8", display: "flex", alignItems: "center", justifyContent: "center" }}><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#5A6B44" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg></span><h1 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "34px" }}>{"Welcome back, "}{dcInterp(__dc.first)}</h1><p style={{ margin: "0", fontSize: "15px", color: "#5E5D59" }}>{dcInterp(__dc.status)}</p><DcLink href={__dc.next} style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "48px", borderRadius: "12px", background: "#B5532F", color: "#FFFFFF", textDecoration: "none", fontWeight: "600", fontSize: "15px" }}>{dcInterp(__dc.goLabel)}</DcLink></div></>) : null}{(__dc.form) ? (<><form onSubmit={__dc.submit} noValidate style={{ display: "flex", flexDirection: "column", gap: "18px" }}><div><h1 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "36px", lineHeight: "42px" }}>{dcInterp(__dc.title)}</h1><p style={{ margin: "6px 0 0", fontSize: "15px", color: "#5E5D59" }}>{dcInterp(__dc.sub)}</p></div>{(__dc.wrong) ? (<><div role="alert" style={{ padding: "12px 14px", borderRadius: "12px", background: "#FBEDE9", border: "1px solid #EBC3B9", fontSize: "14px", lineHeight: "21px", animation: "dwShake .35s ease-in-out" }}>{dcInterp(__dc.errText)}</div></>) : null}<div style={{ display: "flex", flexDirection: "column", gap: "6px" }}><label htmlFor="l-email" style={{ fontSize: "14px", fontWeight: "500" }}>{dcInterp(__dc.firstLabel)}</label><input id="l-email" type={__dc.firstType} autoComplete={__dc.firstAuto} placeholder={__dc.firstType === "email" ? "you@deepwork.example" : "Your full name"} onChange={__dc.setEmail} style={{ height: "48px", padding: "0 14px", border: "1px solid #C9C6BB", borderRadius: "12px", fontFamily: "Inter, Arial, sans-serif", fontSize: "15px", background: "#FFFFFF" }} /></div><div style={{ display: "flex", flexDirection: "column", gap: "6px" }}><div style={{ display: "flex" }}><label htmlFor="l-pass" style={{ flex: "1", fontSize: "14px", fontWeight: "500" }}>Password</label><DcLink href="#" onClick={__dc.forgot} style={{ fontSize: "13px", fontWeight: "600", color: "#B5532F", textDecoration: "none" }}>Forgot it?</DcLink></div><div style={{ position: "relative" }}><input id="l-pass" type={__dc.passType} autoComplete={__dc.passAuto} onChange={__dc.setPass} style={{ width: "100%", boxSizing: "border-box", height: "48px", padding: "0 64px 0 14px", border: "1px solid #C9C6BB", borderRadius: "12px", fontFamily: "Inter, Arial, sans-serif", fontSize: "15px", background: "#FFFFFF" }} /><button type="button" onClick={__dc.toggleShow} style={{ position: "absolute", right: "6px", top: "6px", height: "36px", padding: "0 10px", border: "0", borderRadius: "8px", background: "none", fontFamily: "Inter, Arial, sans-serif", fontSize: "13px", fontWeight: "600", color: "#5E5D59", cursor: "pointer" }}>{dcInterp(__dc.showLabel)}</button></div></div><button type="submit" disabled={__dc.busy} aria-busy={__dc.busy} style={{ height: "48px", border: "0", borderRadius: "12px", background: "#B5532F", color: "#FFFFFF", fontFamily: "Inter, Arial, sans-serif", fontWeight: "600", fontSize: "15px", cursor: "pointer" }}>{dcInterp(__dc.submitLabel)}</button>{(__dc.hasFoot) ? (<><p role="note" style={{ margin: "0", fontSize: "12px", color: "#6F6E68" }}>{dcInterp(__dc.foot)}</p></>) : null}</form></>) : null}</div></div></div>
    </>);
  }
}
DashLogin.displayName = "DashLogin";
DashLogin.designTitle = "Dashboard: Sign in";
DashLogin.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600&display=swap"];
