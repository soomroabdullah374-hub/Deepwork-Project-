'use client';
/* eslint-disable */
// Generated from the DeepWork design file DashSettings.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcLink, DcStyle, dcInterp, dcList, dcStyle, dcText } from '../lib/dc';
import { api, attachData, toast } from '../lib/client';
import DashNav from './DashNav';
import DashTop from './DashTop';
import Logo from './Logo';

export const DESIGN_PROPS = {"$preview":{"width":1440,"height":1100}};

// ---- logic (from the design) ----
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const DN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const HRS = ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00'];
const NOT_OWNER = 'Only the owner can change these settings.';
// /settings?tab=email opens a section directly
const TAB = { hours: 0, alerts: 1, team: 2, phone: 3, email: 4 };
const J = (x) => JSON.stringify(x);
const copy = (x) => JSON.parse(J(x));

/** '+923005550101' -> '+92 300 555 0101', '+922100000000' -> '+92 21 0000 0000'; other numbers as they are. */
function fmtPhone(n) {
  const d = String(n || '').replace(/[^\d+]/g, '');
  let m = d.match(/^\+92(3\d\d)(\d{3})(\d{4})$/);
  if (m) return '+92 ' + m[1] + ' ' + m[2] + ' ' + m[3];
  m = d.match(/^\+92(\d\d)(\d{4})(\d{4})$/);
  if (m) return '+92 ' + m[1] + ' ' + m[2] + ' ' + m[3];
  return n || '';
}

/** The saved settings as the form edits them: roles by user id, invites as {email, role}. */
function savedForm(d) {
  const B = (d && d.BASE) || {};
  const team = (d && d.team) || [];
  return {
    days: copy(B.days || [[1, '09:00', '18:00'], [1, '09:00', '18:00'], [1, '09:00', '18:00'], [1, '09:00', '18:00'], [1, '09:00', '18:00'], [1, '10:00', '15:00'], [0, '09:00', '18:00']]),
    alerts: copy(B.alerts || [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 1, 0], [1, 0, 0]]),
    roles: Object.fromEntries(team.map((m) => [m.id, m.role])),
    invites: copy(B.invites || []),
  };
}

/** A time picker's choices, with the saved time added if it is not one of them. */
function withValue(list, v) { return list.includes(v) ? list : list.concat([v]).sort(); }

