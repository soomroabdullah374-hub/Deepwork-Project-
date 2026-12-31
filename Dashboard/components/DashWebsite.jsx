'use client';
/* eslint-disable */
// Generated from the DeepWork design file DashWebsite.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcStyle, dcInterp, dcList, dcStyle } from '../lib/dc';
import { api, attachData, toast } from '../lib/client';
import { liveLine } from '../lib/site';
import DashNav from './DashNav';
import DashTop from './DashTop';

export const DESIGN_PROPS = {"$preview":{"width":1440,"height":1680}};

// ---- logic (from the design) ----
const TOGGLES = { live: true, work: true, est: true, banner: false };

/** What the website shows now, from the screen data. */
function pickLive(d) {
  const L = (d && d.LIVE) || {};
  return { hl: L.hl || '', sub: L.sub || '', phone: L.phone || '', tg: Object.assign({}, TOGGLES, L.tg || {}), bannerText: L.bannerText || '' };
}
const copy = (o) => JSON.parse(JSON.stringify(o));

class Component extends DCLogic {
  constructor(p) {
    super(p);
    this.LIVE = pickLive(p.data);
    this.state = Object.assign(copy(this.LIVE), { size: 0, pub: -1, flash: 0, field: '' });
  }
  componentDidMount() {
    attachData(this, 'website');
    this.poll(15000); // visitors on the site, and changes someone else publishes
  }
  componentWillUnmount() { clearInterval(this.pi); if (this.stopData) this.stopData(); }
  componentDidUpdate(prevProps, prevState) {
    const d = this.state.api;
    if (!d || d === prevState.api || !d.LIVE) return;
    const L = pickLive(d);
    if (JSON.stringify(L) === JSON.stringify(this.LIVE)) return;
    // Someone published. Keep this person's unpublished edits; otherwise show what is live now.
    const dirty = this.changes() > 0;
    this.LIVE = L;
    if (!dirty && !(this.state.pub >= 0 && this.state.pub < 100)) this.setState(copy(L));
    else this.forceUpdate();
  }
  data() { return this.state.api || this.props.data || {}; }
  changes(s = this.state) {
    const L = this.LIVE;
    return (s.hl !== L.hl) + (s.sub !== L.sub) + (s.phone !== L.phone) + Object.keys(L.tg).filter((k) => s.tg[k] !== L.tg[k]).length + (s.tg.banner && s.bannerText !== L.bannerText ? 1 : 0);
  }
  formError(b) {
    if (b.hl.length < 5) return 'Write a headline of at least 5 characters.';
    if (b.hl.length > 140) return 'Keep the headline under 140 characters.';
    if (b.sub.length < 5) return 'Write a supporting line of at least 5 characters.';
    if (b.sub.length > 300) return 'Keep the supporting line under 300 characters.';
    if (b.phone.replace(/\D/g, '').length < 6 || b.phone.length > 30) return 'Enter the phone number people should call, like +92 21 0000 0000.';
    if (b.tg.banner && !b.bannerText) return 'Write the notice, or switch the notice bar off.';
    if (b.bannerText.length > 200) return 'Keep the notice under 200 characters.';
    return '';
  }
  async publishNow(n) {
    const st = this.state;
    const body = { hl: st.hl.trim(), sub: st.sub.trim(), phone: st.phone.trim(), tg: Object.assign({}, st.tg), bannerText: (st.bannerText || '').trim() };
    const err = this.formError(body);
    if (err) { toast(this, err, true); return; }
    this.setState({ pub: 0 });
    clearInterval(this.pi);
    this.pi = setInterval(() => { if (this.state.pub < 90) this.setState({ pub: this.state.pub + 10 }); }, 90);
    try {
      await api('PUT', '/website', body);
      clearInterval(this.pi);
      this.LIVE = copy(body);
      await this.reload();
      this.setState(Object.assign(copy(body), { pub: 100 }));
    } catch (e) {
      clearInterval(this.pi);
      this.setState({ pub: -1 });
      toast(this, e.message || 'Could not publish. Try again.', true);
    }
  }
  renderVals() {
    const s = this.state; const L = this.LIVE; const d = this.data();
    const changes = this.changes();
    const publishing = s.pub >= 0 && s.pub < 100;
    const mobile = s.size === 1;
    const flash = (f) => s.field === f ? ';animation:' + (s.flash % 2 ? 'dwFlash' : 'dwFlashB') + ' 1s ease both' : '';
    const edit = (f, v) => this.setState({ [f]: v, field: f, flash: s.flash + 1 });
    const F = (d.nav && d.nav.fin) || {};
    const line = liveLine(F.live || 0, !F.paused && F.line !== false);
    const why = F.paused ? 'Hidden while Fin is paused' : F.line === false ? 'Hidden until Fin can take calls' : '';
    const TG = [['live', 'Live caller count', 'The green line above the headline' + (why ? '. ' + why : '')], ['banner', 'Notice bar', 'A strip at the very top, for holidays or closures'], ['work', 'Recent work', 'Scrolling project cards'], ['est', 'Price estimator', 'The thirty-second price tool']];
    const sec = (on) => 'overflow:hidden;opacity:' + (on ? 1 : 0) + ';max-height:' + (on ? 160 : 0) + 'px';
    const V = d.visitors || { now: 0, today: 0, bars: [], pages: [] };
    const bars = Array.from({ length: 30 }, (_, i) => Number((V.bars || [])[i]) || 0);
    const top = Math.max(1, ...bars);
    return {
      host: d.host || 'deepwork.example.com',
      liveNow: String(V.now || 0),
      todayText: (V.now === 1 ? 'person' : 'people') + ' · ' + (V.today || 0) + ' today',
      visBars: bars.map((v, i) => 'flex:1;border-radius:2px 2px 0 0;transform-origin:bottom;transition:height .6s cubic-bezier(.2,.8,.2,1);animation:wsBar .6s cubic-bezier(.2,.8,.2,1) ' + (i * 20) + 'ms both;height:' + (v ? Math.max(8, v / top * 100) : 4).toFixed(0) + '%;background:' + (i === 29 ? '#5A6B44' : '#C9D6BA')),
      pages: (V.pages || []).map(([n, v, c, dp], i) => ({ n, v: String(v), c: String(c), d: dp + '%', bar: 'display:block;height:100%;border-radius:4px;transform-origin:left;animation:dwGrowX .8s cubic-bezier(.2,.8,.2,1) ' + (i * 60) + 'ms both;width:' + dp + '%;background:' + (dp >= 75 ? '#788C5D' : dp >= 55 ? '#C99A2E' : '#D97757') })),
      hasDiff: s.hl !== L.hl || s.sub !== L.sub || s.phone !== L.phone,
      diffs: [['Headline', L.hl, s.hl], ['Supporting line', L.sub, s.sub], ['Phone number', L.phone, s.phone]].filter(([, a, b]) => a !== b).map(([k, was, now]) => ({ k, was, now: now || '(empty)' })),
      gTitle: (s.hl.length > 58 ? s.hl.slice(0, 57) + '…' : s.hl) + ' | DeepWork',
      gDesc: s.sub.length > 155 ? s.sub.slice(0, 154) + '…' : s.sub,
      gNoteText: s.hl.length > 58 ? 'Google will cut the headline short. Try under 58 characters.' : 'Fits on Google without being cut.',
      gNote: 'font-size:12px;font-weight:600;color:' + (s.hl.length > 58 ? '#9E2F1F' : '#3F4B30'),
      hl: s.hl, sub: s.sub, phone: s.phone, bannerText: s.bannerText, banner: s.tg.banner, liveCount: s.tg.live && !!line, liveLine: line || '',
      setHl: (e) => edit('hl', e.target.value), setSub: (e) => edit('sub', e.target.value), setPhone: (e) => edit('phone', e.target.value), setBanner: (e) => edit('bannerText', e.target.value),
      hlCount: s.hl.length + ' / 70', hlCountStyle: 'font-weight:400;font-variant-numeric:tabular-nums;color:' + (s.hl.length > 70 ? '#9E2F1F' : '#5E5D59'),
      toggles: TG.map(([k, n, dsc]) => { const on = !!s.tg[k]; return { n, d: dsc, on: String(on), flip: () => this.setState({ tg: Object.assign({}, s.tg, { [k]: !on }), field: k, flash: s.flash + 1 }),
        track: 'position:relative;width:52px;height:30px;flex:0 0 52px;border:0;border-radius:999px;cursor:pointer;padding:0;background:' + (on ? '#B5532F' : '#D1CFC5'),
        knob: 'position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:#FFFFFF;box-shadow:0 1px 3px rgba(0,0,0,.2);transform:translateX(' + (on ? 22 : 0) + 'px)' }; }),
      sizes: [['Desktop', 0], ['Phone', 1]].map(([n, i]) => ({ n, on: String(s.size === i), pick: () => this.setState({ size: i }),
        style: 'min-height:34px;padding:0 14px;border:0;border-radius:9px;cursor:pointer;font-size:13px;font-weight:500;' + (s.size === i ? 'background:#FFFFFF;color:#141413;box-shadow:0 1px 4px rgba(20,20,19,.1)' : 'background:transparent;color:#5E5D59') })),
      frame: 'border-radius:18px;overflow:hidden;border:1px solid #D9D6CA;background:#FFFFFF;box-shadow:0 24px 50px rgba(20,20,19,.12);transition:max-width .5s cubic-bezier(.2,.8,.2,1);margin:0 auto;width:100%;max-width:' + (mobile ? 340 : 760) + 'px',
      heroWrap: 'display:flex;flex-wrap:wrap;gap:16px;padding:22px 18px;align-items:center',
      hlShown: s.hl || 'Your headline', hlStyle: 'font-family:\'Source Serif 4\',Georgia,serif;font-weight:500;letter-spacing:-0.03em;border-radius:6px;font-size:' + (mobile ? 24 : 30) + 'px;line-height:1.08' + flash('hl'),
      subShown: s.sub, subStyle: 'font-size:12px;line-height:18px;color:#5E5D59;border-radius:6px' + flash('sub'),
      phoneShown: s.phone, phoneNote: s.phone.trim() === d.sample ? 'A sample, so the site leaves it out. Type a real number to show one.' : 'Shown in the footer and on the Contact page.',
      callCard: 'flex:1 1 180px;max-width:240px;display:flex;flex-direction:column;gap:8px;padding:12px;border-radius:14px;background:#1C1B19',
      wave: Array.from({ length: 20 }, (_, i) => 'flex:1;height:100%;border-radius:2px;transform-origin:center;background:#D97757;animation:dwWave ' + (0.5 + ((i * 37) % 50) / 100) + 's ease-in-out ' + (((i * 17) % 60) / 100) + 's infinite'),
      workSec: sec(s.tg.work), estSec: sec(s.tg.est),
      noChanges: changes === 0 || publishing,
      pubLabel: publishing ? 'Publishing ' + s.pub + '%' : changes ? 'Publish ' + changes + (changes === 1 ? ' change' : ' changes') : 'Up to date',
      pubStyle: 'min-height:44px;padding:0 18px;border:0;border-radius:12px;font-weight:600;cursor:pointer;transition:background-color .3s;' + (changes && !publishing ? 'background:#B5532F;color:#FFFFFF' : 'background:#E8E6DC;color:#5E5D59;cursor:default') + (publishing ? ';background:linear-gradient(90deg,#B5532F ' + s.pub + '%,#E8B49F ' + s.pub + '%);color:#FFFFFF' : ''),
      publish: () => { if (!changes || publishing) return; this.publishNow(changes); },
      stateText: publishing ? 'Publishing' : changes ? changes + ' unpublished' : 'Live and up to date',
      stateChip: 'display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 12px;border-radius:999px;font-size:13px;font-weight:500;' + (changes ? 'background:#FBF3DF;color:#7A5C0E' : 'background:#EEF3E8;color:#3F4B30'),
      stateDot: 'width:7px;height:7px;border-radius:50%;background:' + (changes ? '#D9A63A' : '#5A6B44;animation:dwPulseG 1.6s ease-out infinite'),
      history: (d.hist || []).map(([t, w], i) => ({ t, w, row: 'display:flex;gap:12px;align-items:center;padding:10px 0;border-top:1px solid #EFEDE6;' + (i === 0 && s.pub === 100 ? 'animation:dwUp .4s ease both' : '') }))
    };
  }
}

