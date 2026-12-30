'use client';
/* eslint-disable */
// Generated from the DeepWork design file DashEmails.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcLink, DcStyle, dcInterp, dcList, dcStyle } from '../lib/dc';
import { api, attachData, toast } from '../lib/client';
import DashNav from './DashNav';
import DashTop from './DashTop';
import Logo from './Logo';

export const DESIGN_PROPS = {"$preview":{"width":1440,"height":1240}};

// ---- logic (from the design) ----
const T = { Sent: ['#EEF3E8', '#3F4B30', '#9AB07D'], Delivered: ['#5A6B44', '#FFFFFF', '#5A6B44'], Retrying: ['#FBF3DF', '#7A5C0E', '#D9A63A'], Bounced: ['#FBEDE6', '#9E2F1F', '#C2412D'], Queued: ['#EFEDE6', '#5E5D59', '#B9B6AA'] };
const DOTS = { ok: '#9AB07D', done: '#5A6B44', warn: '#D9A63A', next: '#D1CFC5', bad: '#C2412D' };
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
// Common slips in email addresses, so a bounced address comes back with a likely fix filled in
const SLIPS = { 'exmaple.com': 'example.com', 'examlpe.com': 'example.com', 'gmial.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmai.com': 'gmail.com',
  'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'outlok.com': 'outlook.com', 'iclod.com': 'icloud.com' };
function likelyFix(addr) {
  const [user, dom] = String(addr || '').split('@');
  if (!dom) return addr || '';
  let d = dom.toLowerCase().replace(/\.con$/, '.com').replace(/\.cmo$/, '.com');
  d = SLIPS[d] || d;
  return user + '@' + d;
}

class Component extends DCLogic {
  constructor(p) {
    super(p);
    const R = this.rows(p.data);
    const first = R.find((r) => r[5] === 'Retrying' || r[5] === 'Bounced');
    this.state = { open: first ? first[0] : null, f: 'All', busy: null, fixes: {}, gen: 0 };
    this.tm = [];
  }
  componentDidMount() { attachData(this, 'emails'); this.poll(20000); }
  componentWillUnmount() { this.tm.forEach(clearTimeout); if (this.stopData) this.stopData(); }
  rows(d) { return ((d || this.state.api || this.props.data || {}).R) || []; }
  async act(r, path, body, okText) {
    this.setState({ busy: r[0] });
    try {
      const out = await api('POST', '/emails/' + r[0] + path, body);
      // the server sends it in the background: look again shortly for the result
      this.tm.push(setTimeout(async () => { await this.reload(); this.setState({ busy: null }); }, 1500));
      toast(this, out && out.sending === false ? 'Queued. It goes out once an email account is connected.' : okText);
    } catch (e) {
      this.setState({ busy: null });
      toast(this, e.message || 'That did not work.', true);
    }
  }
  renderVals() {
    const s = this.state;
    const data = this.state.api || this.props.data || {};
    const R = this.rows();
    const status = (r) => r[5];
    const counts = { Sent: 0, Delivered: 0, Retrying: 0, Bounced: 0 };
    let queued = 0;
    R.forEach((r) => { if (status(r) === 'Queued') queued++; else counts[status(r)]++; });
    if (queued || data.enabled === false) counts.Queued = queued;
    const list = R.filter((r) => s.f === 'All' || status(r) === s.f);
    const anim = s.gen % 2 ? 'dwUpB' : 'dwUp';
    const total = R.length;
    const mail = data.mail || {};
    const tone = mail.problem ? ['#C2412D', '#FBEDE6'] : mail.connected || mail.other ? ['#5A6B44', '#EEF3E8'] : ['#D9A63A', '#FBF3DF'];
    return {
      mailDot: tone[0], mailRing: '0 0 0 4px ' + tone[1],
      mailLabel: mail.problem ? 'Google stopped accepting' : mail.connected ? 'Sending from Gmail' : mail.other ? 'Sending through' : 'Sending is off',
      mailTitle: mail.connected ? mail.address : mail.other || 'Connect a Google account',
      lede: 'Every email the system sent to customers and to you, and what happened to it.' + (data.enabled === false ? ' Sending is off until you connect a Google account; new emails wait as Queued.' : ''),
      stats: [['All', total, '#141413']].concat(Object.keys(counts).map((k) => [k, counts[k], T[k][2]])).map(([l, v, c]) => { const on = s.f === l; return { l: l === 'All' ? 'All emails' : l, v: String(v), on: String(on), pick: () => this.setState({ f: l, gen: s.gen + 1 }),
        style: 'flex:1 1 120px;display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:12px 14px;border-radius:14px;cursor:pointer;text-align:left;transition:background-color .2s,border-color .2s;' + (on ? 'background:#1C1B19;color:#FAF9F5;border:1px solid #1C1B19' : 'background:#FAF9F5;color:#141413;border:1px solid #EFEDE6'),
        dot: 'width:8px;height:8px;border-radius:50%;background:' + c + (l === 'Retrying' && v ? ';animation:dwPulse 1.6s ease-out infinite' : '') }; }),
      bar: Object.keys(counts).filter((k) => counts[k]).map((k, i) => 'flex:' + counts[k] + ' 1 0;background:' + T[k][2] + ';transform-origin:left;animation:dwGrowX .8s cubic-bezier(.2,.8,.2,1) ' + (i * 90) + 'ms both'),
      rows: list.map((r, k) => { const stt = status(r); const op = s.open === r[0]; const busy = s.busy === r[0];
        const fix = s.fixes[r[0]] !== undefined ? s.fixes[r[0]] : likelyFix(r[3]);
        return { time: r[1], kind: r[2], to: r[3], ref: r[4], status: stt, open: String(op), isOpen: op, subject: r[6], body: r[7], cta: r[8],
          toggle: () => this.setState({ open: op ? null : r[0] }),
          row: 'width:100%;display:grid;grid-template-columns:130px 1.4fr 1.4fr 1fr 130px 40px;gap:12px;align-items:center;padding:13px 18px;border:0;background:' + (op ? '#FBF8F3' : '#FFFFFF') + ';cursor:pointer;text-align:left;color:#141413;animation:' + anim + ' .4s cubic-bezier(.2,.8,.2,1) ' + (k * 40) + 'ms both',
          chip: 'display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border-radius:999px;font-size:12px;font-weight:500;transition:background-color .3s;background:' + T[stt][0] + ';color:' + T[stt][1],
          dot: 'width:6px;height:6px;border-radius:50%;background:' + T[stt][1],
          chev: 'transition:transform .3s;transform:rotate(' + (op ? 180 : 0) + 'deg)',
          events: (r[12] || []).map(([t, w, c], i) => ({ t, w, row: 'display:flex;align-items:center;gap:10px;padding:8px 0;border-left:2px solid #EFEDE6;margin-left:4px;padding-left:14px;position:relative;animation:dwOpen .3s ease ' + (i * 80) + 'ms both', dot: 'position:absolute;left:-6px;width:10px;height:10px;border-radius:50%;background:' + (DOTS[c] || DOTS.next) })),
          canRetry: stt === 'Retrying' || stt === 'Queued', busy, retryLabel: busy ? 'Trying now' : 'Try again now',
          retry: () => this.act(r, '/retry', undefined, 'Sending it again now.'),
          canFix: stt === 'Bounced', fix, setFix: (e) => this.setState({ fixes: Object.assign({}, s.fixes, { [r[0]]: e.target.value }) }),
          resend: (e) => {
            e.preventDefault();
            const to = String(fix).trim();
            if (!EMAIL.test(to)) { toast(this, 'Enter a full email address, like name@example.com.', true); return; }
            this.act(r, '/resend', { to }, 'Sending it to ' + to + '.');
          } }; })
    };
  }
}

const CSS = "body{margin:0;background:#F6F4EE}\n.dw a{color:#B5532F}.dw a:hover{color:#9A4426}\n.dw button,.dw input{font:inherit}\n.dw :focus-visible{outline:3px solid #B5532F;outline-offset:2px;border-radius:6px}\n.dw input:focus{outline:none;border-color:#141413!important;box-shadow:0 0 0 4px rgba(217,119,87,.22)}\n@keyframes dwUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}\n@keyframes dwUpB{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}\n@keyframes dwGrowX{from{transform:scaleX(0)}to{transform:scaleX(1)}}\n@keyframes dwSpin{to{transform:rotate(360deg)}}\n@keyframes dwOpen{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}\n@keyframes dwPulse{0%{box-shadow:0 0 0 0 rgba(217,166,58,.55)}100%{box-shadow:0 0 0 8px rgba(217,166,58,0)}}\n.dw main>section{animation:dwUp .55s cubic-bezier(.2,.8,.2,1) both}\n.dw .tr{transition:background-color .15s}.dw .tr:hover{background:#FBF8F3}\n@media (prefers-reduced-motion: reduce){.dw *{animation:none!important;transition:none!important}}";

export default class DashEmails extends Component {
  render() {
    const __dc = this.renderVals() || {};
    return (<>
      <DcStyle css={CSS} />
      <div className="dw" style={{ display: "flex", flexWrap: "wrap", alignItems: "stretch", background: "#F6F4EE", color: "#141413", fontFamily: "Inter, Arial, sans-serif", minHeight: "100vh" }}><div style={{ flex: "0 0 240px", background: "#1C1B19" }}><DashNav active="emails" /></div><div style={{ flex: "999 1 560px", minWidth: "0" }}><DashTop crumb="Email log" /><main style={{ padding: "28px", maxWidth: "1240px", display: "flex", flexDirection: "column", gap: "16px" }}><section style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "12px" }}><div style={{ marginRight: "auto" }}><h1 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "34px", lineHeight: "40px" }}>Email log</h1><p style={{ margin: "4px 0 0", fontSize: "14px", color: "#5E5D59" }}>{dcInterp(__dc.lede)}</p></div><DcLink href="DashEmailSetup.dc.html" style={{ display: "inline-flex", alignItems: "center", gap: "10px", minHeight: "48px", padding: "0 14px 0 12px", borderRadius: "14px", background: "#FFFFFF", border: "1px solid #E8E6DC", color: "#141413", textDecoration: "none" }}><span style={{ width: "8px", height: "8px", borderRadius: "50%", flex: "none", background: __dc.mailDot, boxShadow: __dc.mailRing }} /><span style={{ display: "flex", flexDirection: "column" }}><span style={{ fontSize: "12px", color: "#5E5D59" }}>{dcInterp(__dc.mailLabel)}</span><span style={{ fontSize: "14px", fontWeight: "600" }}>{dcInterp(__dc.mailTitle)}</span></span><span style={{ marginLeft: "6px", fontSize: "13px", fontWeight: "600", color: "#B5532F" }}>Email settings</span></DcLink></section><section style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "20px", padding: "18px 20px", display: "flex", flexDirection: "column", gap: "12px" }}><div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>{dcList(__dc.stats).map((t, $index) => (<React.Fragment key={$index}><button type="button" onClick={t?.pick} aria-pressed={t?.on} style={dcStyle(t?.style)}><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "26px", lineHeight: "28px" }}>{dcInterp(t?.v)}</span><span style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12px" }}><span style={dcStyle(t?.dot)} />{dcInterp(t?.l)}</span></button></React.Fragment>))}</div><div style={{ display: "flex", gap: "3px", height: "10px", borderRadius: "6px", overflow: "hidden" }}>{dcList(__dc.bar).map((b, $index) => (<React.Fragment key={$index}><span style={dcStyle(b)} /></React.Fragment>))}</div></section><section style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "20px", overflow: "hidden" }}><div style={{ display: "grid", gridTemplateColumns: "130px 1.4fr 1.4fr 1fr 130px 40px", gap: "12px", padding: "12px 18px", fontSize: "12px", fontWeight: "600", color: "#5E5D59", background: "#FAF9F5" }}><span>Sent</span><span>Email</span><span>To</span><span>About</span><span>Status</span><span /></div>{dcList(__dc.rows).map((r, $index) => (<React.Fragment key={$index}><div style={{ borderTop: "1px solid #EFEDE6" }}><button type="button" className="tr" onClick={r?.toggle} aria-expanded={r?.open} style={dcStyle(r?.row)}><span style={{ fontSize: "13px", color: "#3D3C38" }}>{dcInterp(r?.time)}</span><span style={{ fontSize: "14px", fontWeight: "500" }}>{dcInterp(r?.kind)}</span><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "12px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{dcInterp(r?.to)}</span><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "12px", color: "#B5532F" }}>{dcInterp(r?.ref)}</span><span><span style={dcStyle(r?.chip)}><span style={dcStyle(r?.dot)} />{dcInterp(r?.status)}</span></span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5E5D59" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={dcStyle(r?.chev)}><path d="m6 9 6 6 6-6" /></svg></button>{(r?.isOpen) ? (<><div style={{ display: "flex", flexWrap: "wrap", gap: "18px", padding: "4px 18px 20px", animation: "dwOpen .35s cubic-bezier(.2,.8,.2,1) both" }}><div style={{ flex: "1 1 340px", border: "1px solid #E8E6DC", borderRadius: "16px", overflow: "hidden", background: "#FAF9F5" }}><div style={{ padding: "14px 16px", borderBottom: "1px solid #E8E6DC", display: "flex", flexDirection: "column", gap: "4px", background: "#FFFFFF" }}><span style={{ fontSize: "12px", color: "#5E5D59" }}>Subject</span><span style={{ fontSize: "14px", fontWeight: "600" }}>{dcInterp(r?.subject)}</span></div><div style={{ padding: "18px 16px", display: "flex", flexDirection: "column", gap: "12px" }}><Logo size="18" variant="wordmark" tone="light" /><p style={{ margin: "0", fontSize: "14px", lineHeight: "22px", color: "#3D3C38" }}>{dcInterp(r?.body)}</p><span style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", height: "34px", padding: "0 14px", borderRadius: "10px", background: "#B5532F", color: "#FFFFFF", fontSize: "13px", fontWeight: "600" }}>{dcInterp(r?.cta)}</span></div></div><div style={{ flex: "1 1 280px", display: "flex", flexDirection: "column", gap: "12px" }}><div style={{ fontSize: "13px", fontWeight: "600" }}>What happened</div><ol style={{ listStyle: "none", margin: "0", padding: "0", display: "flex", flexDirection: "column" }}>{dcList(r?.events).map((e, $index) => (<React.Fragment key={$index}><li style={dcStyle(e?.row)}><span style={dcStyle(e?.dot)} /><span style={{ flex: "1", fontSize: "13px" }}>{dcInterp(e?.t)}</span><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "12px", color: "#5E5D59" }}>{dcInterp(e?.w)}</span></li></React.Fragment>))}</ol>{(r?.canRetry) ? (<><button type="button" onClick={r?.retry} disabled={r?.busy} style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: "8px", minHeight: "42px", padding: "0 16px", border: "0", borderRadius: "12px", background: "#141413", color: "#FAF9F5", fontWeight: "600", cursor: "pointer" }}>{(r?.busy) ? (<><span style={{ width: "14px", height: "14px", borderRadius: "50%", border: "2px solid rgba(255,255,255,.35)", borderTopColor: "#FFFFFF", animation: "dwSpin .7s linear infinite" }} /></>) : null}{dcInterp(r?.retryLabel)}</button></>) : null}{(r?.canFix) ? (<><form noValidate onSubmit={r?.resend} style={{ display: "flex", flexDirection: "column", gap: "6px" }}><label htmlFor="fix-addr" style={{ fontSize: "13px", fontWeight: "600" }}>Correct the address and resend</label><div style={{ display: "flex", gap: "8px" }}><input id="fix-addr" type="email" value={r?.fix} onChange={r?.setFix} style={{ flex: "1", height: "42px", padding: "0 12px", border: "1.5px solid #D1CFC5", borderRadius: "12px", background: "#FAF9F5", fontFamily: "'JetBrains Mono', monospace", fontSize: "13px" }} /><button type="submit" style={{ minHeight: "42px", padding: "0 16px", border: "0", borderRadius: "12px", background: "#B5532F", color: "#FFFFFF", fontWeight: "600", cursor: "pointer" }}>Resend</button></div></form></>) : null}</div></div></>) : null}</div></React.Fragment>))}</section></main></div></div>
    </>);
  }
}
DashEmails.displayName = "DashEmails";
DashEmails.designTitle = "Dashboard: Email log";
DashEmails.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600&family=JetBrains+Mono:wght@500&display=swap"];