class Component extends DCLogic {
  constructor(p) {
    super(p);
    this.BASE = savedForm(p.data);
    this.state = Object.assign(copy(this.BASE), { tab: TAB[(p.query || {}).tab] || 0, inv: '', invErr: false, calling: false, saving: false, saved: false, gen: 0 });
    this.tm = [];
  }
  componentDidMount() { attachData(this, 'settings'); this.poll(60000); this.watchTest(this.data()); }
  componentWillUnmount() { this.tm.forEach(clearTimeout); if (this.stopData) this.stopData(); }
  componentDidUpdate(_, prev) {
    if (this.state.api && this.state.api !== prev.api) {
      // someone else saved: show their settings, unless this person is in the middle of changes
      const fresh = savedForm(this.state.api);
      if (J(fresh) !== J(this.BASE) && !this.changes().some(Boolean) && !this.state.saving) {
        this.BASE = fresh;
        this.setState(copy(fresh));
      }
      this.watchTest(this.state.api);
    }
  }
  data() { return this.state.api || this.props.data || {}; }
  owner() { return (((this.data().nav || {}).user || {}).role) === 'Owner'; }
  team() { return this.data().team || []; }
  testState(d) { return (((d || this.data()).phone || {}).test || {}).state || 'idle'; }
  /** Look every 2 seconds while a test call is in progress, otherwise every minute. */
  watchTest(d) {
    const busy = ['ringing', 'answer'].includes(this.testState(d));
    if (busy !== !!this.fast && this.poll) { this.fast = busy; this.poll(busy ? 2000 : 60000); }
  }
  /** Which sections have unsaved changes: hours, alerts, team, phone line, email sending (it has its own screen). */
  changes() {
    const s = this.state, B = this.BASE;
    const team = this.team().some((m) => (s.roles[m.id] || m.role) !== m.role) || J(s.invites) !== J(B.invites);
    return [J(s.days) !== J(B.days), J(s.alerts) !== J(B.alerts), team, false, false];
  }
  /** Change the form, if this person may. */
  edit(patch) {
    if (!this.owner()) { toast(this, NOT_OWNER, true); return; }
    this.setState(Object.assign({ saved: false }, patch));
  }
  hoursProblem() {
    const bad = this.state.days.findIndex((d) => d[0] && d[1] >= d[2]);
    return bad < 0 ? '' : DN[bad] + ' closes before it opens. Pick a later closing time.';
  }
  async save() {
    const s = this.state;
    if (!this.owner()) { toast(this, NOT_OWNER, true); return; }
    const problem = this.hoursProblem();
    if (problem) { this.setState({ tab: 0, gen: s.gen + 1 }); toast(this, problem, true); return; }
    const roles = {}, remove = [];
    this.team().forEach((m) => {
      const r = s.roles[m.id] || m.role;
      if (r === 'Remove') remove.push(m.id);
      else if (r !== m.role) roles[m.id] = r;
    });
    this.setState({ saving: true });
    try {
      const out = await api('PUT', '/settings', { days: s.days, alerts: s.alerts, roles, remove, invites: s.invites });
      const d = await this.reload();
      this.BASE = savedForm(d || this.data());
      this.setState(Object.assign(copy(this.BASE), { saving: false, saved: true }));
      this.tm.push(setTimeout(() => this.setState({ saved: false }), 3000));
      const sent = (out && out.invited) || [];
      if (sent.length) toast(this, 'Invite sent to ' + sent.join(', ') + '.');
    } catch (e) {
      this.setState({ saving: false });
      toast(this, e.message || 'The settings were not saved. Try again.', true);
    }
  }
  async testCall() {
    if (!this.owner()) { toast(this, 'Only the owner can send a test call.', true); return; }
    this.setState({ calling: true });
    try {
      await api('POST', '/settings/test-call');
      const d = await this.reload();
      this.watchTest(d);
    } catch (e) {
      toast(this, e.message || 'The test call could not be placed.', true);
    }
    this.setState({ calling: false });
  }
  renderVals() {
    const s = this.state; const B = this.BASE;
    const data = this.data();
    const owner = this.owner();
    const dirtyBy = this.changes();
    const nDirty = dirtyBy.filter(Boolean).length;
    const TABS = [['Business hours', 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z'], ['Alerts', 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0'], ['Team', 'M16 21v-2a4 4 0 0 0-8 0v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'], ['Phone line', 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7'], ['Email sending', 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6']];
    const setDay = (i, k, v) => { const d = s.days.map((x) => x.slice()); d[i][k] = v; this.edit({ days: d }); };
    const open = s.days.map((d, i) => d[0] ? DN[i].slice(0, 3) + ' ' + d[1].slice(0, 2).replace(/^0/, '') + ' to ' + d[2].slice(0, 2).replace(/^0/, '') : null).filter(Boolean);
    const AL = [['New order', 'Fin or the website saved an order'], ['Order needs review', 'Rush dates, large orders, unclear scope'], ['Escalation', 'A caller needs a person now'], ['Call back booked', 'A caller picked a time'], ['Email failed', 'A confirmation bounced or keeps retrying']];
    const CH = ['email', 'text', 'phone call'];
    const chip = (bg, fg) => 'height:26px;padding:0 10px;border-radius:999px;background:' + bg + ';color:' + fg + ';font-size:12px;font-weight:500;display:inline-flex;align-items:center';
    const savedInvites = new Set(B.invites.map((x) => x.email));
    const members = this.team().map((m) => {
      const role = s.roles[m.id] || m.role;
      const out = role === 'Remove';
      return { id: m.id, ini: m.ini, name: m.name, email: m.email, role, saved: m.role, pending: false,
        note: out ? 'Removed when you save' : '', noteStyle: chip('#FBEDE6', '#9E2F1F'),
        roles: (m.role === 'Owner' ? ['Owner'] : ['Staff', 'Viewer', 'Remove']).map((v) => ({ v, label: v === 'Remove' ? 'Remove from team' : v, sel: v === role })),
        setRole: (e) => this.edit({ roles: Object.assign({}, s.roles, { [m.id]: e.target.value }) }) };
    });
    const invites = s.invites.map((x, k) => {
      const sent = savedInvites.has(x.email);
      return { ini: x.email.slice(0, 2).toUpperCase(), name: x.email.split('@')[0], email: x.email, role: x.role, pending: true,
        note: sent ? 'Invite sent' : 'Sent when you save', noteStyle: sent ? chip('#FBF3DF', '#7A5C0E') : chip('#EFEDE6', '#5E5D59'),
        roles: ['Staff', 'Viewer', 'Cancel'].map((v) => ({ v, label: v === 'Cancel' ? 'Cancel invite' : v, sel: v === x.role })),
        setRole: (e) => {
          const v = e.target.value;
          this.edit({ invites: v === 'Cancel' ? s.invites.filter((_, j) => j !== k) : s.invites.map((y, j) => j === k ? { email: y.email, role: v } : y) });
        } };
    });
    const phone = data.phone || {};
    const test = phone.test || {};
    const t = s.calling ? 'ringing' : (test.state || 'idle');
    const ready = !!phone.alerts;
    const hand = fmtPhone(phone.owner_phone);
    const mail = data.mail || {};
    const mailOn = (mail.on || 0) + ' of ' + (mail.count || 0) + ' email types on.';
    return {
      lede: owner ? 'Hours, alerts, people, the phone line and email sending. Changes are saved together.' : 'Hours, alerts, people, the phone line and email sending. Only the owner can change them.',
      tabs: TABS.map(([n, icon], i) => ({ n, icon, cur: i === s.tab ? 'page' : 'false', dirty: dirtyBy[i], pick: () => this.setState({ tab: i, gen: s.gen + 1 }),
        style: 'display:flex;align-items:center;gap:12px;min-height:46px;padding:0 14px;border:0;border-radius:12px;cursor:pointer;font-size:14px;font-weight:500;' + (i === s.tab ? 'background:#FFFFFF;color:#141413;box-shadow:0 1px 4px rgba(20,20,19,.08),inset 3px 0 0 #D97757' : 'background:transparent;color:#5E5D59') })),
      panel: 'flex:1 1 520px;background:#FFFFFF;border:1px solid #E8E6DC;border-radius:22px;padding:24px;animation:' + (s.gen % 2 ? 'dwIn' : 'dwInB') + ' .4s cubic-bezier(.2,.8,.2,1) both',
      tHours: s.tab === 0, tAlerts: s.tab === 1, tTeam: s.tab === 2, tPhone: s.tab === 3, tMail: s.tab === 4,
      copyMon: () => { const d = s.days.map((x, i) => i < 5 ? s.days[0].slice() : x.slice()); this.edit({ days: d }); },
      days: s.days.map((d, i) => ({ n: DN[i], on: !!d[0], off: !d[0], onStr: String(!!d[0]), aria: DN[i] + ' open', flip: () => setDay(i, 0, d[0] ? 0 : 1),
        setFrom: (e) => setDay(i, 1, e.target.value), setTo: (e) => setDay(i, 2, e.target.value),
        fromOpts: withValue(HRS.slice(0, 8), d[1]).map((h) => ({ v: h, sel: h === d[1] })), toOpts: withValue(HRS.slice(5), d[2]).map((h) => ({ v: h, sel: h === d[2] })),
        row: 'display:flex;flex-wrap:wrap;align-items:center;gap:14px;min-height:54px;padding:4px 0;border-top:1px solid #EFEDE6',
        track: 'position:relative;width:48px;height:28px;flex:0 0 48px;border:0;border-radius:999px;cursor:pointer;padding:0;background:' + (d[0] ? '#B5532F' : '#D1CFC5'),
        knob: 'position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#FFFFFF;box-shadow:0 1px 3px rgba(0,0,0,.2);transform:translateX(' + (d[0] ? 20 : 0) + 'px)' })),
      afterHours: 'Our team is in ' + (open.length ? open.join(', ') : 'by appointment') + '. I can take your order now, or book a call back for when they are in.',
      alerts: AL.map(([n, d], r) => ({ n, d, cells: CH.map((c, k) => { const on = !!s.alerts[r][k];
        return { on: String(on), aria: n + ' by ' + c, anim: on ? 'animation:dwCheck .35s ease both' : 'stroke-dashoffset:30',
          flip: () => { const a = s.alerts.map((x) => x.slice()); a[r][k] = on ? 0 : 1; if (r === 2 && !a[r].some(Boolean)) { toast(this, 'Escalations need at least one way to reach you.', true); return; } this.edit({ alerts: a }); },
          style: 'width:32px;height:32px;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;' + (on ? 'background:#141413;color:#FAF9F5;border:1.5px solid #141413' : 'background:#FFFFFF;color:transparent;border:1.5px solid #D1CFC5') }; }) })),
      team: members.concat(invites).map((m, i) => Object.assign(m, { isOwner: m.role === 'Owner', hasNote: !!m.note,
        row: 'display:flex;flex-wrap:wrap;align-items:center;gap:14px;padding:12px 0;border-top:1px solid #EFEDE6;' + (m.pending ? 'animation:dwIn .4s ease both;' : '') + (m.role === 'Remove' ? 'opacity:.6' : ''),
        av: 'width:42px;height:42px;border-radius:13px;display:inline-flex;align-items:center;justify-content:center;font-weight:600;font-size:14px;background:' + (m.saved === 'Owner' ? '#1C1B19' : m.pending ? '#FBF3DF' : '#F1B49C') + ';color:' + (m.saved === 'Owner' ? '#F1B49C' : '#1C1B19') })),
      inv: s.inv, setInv: (e) => this.setState({ inv: e.target.value, invErr: false }), invErr: s.invErr,
      invStyle: 'width:100%;box-sizing:border-box;height:42px;padding:0 12px;border-radius:12px;background:#FFFFFF;font-size:14px;border:1.5px solid ' + (s.invErr ? '#9E2F1F' : '#D1CFC5'),
      invite: (e) => {
        e.preventDefault();
        if (!owner) { toast(this, NOT_OWNER, true); return; }
        const em = s.inv.trim().toLowerCase();
        if (!EMAIL.test(em)) { this.setState({ invErr: true }); return; }
        if (this.team().some((m) => m.email.toLowerCase() === em)) { toast(this, em + ' is already on the team.', true); return; }
        if (s.invites.some((x) => x.email === em)) { toast(this, em + ' is already invited.', true); return; }
        this.setState({ invites: s.invites.concat([{ email: em, role: 'Staff' }]), inv: '', saved: false });
      },
      publicNo: fmtPhone(phone.number) || 'Not set up yet', handNo: hand || 'Not set up yet',
      ringing: t === 'ringing', verified: t === 'verified', notVerified: t !== 'verified', testBusy: t === 'ringing' || t === 'answer',
      phoneDot: 'position:relative;width:46px;height:46px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:' + (t === 'verified' ? '#9AB07D' : '#D97757') + ';color:#1C1B19',
      ringIco: t === 'ringing' ? 'animation:dwRing 1.1s ease-in-out infinite' : '',
      testTitle: t === 'ringing' ? 'Calling ' + hand : t === 'answer' ? 'Answered. Press 1 on your phone' : t === 'verified' ? 'Hand-over line verified'
        : t === 'failed' ? 'Test call not confirmed' : ready ? 'Hand-over line not tested yet' : 'Phone line not set up',
      testSub: t === 'ringing' ? 'Pick up to check that hand-overs reach you.' : t === 'answer' ? 'Waiting for the key press'
        : t === 'verified' ? 'Last test passed ' + (test.when || 'just now') + '. Escalations will ring this phone.'
        : t === 'failed' ? (test.why ? test.why + ' ' : '') + 'Send another test call to try again.'
        : ready ? 'Send a test call to check that hand-overs reach your phone.' : 'Add the Twilio details and your own phone number, then send a test call.',
      testLabel: t === 'ringing' || t === 'answer' ? 'Calling' : 'Send a test call',
      test: () => this.testCall(),
      mailTitle: mail.connected ? mail.address : 'No Google account connected yet',
      mailText: mail.problem ? 'Google stopped accepting this account. Emails wait until you fix it.' : mail.connected ? 'Connected, smtp.gmail.com port ' + mail.port + '. ' + mailOn
        : mail.other ? 'Emails go out through ' + mail.other + ' until you connect one. ' + mailOn : 'Emails are written but wait here until you connect one.',
      mailDot: mail.problem ? '#C2412D' : mail.connected || mail.other ? '#5A6B44' : '#D9A63A',
      mailInk: mail.problem ? '#9E2F1F' : mail.connected || mail.other ? '#3F4B30' : '#7A5C0E',
      mailCan: owner, mailBtn: mail.connected ? 'Change or test' : 'Connect Gmail',
      mailSent: String(mail.sent || 0), mailLimit: String(mail.limit || 500), mailDelivered: mail.delivered || '–', mailReply: mail.reply_to || '–',
      dirty: nDirty > 0 && !s.saved, dirtyText: 'Unsaved changes in ' + nDirty + (nDirty === 1 ? ' section' : ' sections'),
      saving: s.saving, saveLabel: s.saving ? 'Saving' : 'Save changes',
      discard: () => this.setState(Object.assign(copy(this.BASE), { saved: false, inv: '', invErr: false })),
      save: () => { if (!s.saving) this.save(); },
      savedNote: s.saved && nDirty === 0
    };
  }
}