const CSS = "body{margin:0;background:#F6F4EE}\n.dw a{color:#B5532F}.dw a:hover{color:#9A4426}\n.dw button,.dw input,.dw textarea{font:inherit}\n.dw :focus-visible{outline:3px solid #B5532F;outline-offset:2px;border-radius:6px}\n.dw input:focus,.dw textarea:focus{outline:none;border-color:#141413!important;box-shadow:0 0 0 4px rgba(217,119,87,.22)}\n@keyframes wsPulse{0%,100%{opacity:1}50%{opacity:.3}}\n@keyframes wsBar{from{transform:scaleY(0)}to{transform:scaleY(1)}}\n@keyframes dwGrowX{from{transform:scaleX(0)}to{transform:scaleX(1)}}\n@keyframes dwUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}\n@keyframes dwFlash{0%{background:rgba(217,119,87,.35)}100%{background:transparent}}\n@keyframes dwFlashB{0%{background:rgba(217,119,87,.35)}100%{background:transparent}}\n@keyframes dwDrop{from{opacity:0;transform:translateY(-100%)}to{opacity:1;transform:none}}\n@keyframes dwWave{0%,100%{transform:scaleY(.2)}50%{transform:scaleY(1)}}\n@keyframes dwArc{from{stroke-dasharray:0 238.76}to{stroke-dasharray:191.01 238.76}}\n@keyframes dwPulseG{0%{box-shadow:0 0 0 0 rgba(90,107,68,.5)}100%{box-shadow:0 0 0 8px rgba(90,107,68,0)}}\n@keyframes dwPop{0%{transform:scale(.6);opacity:0}60%{transform:scale(1.1);opacity:1}100%{transform:scale(1)}}\n.dw main>section,.dw main>div>section{animation:dwUp .55s cubic-bezier(.2,.8,.2,1) both}\n.dw .sw{transition:background-color .25s}.dw .sw span{transition:transform .25s cubic-bezier(.2,.8,.2,1)}\n.dw .pv{transition:opacity .35s,max-height .45s cubic-bezier(.2,.8,.2,1)}\n@media (prefers-reduced-motion: reduce){.dw *{animation:none!important;transition:none!important}}";