const CSS = "body{margin:0;background:#F6F4EE}\n.dw a{color:#B5532F}.dw a:hover{color:#9A4426}\n.dw button,.dw input,.dw select{font:inherit}\n.dw :focus-visible{outline:3px solid #B5532F;outline-offset:2px;border-radius:6px}\n.dw input:focus,.dw select:focus{outline:none;border-color:#141413!important;box-shadow:0 0 0 4px rgba(217,119,87,.22)}\n@keyframes dwUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}\n@keyframes dwIn{from{opacity:0;transform:translateX(14px)}to{opacity:1;transform:none}}\n@keyframes dwInB{from{opacity:0;transform:translateX(14px)}to{opacity:1;transform:none}}\n@keyframes dwBar{from{opacity:0;transform:translateY(110%)}to{opacity:1;transform:none}}\n@keyframes dwRipple{from{transform:scale(.7);opacity:.6}to{transform:scale(2.1);opacity:0}}\n@keyframes dwRing{0%,100%{transform:rotate(0)}15%{transform:rotate(-16deg)}30%{transform:rotate(14deg)}45%{transform:rotate(-10deg)}60%{transform:rotate(0)}}\n@keyframes dwCheck{from{stroke-dashoffset:30}to{stroke-dashoffset:0}}\n@keyframes dwSpin{to{transform:rotate(360deg)}}\n.dw main>section{animation:dwUp .55s cubic-bezier(.2,.8,.2,1) both}\n.dw .nv{transition:background-color .2s,color .2s}.dw .nv:hover{background:#EFEDE6}\n.dw .sw{transition:background-color .25s}.dw .sw span{transition:transform .25s cubic-bezier(.2,.8,.2,1)}\n.dw .ck{transition:background-color .2s,transform .15s}.dw .ck:active{transform:scale(.9)}\n@media (prefers-reduced-motion: reduce){.dw *{animation:none!important;transition:none!important}}";

export default class DashSettings extends Component {
  render() {
    const __dc = this.renderVals() || {};
    return (<>
      <DcStyle css={CSS} />
      <div className="dw" style={{ display: "flex", flexWrap: "wrap", alignItems: "stretch", background: "#F6F4EE", color: "#141413", fontFamily: "Inter, Arial, sans-serif", minHeight: "100vh" }}><div style={{ flex: "0 0 240px", background: "#1C1B19" }}><DashNav active="settings" /></div><div style={{ flex: "999 1 560px", minWidth: "0", position: "relative" }}><DashTop crumb="Settings" /><main style={{ padding: "28px 28px 110px", maxWidth: "1240px", display: "flex", flexDirection: "column", gap: "16px" }}><section><h1 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "34px", lineHeight: "40px" }}>Settings</h1><p style={{ margin: "4px 0 0", fontSize: "14px", color: "#5E5D59" }}>{dcInterp(__dc.lede)}</p></section><section style={{ display: "flex", flexWrap: "wrap", gap: "18px", alignItems: "flex-start" }}><nav aria-label="Settings sections" style={{ flex: "0 0 220px", display: "flex", flexDirection: "column", gap: "4px", position: "sticky", top: "20px" }}>{dcList(__dc.tabs).map((t, $index) => (<React.Fragment key={$index}><button type="button" className="nv" onClick={t?.pick} aria-current={t?.cur} style={dcStyle(t?.style)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={t?.icon} /></svg><span style={{ flex: "1", textAlign: "left" }}>{dcInterp(t?.n)}</span>{(t?.dirty) ? (<><span style={{ width: "7px", height: "7px", borderRadius: "50%", background: "#D97757" }} /></>) : null}</button></React.Fragment>))}</nav><div style={dcStyle(__dc.panel)}>{(__dc.tHours) ? (<><div style={{ display: "flex", flexDirection: "column", gap: "14px" }}><div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: "10px" }}><h2 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "24px" }}>When people are in</h2><button type="button" onClick={__dc.copyMon} style={{ minHeight: "36px", padding: "0 12px", borderRadius: "10px", border: "1px solid #D1CFC5", background: "#FFFFFF", cursor: "pointer", fontSize: "13px" }}>Copy Monday to weekdays</button></div>{dcList(__dc.days).map((d, $index) => (<React.Fragment key={$index}><div style={dcStyle(d?.row)}><span style={{ width: "110px", fontWeight: "500", fontSize: "15px" }}>{dcInterp(d?.n)}</span><button type="button" role="switch" className="sw" aria-checked={d?.onStr} aria-label={d?.aria} onClick={d?.flip} style={dcStyle(d?.track)}><span style={dcStyle(d?.knob)} /></button>{(d?.on) ? (<><span style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "14px", animation: "dwIn .3s ease both" }}><label><span style={{ position: "absolute", left: "-9999px" }}>{dcInterp(d?.n)}{" opens"}</span><select onChange={d?.setFrom} style={{ height: "38px", padding: "0 8px", border: "1px solid #D1CFC5", borderRadius: "10px", background: "#FFFFFF", fontFamily: "'JetBrains Mono', monospace", fontSize: "13px" }} value={(dcList(d?.fromOpts).find((o) => o?.sel) || {})?.v ?? ""}>{dcList(d?.fromOpts).map((o, $index) => (<React.Fragment key={$index}><option value={o?.v}>{dcText(o?.v)}</option></React.Fragment>))}</select></label><span style={{ color: "#5E5D59" }}>to</span><label><span style={{ position: "absolute", left: "-9999px" }}>{dcInterp(d?.n)}{" closes"}</span><select onChange={d?.setTo} style={{ height: "38px", padding: "0 8px", border: "1px solid #D1CFC5", borderRadius: "10px", background: "#FFFFFF", fontFamily: "'JetBrains Mono', monospace", fontSize: "13px" }} value={(dcList(d?.toOpts).find((o) => o?.sel) || {})?.v ?? ""}>{dcList(d?.toOpts).map((o, $index) => (<React.Fragment key={$index}><option value={o?.v}>{dcText(o?.v)}</option></React.Fragment>))}</select></label></span></>) : null}{(d?.off) ? (<><span style={{ fontSize: "14px", color: "#5E5D59" }}>Closed. Fin still answers and books call backs.</span></>) : null}</div></React.Fragment>))}<div style={{ marginTop: "6px", padding: "16px", borderRadius: "16px", background: "#1C1B19", color: "#FAF9F5", display: "flex", gap: "12px", alignItems: "flex-start" }}><Logo size="20" variant="mark" tone="dark" /><span style={{ display: "flex", flexDirection: "column", gap: "4px" }}><span style={{ fontSize: "12px", color: "#A8A69D" }}>After hours, callers hear</span><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "16px", lineHeight: "24px" }}>{dcInterp(__dc.afterHours)}</span></span></div></div></>) : null}{(__dc.tAlerts) ? (<><div style={{ display: "flex", flexDirection: "column", gap: "14px" }}><h2 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "24px" }}>Who hears about what</h2><div style={{ border: "1px solid #E8E6DC", borderRadius: "16px", overflow: "hidden" }}><div style={{ display: "grid", gridTemplateColumns: "1.6fr repeat(3, 90px)", gap: "8px", padding: "12px 16px", background: "#FAF9F5", fontSize: "12px", fontWeight: "600", color: "#5E5D59" }}><span>Event</span><span style={{ textAlign: "center" }}>Email</span><span style={{ textAlign: "center" }}>Text</span><span style={{ textAlign: "center" }}>Phone call</span></div>{dcList(__dc.alerts).map((a, $index) => (<React.Fragment key={$index}><div style={{ display: "grid", gridTemplateColumns: "1.6fr repeat(3, 90px)", gap: "8px", alignItems: "center", padding: "12px 16px", borderTop: "1px solid #EFEDE6" }}><span style={{ display: "flex", flexDirection: "column", gap: "2px" }}><span style={{ fontSize: "14px", fontWeight: "500" }}>{dcInterp(a?.n)}</span><span style={{ fontSize: "12px", color: "#5E5D59" }}>{dcInterp(a?.d)}</span></span>{dcList(a?.cells).map((c, $index) => (<React.Fragment key={$index}><span style={{ display: "flex", justifyContent: "center" }}><button type="button" className="ck" role="checkbox" aria-checked={c?.on} aria-label={c?.aria} onClick={c?.flip} style={dcStyle(c?.style)}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" strokeDasharray="30" style={dcStyle(c?.anim)} /></svg></button></span></React.Fragment>))}</div></React.Fragment>))}</div><p style={{ margin: "0", fontSize: "13px", color: "#5E5D59" }}>Escalations always reach someone: at least one channel stays on.</p></div></>) : null}{(__dc.tTeam) ? (<><div style={{ display: "flex", flexDirection: "column", gap: "14px" }}><h2 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "24px" }}>Team</h2>{dcList(__dc.team).map((m, $index) => (<React.Fragment key={$index}><div style={dcStyle(m?.row)}><span style={dcStyle(m?.av)}>{dcInterp(m?.ini)}</span><span style={{ flex: "1", minWidth: "160px", display: "flex", flexDirection: "column", gap: "2px" }}><span style={{ fontSize: "15px", fontWeight: "500" }}>{dcInterp(m?.name)}</span><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "12px", color: "#5E5D59" }}>{dcInterp(m?.email)}</span></span>{(m?.hasNote) ? (<><span style={dcStyle(m?.noteStyle)}>{dcInterp(m?.note)}</span></>) : null}<label><span style={{ position: "absolute", left: "-9999px" }}>{"Role of "}{dcInterp(m?.name)}</span><select disabled={m?.isOwner} onChange={m?.setRole} style={{ height: "38px", padding: "0 10px", border: "1px solid #D1CFC5", borderRadius: "10px", background: "#FFFFFF", fontSize: "13px" }} value={(dcList(m?.roles).find((o) => o?.sel) || {})?.v ?? ""}>{dcList(m?.roles).map((o, $index) => (<React.Fragment key={$index}><option value={o?.v}>{dcText(o?.label)}</option></React.Fragment>))}</select></label></div></React.Fragment>))}<form noValidate onSubmit={__dc.invite} style={{ display: "flex", flexWrap: "wrap", gap: "8px", padding: "14px", borderRadius: "16px", background: "#FAF9F5", border: "1px dashed #D1CFC5" }}><label style={{ flex: "1 1 240px" }}><span style={{ position: "absolute", left: "-9999px" }}>Email to invite</span><input type="email" value={__dc.inv} onChange={__dc.setInv} placeholder="name@deepwork.example" style={dcStyle(__dc.invStyle)} /></label><button type="submit" style={{ minHeight: "42px", padding: "0 16px", border: "0", borderRadius: "12px", background: "#141413", color: "#FAF9F5", fontWeight: "600", cursor: "pointer" }}>Invite as Staff</button>{(__dc.invErr) ? (<><span role="alert" style={{ flex: "1 1 100%", fontSize: "13px", color: "#9E2F1F" }}>Enter an email like name@deepwork.example.</span></>) : null}</form><div style={{ fontSize: "13px", color: "#5E5D59" }}>Staff can see orders, calls and the inbox. Only the owner can change prices, Fin's rules and these settings. Viewers can look but not change anything.</div></div></>) : null}{(__dc.tMail) ? (<><div style={{ display: "flex", flexDirection: "column", gap: "16px" }}><h2 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "24px" }}>Email sending</h2><p style={{ margin: "0", fontSize: "14px", lineHeight: "21px", color: "#5E5D59" }}>Order confirmations, call summaries, call-back reminders, order updates, receipts and team alerts all go out from one Google account, using an app password.</p><div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "14px", padding: "16px", borderRadius: "16px", background: "#FAF9F5", border: "1px solid #EFEDE6" }}><span style={{ width: "44px", height: "44px", flex: "0 0 44px", borderRadius: "14px", background: "#1C1B19", display: "inline-flex", alignItems: "center", justifyContent: "center" }} aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#F1B49C" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6" /></svg></span><span style={{ flex: "1 1 220px", minWidth: "0", display: "flex", flexDirection: "column", gap: "2px" }}><span style={{ fontWeight: "600", fontSize: "15px" }}>{dcInterp(__dc.mailTitle)}</span><span style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "13px", color: __dc.mailInk }}><span style={{ width: "7px", height: "7px", flex: "none", borderRadius: "50%", background: __dc.mailDot }} />{dcInterp(__dc.mailText)}</span></span>{(__dc.mailCan) ? (<><DcLink href="DashEmailSetup.dc.html" style={{ display: "inline-flex", alignItems: "center", minHeight: "44px", padding: "0 16px", borderRadius: "12px", background: "#141413", color: "#FAF9F5", textDecoration: "none", fontWeight: "600", fontSize: "14px" }}>{dcInterp(__dc.mailBtn)}</DcLink></>) : null}</div><div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}><div style={{ flex: "1 1 200px", padding: "14px", borderRadius: "14px", background: "#FAF9F5" }}><div style={{ fontSize: "12px", color: "#5E5D59" }}>Sent today</div><div style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "24px" }}>{dcInterp(__dc.mailSent)}{" "}<span style={{ fontSize: "13px", color: "#5E5D59", fontFamily: "Inter, Arial, sans-serif" }}>of about {dcInterp(__dc.mailLimit)}</span></div></div><div style={{ flex: "1 1 200px", padding: "14px", borderRadius: "14px", background: "#FAF9F5" }}><div style={{ fontSize: "12px", color: "#5E5D59" }}>Delivered</div><div style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "24px" }}>{dcInterp(__dc.mailDelivered)}</div></div><div style={{ flex: "1 1 200px", padding: "14px", borderRadius: "14px", background: "#FAF9F5" }}><div style={{ fontSize: "12px", color: "#5E5D59" }}>Replies go to</div><div style={{ fontSize: "15px", fontWeight: "600", marginTop: "6px", wordBreak: "break-all" }}>{dcInterp(__dc.mailReply)}</div></div></div><DcLink href="DashEmails.dc.html" style={{ alignSelf: "flex-start", fontSize: "14px", fontWeight: "600" }}>See every email sent in the Email log</DcLink></div></>) : null}{(__dc.tPhone) ? (<><div style={{ display: "flex", flexDirection: "column", gap: "16px" }}><h2 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "24px" }}>Phone line</h2><div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}><div style={{ flex: "1 1 220px", padding: "16px", borderRadius: "16px", background: "#FAF9F5" }}><div style={{ fontSize: "12px", color: "#5E5D59" }}>Public number</div><div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "18px", marginTop: "4px" }}>{dcInterp(__dc.publicNo)}</div></div><div style={{ flex: "1 1 220px", padding: "16px", borderRadius: "16px", background: "#FAF9F5" }}><div style={{ fontSize: "12px", color: "#5E5D59" }}>Hand-overs ring</div><div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "18px", marginTop: "4px" }}>{dcInterp(__dc.handNo)}</div></div></div><div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "16px", padding: "18px", borderRadius: "18px", background: "#1C1B19", color: "#FAF9F5" }}><span style={{ position: "relative", width: "56px", height: "56px", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{(__dc.ringing) ? (<><span style={{ position: "absolute", inset: "0", borderRadius: "50%", border: "2px solid #D97757", animation: "dwRipple 1.3s ease-out infinite" }} /><span style={{ position: "absolute", inset: "0", borderRadius: "50%", border: "2px solid #D97757", animation: "dwRipple 1.3s ease-out .65s infinite" }} /></>) : null}<span style={dcStyle(__dc.phoneDot)}>{(__dc.verified) ? (<><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1C1B19" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" strokeDasharray="30" style={{ animation: "dwCheck .5s ease both" }} /></svg></>) : null}{(__dc.notVerified) ? (<><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={dcStyle(__dc.ringIco)}><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" /></svg></>) : null}</span></span><span style={{ flex: "1", minWidth: "200px", display: "flex", flexDirection: "column", gap: "3px" }} aria-live="polite"><span style={{ fontWeight: "600" }}>{dcInterp(__dc.testTitle)}</span><span style={{ fontSize: "13px", color: "#C9C7BE" }}>{dcInterp(__dc.testSub)}</span></span><button type="button" onClick={__dc.test} disabled={__dc.testBusy} style={{ minHeight: "44px", padding: "0 18px", border: "0", borderRadius: "12px", background: "#D97757", color: "#1C1B19", fontWeight: "600", cursor: "pointer" }}>{dcInterp(__dc.testLabel)}</button></div></div></>) : null}</div></section></main>{(__dc.dirty) ? (<><div style={{ position: "sticky", bottom: "20px", zIndex: "20", margin: "-90px 28px 20px", display: "flex", alignItems: "center", gap: "14px", padding: "12px 12px 12px 20px", borderRadius: "18px", background: "#1C1B19", color: "#FAF9F5", boxShadow: "0 20px 50px rgba(20,20,19,.35)", animation: "dwBar .45s cubic-bezier(.2,.8,.2,1) both" }}><span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#D97757" }} /><span style={{ flex: "1", fontSize: "14px" }}>{dcInterp(__dc.dirtyText)}</span><button type="button" onClick={__dc.discard} style={{ minHeight: "42px", padding: "0 14px", borderRadius: "12px", border: "1px solid #5E5D59", background: "transparent", color: "#FAF9F5", cursor: "pointer" }}>Discard</button><button type="button" onClick={__dc.save} style={{ display: "inline-flex", alignItems: "center", gap: "8px", minHeight: "42px", padding: "0 18px", border: "0", borderRadius: "12px", background: "#D97757", color: "#1C1B19", fontWeight: "600", cursor: "pointer" }}>{(__dc.saving) ? (<><span style={{ width: "14px", height: "14px", borderRadius: "50%", border: "2px solid rgba(28,27,25,.3)", borderTopColor: "#1C1B19", animation: "dwSpin .7s linear infinite" }} /></>) : null}{dcInterp(__dc.saveLabel)}</button></div></>) : null}{(__dc.savedNote) ? (<><div role="status" style={{ position: "sticky", bottom: "20px", margin: "-70px 28px 20px", padding: "14px 20px", borderRadius: "16px", background: "#EEF3E8", color: "#3F4B30", fontSize: "14px", fontWeight: "500", animation: "dwBar .45s cubic-bezier(.2,.8,.2,1) both" }}>Saved. Fin uses the new settings from the next call.</div></>) : null}</div></div>
    </>);
  }
}
DashSettings.displayName = "DashSettings";
DashSettings.designTitle = "Dashboard: Settings";
DashSettings.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600&family=JetBrains+Mono:wght@500&display=swap"];