export default class DashWebsite extends Component {
  render() {
    const __dc = this.renderVals() || {};
    return (<>
      <DcStyle css={CSS} />
      <div className="dw" style={{ display: "flex", flexWrap: "wrap", alignItems: "stretch", background: "#F6F4EE", color: "#141413", fontFamily: "Inter, Arial, sans-serif", minHeight: "100vh" }}><div style={{ flex: "0 0 240px", background: "#1C1B19" }}><DashNav active="website" /></div><div style={{ flex: "999 1 560px", minWidth: "0" }}><DashTop crumb="Website" /><main style={{ padding: "28px", maxWidth: "1240px", display: "flex", flexDirection: "column", gap: "18px" }}><section style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "12px" }}><div style={{ marginRight: "auto" }}><h1 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "34px", lineHeight: "40px" }}>Website content</h1><p style={{ margin: "4px 0 0", fontSize: "14px", color: "#5E5D59" }}>Edit the public website. The preview updates as you type; nothing changes on the site until you publish.</p></div><span style={dcStyle(__dc.stateChip)}><span style={dcStyle(__dc.stateDot)} />{dcInterp(__dc.stateText)}</span><button type="button" onClick={__dc.publish} disabled={__dc.noChanges} style={dcStyle(__dc.pubStyle)}>{dcInterp(__dc.pubLabel)}</button></section><section aria-label="Visitors" style={{ display: "grid", gridTemplateColumns: "1.1fr 2fr", gap: "18px" }}><div style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "22px", padding: "18px 20px", display: "flex", flexDirection: "column", gap: "8px" }}><span style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", fontWeight: "600", color: "#5E5D59" }}><span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#788C5D", animation: "wsPulse 1.6s ease-in-out infinite" }} aria-hidden="true" />On the site now</span><span style={{ display: "flex", alignItems: "baseline", gap: "10px" }}><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "44px", lineHeight: "44px", fontVariantNumeric: "tabular-nums" }}>{dcInterp(__dc.liveNow)}</span><span style={{ fontSize: "13px", color: "#6F6E68" }}>{dcInterp(__dc.todayText)}</span></span><span aria-hidden="true" style={{ display: "flex", alignItems: "flex-end", gap: "3px", height: "46px" }}>{dcList(__dc.visBars).map((vb, $index) => (<React.Fragment key={$index}><span style={dcStyle(vb)} /></React.Fragment>))}</span><span style={{ fontSize: "12px", color: "#6F6E68" }}>Visitors a minute, last 30 minutes</span></div><div style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "22px", padding: "16px 8px 8px", display: "flex", flexDirection: "column" }}><div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 70px 70px 150px", gap: "12px", padding: "0 12px 8px", fontSize: "11px", fontWeight: "700", color: "#8B897F", borderBottom: "1px solid #F0EEE7" }}><span>Page</span><span style={{ textAlign: "right" }}>Visits</span><span style={{ textAlign: "right" }}>Calls</span><span>How far people scroll</span></div>{dcList(__dc.pages).map((pg, $index) => (<React.Fragment key={$index}><div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 70px 70px 150px", gap: "12px", alignItems: "center", padding: "9px 12px", borderRadius: "10px", fontSize: "13px" }}><span style={{ fontWeight: "500" }}>{dcInterp(pg?.n)}</span><span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{dcInterp(pg?.v)}</span><span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: "#8A3E22", fontWeight: "600" }}>{dcInterp(pg?.c)}</span><span style={{ display: "flex", alignItems: "center", gap: "8px" }}><span style={{ flex: "1", height: "8px", borderRadius: "4px", background: "#F4F2EC", overflow: "hidden" }}><span style={dcStyle(pg?.bar)} /></span><span style={{ width: "32px", fontSize: "11px", color: "#6F6E68", textAlign: "right" }}>{dcInterp(pg?.d)}</span></span></div></React.Fragment>))}</div></section><div style={{ display: "flex", flexWrap: "wrap", gap: "18px", alignItems: "flex-start" }}><section style={{ flex: "1 1 400px", display: "flex", flexDirection: "column", gap: "14px" }}><div style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "22px", padding: "22px", display: "flex", flexDirection: "column", gap: "16px" }}><h2 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "22px" }}>Home page hero</h2><label style={{ display: "flex", flexDirection: "column", gap: "6px" }}><span style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", fontWeight: "600" }}><span>Headline</span><span style={dcStyle(__dc.hlCountStyle)}>{dcInterp(__dc.hlCount)}</span></span><textarea rows="2" onChange={__dc.setHl} style={{ width: "100%", boxSizing: "border-box", padding: "12px", border: "1.5px solid #D1CFC5", borderRadius: "12px", background: "#FAF9F5", fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "18px", lineHeight: "25px", resize: "vertical" }} value={__dc.hl} /></label><label style={{ display: "flex", flexDirection: "column", gap: "6px" }}><span style={{ fontSize: "13px", fontWeight: "600" }}>Supporting line</span><textarea rows="3" onChange={__dc.setSub} style={{ width: "100%", boxSizing: "border-box", padding: "12px", border: "1.5px solid #D1CFC5", borderRadius: "12px", background: "#FAF9F5", fontSize: "14px", lineHeight: "21px", resize: "vertical" }} value={__dc.sub} /></label><label style={{ display: "flex", flexDirection: "column", gap: "6px" }}><span style={{ fontSize: "13px", fontWeight: "600" }}>Phone number on the site</span><input type="tel" value={__dc.phone} onChange={__dc.setPhone} style={{ height: "44px", padding: "0 12px", border: "1.5px solid #D1CFC5", borderRadius: "12px", background: "#FAF9F5", fontFamily: "'JetBrains Mono', monospace", fontSize: "14px" }} /><span style={{ fontSize: "12px", lineHeight: "17px", color: "#5E5D59" }}>{dcInterp(__dc.phoneNote)}</span></label></div>{(__dc.hasDiff) ? (<><div style={{ background: "#FFFFFF", border: "1px solid #EBD3C7", borderRadius: "22px", padding: "18px 22px", display: "flex", flexDirection: "column", gap: "10px", animation: "dwUp .35s ease both" }}><h2 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "20px" }}>What will change</h2>{dcList(__dc.diffs).map((df, $index) => (<React.Fragment key={$index}><div style={{ display: "flex", flexDirection: "column", gap: "4px", padding: "10px 12px", borderRadius: "12px", background: "#FAF9F5" }}><span style={{ fontSize: "11px", fontWeight: "700", color: "#8B897F" }}>{dcInterp(df?.k)}</span><span style={{ fontSize: "13px", lineHeight: "19px", color: "#9E2F1F", textDecoration: "line-through", background: "#FBEDE9", borderRadius: "4px", padding: "0 4px", alignSelf: "flex-start" }}>{dcInterp(df?.was)}</span><span style={{ fontSize: "13px", lineHeight: "19px", color: "#3F4B30", background: "#EEF3E8", borderRadius: "4px", padding: "0 4px", alignSelf: "flex-start" }}>{dcInterp(df?.now)}</span></div></React.Fragment>))}</div></>) : null}<div style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "22px", padding: "18px 22px", display: "flex", flexDirection: "column", gap: "8px" }}><h2 style={{ margin: "0 0 4px", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "20px" }}>How it looks on Google</h2><div style={{ display: "flex", flexDirection: "column", gap: "3px", padding: "14px", borderRadius: "14px", border: "1px solid #EFEDE6", fontFamily: "Arial, sans-serif" }}><span style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: "#3D3D3A" }}><span style={{ width: "22px", height: "22px", borderRadius: "50%", background: "#1C1B19", color: "#F1B49C", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "10px", fontWeight: "700" }}>D</span>deepwork.studio</span><span style={{ fontSize: "18px", lineHeight: "24px", color: "#1A0DAB" }}>{dcInterp(__dc.gTitle)}</span><span style={{ fontSize: "13px", lineHeight: "20px", color: "#4D5156" }}>{dcInterp(__dc.gDesc)}</span></div><span style={dcStyle(__dc.gNote)}>{dcInterp(__dc.gNoteText)}</span></div><div style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "22px", padding: "22px", display: "flex", flexDirection: "column", gap: "12px" }}><h2 style={{ margin: "0 0 4px", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "22px" }}>Show on the home page</h2>{dcList(__dc.toggles).map((t, $index) => (<React.Fragment key={$index}><div style={{ display: "flex", alignItems: "center", gap: "14px", minHeight: "48px" }}><span style={{ flex: "1", display: "flex", flexDirection: "column", gap: "2px" }}><span style={{ fontSize: "15px", fontWeight: "500" }}>{dcInterp(t?.n)}</span><span style={{ fontSize: "13px", color: "#5E5D59" }}>{dcInterp(t?.d)}</span></span><button type="button" role="switch" className="sw" aria-checked={t?.on} aria-label={t?.n} onClick={t?.flip} style={dcStyle(t?.track)}><span style={dcStyle(t?.knob)} /></button></div></React.Fragment>))}{(__dc.banner) ? (<><label style={{ display: "flex", flexDirection: "column", gap: "6px", animation: "dwUp .3s ease both" }}><span style={{ fontSize: "13px", fontWeight: "600" }}>Notice text</span><input type="text" value={__dc.bannerText} onChange={__dc.setBanner} style={{ height: "44px", padding: "0 12px", border: "1.5px solid #D1CFC5", borderRadius: "12px", background: "#FAF9F5", fontSize: "14px" }} /></label></>) : null}</div><div style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "22px", padding: "18px 22px", display: "flex", flexDirection: "column", gap: "4px" }}><h2 style={{ margin: "0 0 6px", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "22px" }}>Publish history</h2>{dcList(__dc.history).map((h, $index) => (<React.Fragment key={$index}><div style={dcStyle(h?.row)}><span style={{ fontSize: "14px", flex: "1" }}>{dcInterp(h?.t)}</span><span style={{ fontSize: "12px", color: "#5E5D59" }}>{dcInterp(h?.w)}</span></div></React.Fragment>))}</div></section><section style={{ flex: "1.3 1 520px", position: "sticky", top: "20px", display: "flex", flexDirection: "column", gap: "10px" }}><div style={{ display: "flex", alignItems: "center", gap: "10px" }}><div role="group" aria-label="Preview size" style={{ display: "inline-flex", padding: "4px", borderRadius: "12px", background: "#EFEDE6" }}>{dcList(__dc.sizes).map((z, $index) => (<React.Fragment key={$index}><button type="button" aria-pressed={z?.on} onClick={z?.pick} style={dcStyle(z?.style)}>{dcInterp(z?.n)}</button></React.Fragment>))}</div><span style={{ fontSize: "13px", color: "#5E5D59", marginLeft: "auto" }}>Preview, not live</span></div><div style={dcStyle(__dc.frame)}><div style={{ display: "flex", alignItems: "center", gap: "6px", padding: "10px 12px", background: "#E8E6DC" }}><span style={{ width: "9px", height: "9px", borderRadius: "50%", background: "#D1CFC5" }} /><span style={{ width: "9px", height: "9px", borderRadius: "50%", background: "#D1CFC5" }} /><span style={{ width: "9px", height: "9px", borderRadius: "50%", background: "#D1CFC5" }} /><span style={{ flex: "1", marginLeft: "8px", height: "22px", borderRadius: "6px", background: "#F3F1EA", fontSize: "11px", color: "#5E5D59", display: "flex", alignItems: "center", padding: "0 10px" }}>{__dc.host}</span></div><div style={{ background: "#FAF9F5", overflow: "hidden" }}>{(__dc.banner) ? (<><div style={{ background: "#1C1B19", color: "#FAF9F5", fontSize: "12px", textAlign: "center", padding: "8px 12px", animation: "dwDrop .4s cubic-bezier(.2,.8,.2,1) both" }}>{dcInterp(__dc.bannerText)}</div></>) : null}<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", padding: "12px 18px", borderBottom: "1px solid #E8E6DC" }}><span style={{ display: "inline-flex", alignItems: "baseline", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "600", fontSize: "17px", letterSpacing: "-0.02em" }}>DeepW<span style={{ display: "inline-block", width: "9.5px", height: "9.5px", margin: "0 .5px" }}><svg width="100%" height="100%" viewBox="0 0 100 100" aria-hidden="true" style={{ display: "block", overflow: "visible" }}><circle cx="50" cy="50" r="36" fill="none" stroke="#C96442" strokeWidth="18" strokeLinecap="round" strokeDasharray="180.96 226.19" transform="rotate(-90 50 50)" style={{ animation: "dwArc .9s cubic-bezier(.2,.8,.2,1) both" }} /><circle cx="28.8" cy="20.9" r="9" fill="#C96442" /></svg></span>rk</span><span style={{ display: "flex", gap: "6px" }}><span style={{ height: "8px", width: "34px", borderRadius: "4px", background: "#E8E6DC" }} /><span style={{ height: "8px", width: "34px", borderRadius: "4px", background: "#E8E6DC" }} /><span style={{ height: "22px", width: "64px", borderRadius: "7px", background: "#141413" }} /></span></div><div style={dcStyle(__dc.heroWrap)}><div style={{ flex: "1 1 220px", display: "flex", flexDirection: "column", gap: "10px", minWidth: "0" }}>{(__dc.liveCount) ? (<><span style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: "6px", height: "22px", padding: "0 9px", borderRadius: "999px", background: "#EEF3E8", color: "#3F4B30", fontSize: "10px", fontWeight: "500", animation: "dwPop .35s ease both" }}><span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "#5A6B44", animation: "dwPulseG 1.6s ease-out infinite" }} />{dcInterp(__dc.liveLine)}</span></>) : null}<div style={dcStyle(__dc.hlStyle)}>{dcInterp(__dc.hlShown)}</div><div style={dcStyle(__dc.subStyle)}>{dcInterp(__dc.subShown)}</div><div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}><span style={{ display: "inline-flex", alignItems: "center", height: "30px", padding: "0 12px", borderRadius: "9px", background: "#B5532F", color: "#FFFFFF", fontSize: "11px", fontWeight: "600" }}>{"Call\u00a0"}{dcInterp(__dc.phoneShown)}</span><span style={{ display: "inline-flex", alignItems: "center", height: "30px", padding: "0 12px", borderRadius: "9px", border: "1px solid #D1CFC5", background: "#FFFFFF", fontSize: "11px" }}>Write a brief instead</span></div></div><div style={dcStyle(__dc.callCard)}><div style={{ display: "flex", alignItems: "center", gap: "2px", height: "30px" }}>{dcList(__dc.wave).map((b, $index) => (<React.Fragment key={$index}><span style={dcStyle(b)} /></React.Fragment>))}</div><span style={{ height: "6px", width: "80%", borderRadius: "3px", background: "#3A3934" }} /><span style={{ height: "6px", width: "60%", borderRadius: "3px", background: "#3A3934" }} /><span style={{ height: "40px", borderRadius: "8px", background: "#FAF9F5" }} /></div></div><div className="pv" style={dcStyle(__dc.workSec)}><div style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "16px", padding: "0 18px 8px" }}>Recent work</div><div style={{ display: "flex", gap: "8px", padding: "0 18px 16px" }}><span style={{ flex: "1", height: "70px", borderRadius: "10px", background: "#D97757" }} /><span style={{ flex: "1", height: "70px", borderRadius: "10px", background: "#6A9BCC" }} /><span style={{ flex: "1", height: "70px", borderRadius: "10px", background: "#1C1B19" }} /></div></div><div className="pv" style={dcStyle(__dc.estSec)}><div style={{ margin: "0 18px 16px", padding: "14px", borderRadius: "12px", background: "#FFFFFF", border: "1px solid #E8E6DC", display: "flex", justifyContent: "space-between", alignItems: "center" }}><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "15px" }}>Price it in thirty seconds</span><span style={{ height: "24px", width: "70px", borderRadius: "7px", background: "#1C1B19" }} /></div></div><div style={{ height: "40px", background: "#1C1B19" }} /></div></div></section></div></main></div></div>
    </>);
  }
}
DashWebsite.displayName = "DashWebsite";
DashWebsite.designTitle = "Dashboard: Website content";
DashWebsite.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600&family=JetBrains+Mono:wght@500&display=swap"];
