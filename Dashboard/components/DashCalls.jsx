'use client';
/* eslint-disable */
// Generated from the DeepWork design file DashCalls.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcLink, DcStyle, dcDir, dcInterp, dcList, dcStyle } from '../lib/dc';
import { callInApp } from '../lib/calls';
import { api, attachData, toast } from '../lib/client';
import DashNav from './DashNav';
import DashTop from './DashTop';

export const DESIGN_PROPS = {"$preview":{"width":1440,"height":1560}};

// ---- logic (from the design) ----
const OUT_INK = {
  'Question answered': ['#6A9BCC', '#E4EEF7', '#38668F'], 'Order taken': ['#5A6B44', '#EEF3E8', '#3F4B30'],
  'Hung up early': ['#B9B7AE', '#EFEDE6', '#5E5D59'], 'Call back booked': ['#D9A63A', '#FBF3DF', '#7A5C0E'],
  'Handed to a person': ['#C2412D', '#FBEDE6', '#9E2F1F']
};
const OUT_NAMES = Object.keys(OUT_INK);
function csvCell(v) {
  let t = String(v == null ? '' : v);
  // a cell that starts like a formula is read as text by spreadsheet apps
  if (/^[=+\-@\t\r]/.test(t) && !/^\+?[\d\s()-]+$/.test(t)) t = "'" + t;
  return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
}
function downloadCalls(list, filename) {
  const head = ['Time', 'Day', 'Caller', 'Length (s)', 'Ended with', 'Order', 'Escalation', 'Topic', 'Tags', 'Summary'];
  const body = list.map((c) => [c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], (c[9] || []).join('; '), c[10]]);
  const text = [head].concat(body).map((r) => r.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { range: 2, f: 'All', fh: null, smart: {}, q: '', hm: null, play: -1, pos: 0, open: 0, gen: 0 }; }
  componentDidMount() { attachData(this, 'calls'); this.poll(30000); }
  componentWillUnmount() {
    clearInterval(this.pt);
    if (this.audio) { this.audio.pause(); this.audio = null; }
    if (this.stopData) this.stopData();
  }
  async callBack(c) {
    if (c[18]) { await callInApp(c[2], () => api('POST', '/calls/' + encodeURIComponent(c[11]) + '/call-back')); return; }
    if (!c[14]) { toast(this, 'This caller hid their number, so there is no number to call.', true); return; }
    try {
      const r = await api('POST', '/calls/' + encodeURIComponent(c[11]) + '/call-back');
      if (r.ringing) toast(this, 'Your phone will ring now. Pick up and it connects you to ' + c[2] + '.');
      else { window.location.href = 'tel:' + r.phone.replace(/[^\d+]/g, ''); toast(this, 'Calling ' + r.phone + ' from this device.'); }
    } catch (e) { toast(this, e.message, true); }
  }
  renderVals() {
    const s = this.state;
    const pad = (v) => String(v).padStart(2, '0'); const mmss = (v) => Math.floor(v / 60) + ':' + pad(v % 60);
    const D = s.api || this.props.data || {};
    const SPAN = [1, 7, 14][s.range];
    const R = (D.ranges || [])[s.range] || {};
    const C = (D.C || []).filter((c) => c[12] < SPAN);
    const OUT = (R.OUT || OUT_NAMES.map((l) => [l, 0])).map(([l, v]) => [l, v].concat(OUT_INK[l] || OUT_INK['Hung up early']));
    const TOT = R.TOT || 0;
    const per = (v) => TOT ? v / TOT : 0;

    // ranges
    const RL = ['Today', '7 days', '14 days'];
    const ranges = RL.map((l, i) => ({ label: l, sel: String(s.range === i), pick: () => this.setState({ range: i }), style: 'position:relative;z-index:1;width:76px;height:34px;border:0;background:none;cursor:pointer;font-size:13px;font-weight:600;color:' + (s.range === i ? '#141413' : '#6F6E68') }));

    // stats
    const ST = R.ST || [];
    const stats = ST.map(([label, v, d, tone, frac, sub], i) => ({ label, v, d, sub,
      dStyle: 'font-size:12px;font-weight:600;color:' + (tone === 'g' ? '#5A6B44' : '#6F6E68'),
      track: 'display:block;height:4px;border-radius:2px;background:#F0EEE7;overflow:hidden',
      fill: 'display:block;height:100%;border-radius:2px;transform-origin:left;animation:clCell .9s cubic-bezier(.2,.8,.2,1) ' + (0.2 + i * 0.08) + 's both;width:' + (frac * 100) + '%;background:' + ['#38668F', '#5A6B44', '#C99A2E', '#B5532F', '#5E4A7A'][i] }));

    // heatmap 7 x 17 (08..24)
    const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const RAMP = ['#F4F2EC', '#FBE3D8', '#F1B49C', '#E08A68', '#B5532F', '#8A3E22'];
    const grid = DAYS.map((_, d) => Array.from({ length: 17 }, (__, h) => +(((R.grid || [])[d] || [])[h] || 0)));
    const mxv = Math.max(...grid.flat());
    const rowTot = grid.map((r) => r.reduce((a, b) => a + b, 0));
    const rowMax = Math.max(1, ...rowTot);
    const colTot = Array.from({ length: 17 }, (_, h) => grid.reduce((a, r) => a + r[h], 0));
    const PART = (h) => { const hr = 8 + h; return hr < 12 ? 'the morning' : hr < 14 ? 'lunchtime' : hr < 17 ? 'the afternoon' : hr < 20 ? 'early evening' : 'late evening'; };
    const top = colTot.map((v, h) => [v, h]).filter(([v]) => v > 0).sort((a, b) => b[0] - a[0]);
    const parts = [];
    top.forEach(([v, h]) => { const pt = PART(h); if (!parts.includes(pt) && (!parts.length || (parts.length < 2 && v >= top[0][0] * 0.6))) parts.push(pt); });
    const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
    const busyNote = !parts.length ? 'No calls between 08:00 and midnight in this range.' : parts.length === 1 ? cap(parts[0]) + ' is busiest.' : cap(parts[0]) + ' and ' + parts[1] + ' are busiest.';
    const PER = [' today', ' in the last 7 days', ' a week on average'][s.range];
    const hot = s.hm;
    const hmRows = DAYS.map((lab, d) => { const tot = rowTot[d];
      return { lab, total: String(Math.round(tot * 10) / 10), labStyle: 'font-size:12px;font-weight:600;color:' + (hot && hot[0] === d ? '#141413' : '#8B897F'),
        bar: 'display:block;height:6px;border-radius:3px;background:#E08A68;width:' + (tot / rowMax * 40).toFixed(0) + 'px',
        cells: grid[d].map((v, h) => { const lvl = v === 0 ? 0 : Math.min(5, Math.ceil(v / mxv * 5)); const on = hot && hot[0] === d && hot[1] === h; const lineup = hot && (hot[0] === d || hot[1] === h);
          return { hover: () => this.setState({ hm: [d, h] }),
            style: 'position:relative;display:block;aspect-ratio:1;border-radius:5px;cursor:default;animation:clCell .4s cubic-bezier(.2,.8,.2,1) ' + ((d + h) * 18) + 'ms both;background:' + RAMP[lvl] + ';opacity:' + (hot && !lineup ? 0.45 : 1) + ';outline:' + (on ? '2px solid #141413' : 'none') + ';outline-offset:1px' }; }) }; });
    const hmHours = Array.from({ length: 17 }, (_, h) => ({ t: (h % 2 === 0) ? pad((8 + h) % 24) : '', style: "font-size:10px;text-align:center;font-family:'JetBrains Mono',monospace;color:" + (hot && hot[1] === h ? '#141413' : '#8B897F') }));
    const hmNote = hot ? DAYS[hot[0]] + ' ' + pad(8 + hot[1]) + ':00 to ' + pad((9 + hot[1]) % 24) + ':00 · ' + grid[hot[0]][hot[1]] + (grid[hot[0]][hot[1]] === 1 ? ' call' : ' calls') + PER : busyNote;

    // donut
    const hv = s.fh;
    let acc = 0;
    const arcs = OUT.map(([l, v, c], i) => { const len = per(v) * 100; const off = -acc; acc += len; const on = s.f === l || hv === l; const dim = (s.f !== 'All' || hv) && !on;
      return { c, w: on ? '20' : '14', dash: Math.max(0, len - 1.2).toFixed(2) + ' ' + (100 - Math.max(0, len - 1.2)).toFixed(2), off: off.toFixed(2),
        style: 'transition:stroke-width .25s,opacity .25s;opacity:' + (dim ? 0.3 : 1) + ';animation:clArc 1s cubic-bezier(.2,.8,.2,1) ' + (i * 0.1) + 's both' }; });
    const focus = OUT.find((o) => o[0] === (hv || (s.f !== 'All' ? s.f : null)));
    const outs = OUT.map(([l, v, c, bg, fg]) => { const on = s.f === l;
      return { l, v: String(v), pct: Math.round(per(v) * 100) + '%', on: String(on), pick: () => this.setState({ f: on ? 'All' : l, gen: s.gen + 1, open: -1 }), hover: () => this.setState({ fh: l }),
        style: 'display:flex;align-items:center;gap:10px;height:36px;padding:0 10px;border:0;border-radius:10px;cursor:pointer;font-size:13px;color:#141413;transition:background-color .15s;background:' + (on ? bg : 'transparent'),
        sw: 'width:10px;height:10px;border-radius:3px;background:' + c }; });

    // smart filters
    const SM = [['Linked to an order', (c) => !!c[5]], ['Escalated', (c) => !!c[6]], ['Over 3 minutes', (c) => c[3] > 180], ['After hours', (c) => !!c[17]]];
    const smart = SM.map(([label], i) => { const on = !!s.smart[i]; return { label, on: String(on), pick: () => this.setState({ smart: Object.assign({}, s.smart, { [i]: !on }), gen: s.gen + 1 }),
      style: 'height:34px;padding:0 12px;border-radius:999px;cursor:pointer;font-size:12px;font-weight:600;transition:all .15s;border:1px solid ' + (on ? '#B5532F' : '#E8E6DC') + ';background:' + (on ? '#FBEDE6' : '#FFFFFF') + ';color:' + (on ? '#8A3E22' : '#5E5D59') }; });

    const q = s.q.replace(/\s/g, '').toLowerCase();
    const list = C.map((c) => ({ c, i: c[11] })).filter(({ c }) => (s.f === 'All' || c[4] === s.f) && SM.every(([, fn], k) => !s.smart[k] || fn(c)) && (!q || (c[2] + c[5] + c[7]).replace(/\s/g, '').toLowerCase().includes(q)));
    const anim = s.gen % 2 ? 'clUpB' : 'clUp';
    const openRef = s.open === 0 ? (list[0] ? list[0].i : null) : s.open;
    const startPlay = (ref, has) => {
      if (!has) return;
      const cur = this.audio;
      if (this.state.play === ref && cur) {
        if (cur.paused) { cur.play().catch(() => {}); this.setState({ paused: false }); } else { cur.pause(); this.setState({ paused: true }); }
        return;
      }
      if (cur) { cur.pause(); cur.removeAttribute('src'); }
      const el = new Audio('/api/backend/calls/' + encodeURIComponent(ref) + '/recording');
      this.audio = el;
      const mine = () => this.audio === el;
      el.ontimeupdate = () => { if (mine()) this.setState({ pos: el.currentTime }); };
      el.onloadedmetadata = () => { if (mine() && isFinite(el.duration)) this.setState({ dur: el.duration }); };
      el.onended = () => { if (mine()) { this.audio = null; this.setState({ play: -1, pos: 0, paused: false }); } };
      el.onerror = () => { if (mine()) { this.audio = null; this.setState({ play: -1, pos: 0, paused: false }); toast(this, 'The recording could not be played. Try again in a moment.', true); } };
      this.setState({ play: ref, pos: 0, dur: 0, paused: false });
      el.play().catch(() => {});
    };
    const LINES = (c) => (c[13] && c[13].length) ? c[13] : [['Fin', 'No transcript was saved for this call.']];
    const rows = list.map(({ c, i }, k) => { const o = OUT.find((x) => x[0] === c[4]) || [c[4], 0].concat(OUT_INK['Hung up early']); const pl = s.play === i; const rec = !!c[15];
      const dur = pl && s.dur ? Math.round(s.dur) : c[3]; const prog = pl && dur ? Math.min(1, s.pos / dur) : 0; const nb = 30; const open = openRef === i;
      const seed = (parseInt(String(i).replace(/\D/g, ''), 10) || k) % 97;
      const m = c[8]; const mood = m.map((v, j) => (j * 80 / (m.length - 1)).toFixed(1) + ',' + (12 - v * 3.2).toFixed(1)).join(' '); const end = m[m.length - 1];
      const mc = end > 0 ? '#5A6B44' : end < 0 ? '#C2412D' : '#8B897F';
      return { time: c[0], day: c[1], caller: c[2], topic: c[7], out: c[4], order: c[5], esc: c[6], hasOrder: !!c[5], hasEsc: !!c[6], none: !c[5] && !c[6],
        open, openStr: String(open), toggle: () => this.setState({ open: open ? -1 : i }), summary: c[10], tags: c[9],
        lines: LINES(c).map(([name, text], j) => ({ name, text, style: 'display:flex;gap:10px;animation:clType .35s ease-out ' + (j * 120) + 'ms both', who: 'flex:none;width:46px;font-size:11px;font-weight:700;padding-top:2px;color:' + (name === 'Fin' ? '#B5532F' : '#38668F') })),
        mood, moodC: mc, moodEnd: (12 - end * 3.2).toFixed(1), moodAria: end > 0 ? 'Mood ended happy' : end < 0 ? 'Mood ended upset' : 'Mood stayed neutral',
        play: () => startPlay(i, rec), noRec: !rec, playLabel: rec ? ((pl && !s.paused ? 'Pause' : 'Play') + ' call from ' + c[2]) : 'No recording of the call from ' + c[2],
        orderHref: 'DashOrders.dc.html?order=' + encodeURIComponent(c[5]), escHref: 'DashEscalations.dc.html?ref=' + encodeURIComponent(c[16] || ''),
        callHref: 'DashCall.dc.html?ref=' + encodeURIComponent(i), callBack: () => this.callBack(c), noPhone: !c[14] && !c[18],
        callBackTitle: c[18] ? 'Call ' + c[2] + ' in the DeepWork app' : c[14] ? 'Ring your phone and connect you to ' + c[14] : 'The caller hid their number', openLabel: (open ? 'Close' : 'Open') + ' call from ' + c[2] + ' at ' + c[0],
        playIcon: pl && !s.paused ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4v16l13-8z',
        clock: pl ? mmss(Math.floor(s.pos)) + ' / ' + mmss(dur) : mmss(c[3]),
        style: 'display:grid;grid-template-columns:44px 92px minmax(0,1.3fr) minmax(0,1.2fr) 90px 150px 150px;gap:12px;align-items:center;padding:12px 18px;animation:' + anim + ' .45s cubic-bezier(.2,.8,.2,1) ' + (k * 35) + 'ms both;' + (pl || open ? 'background:#FBF8F3' : ''),
        playBtn: 'width:36px;height:36px;padding:0;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background-color .2s,transform .2s;' + (pl ? 'background:#B5532F;color:#FFFFFF;border:0;transform:scale(1.06)' : 'background:#FFFFFF;color:#141413;border:1px solid #D1CFC5') + (rec ? '' : ';opacity:.4;cursor:not-allowed'),
        chip: 'display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border-radius:999px;font-size:12px;font-weight:500;white-space:nowrap;justify-self:start;background:' + o[3] + ';color:' + o[4],
        dot: 'width:6px;height:6px;border-radius:50%;background:' + o[4],
        wave: Array.from({ length: nb }, (_, w) => { const len = Math.min(1, c[3] / 240); const on = rec && w < nb * len; const h = 25 + ((w * 37 + seed * 11) % 75); const done = w / nb < prog * len;
          return 'flex:1;border-radius:2px;height:' + (on ? h : 12) + '%;transition:background-color .15s;background:' + (!on ? '#EFEDE6' : done ? '#B5532F' : pl ? '#F1B49C' : '#D1CFC5') + ';' + (pl && !s.paused && on && !done ? 'animation:clWave .8s ease-in-out ' + ((w % 6) / 10) + 's infinite' : ''); }) }; });

    return {
      ranges, rangeInk: 'position:absolute;top:3px;bottom:3px;width:76px;border-radius:9px;background:#FFFFFF;box-shadow:0 1px 3px rgba(20,20,19,.12);transition:left .3s cubic-bezier(.2,.8,.2,1);left:' + (3 + s.range * 76) + 'px',
      stats, hmRows, hmHours, hmNote, hmLeave: () => this.setState({ hm: null }),
      ramp: RAMP.slice(1).map((c) => 'width:16px;height:10px;border-radius:3px;background:' + c),
      arcs, outs, outLeave: () => this.setState({ fh: null }),
      donutN: focus ? String(focus[1]) : String(TOT), donutL: focus ? focus[0].toLowerCase() : ['calls today', 'calls in 7 days', 'calls in 14 days'][s.range],
      hoursText: D.hours || '', afterB: R.afterB || 'No calls', afterTail: R.afterTail || ' came after hours.',
      exportCsv: () => downloadCalls(list.map(({ c }) => c), 'calls-' + ['today', '7-days', '14-days'][s.range] + '.csv'),
      smart, q: s.q, setQ: (e) => this.setState({ q: e.target.value, gen: s.gen + 1 }),
      countText: list.length + (list.length === 1 ? ' call' : ' calls') + ' shown',
      empty: list.length === 0, rows
    };
  }
}

const CSS = "body{margin:0;background:#F6F4EE}\n.dw a{color:#B5532F}.dw a:hover{color:#9A4426}\n.dw button,.dw input{font-family:Inter,Arial,sans-serif}\n.dw button:focus-visible,.dw a:focus-visible,.dw input:focus-visible{outline:3px solid #B5532F;outline-offset:2px}\n@keyframes clUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}\n@keyframes clUpB{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}\n@keyframes clCell{from{opacity:0;transform:scale(.3)}to{opacity:1;transform:none}}\n@keyframes clArc{from{stroke-dasharray:0 100}}\n@keyframes clWave{0%,100%{transform:scaleY(.3)}50%{transform:scaleY(1)}}\n@keyframes clOpen{from{opacity:0;max-height:0}to{opacity:1;max-height:420px}}\n@keyframes clType{from{opacity:0;transform:translateX(-6px)}to{opacity:1;transform:none}}\n.dw .in{animation:clUp .55s cubic-bezier(.2,.8,.2,1) both}\n.dw .tr{transition:background-color .15s}.dw .tr:hover{background:#FBF8F3}\n.dw .cell{transition:transform .15s cubic-bezier(.2,.8,.2,1),box-shadow .15s}\n.dw .cell:hover{transform:scale(1.25);box-shadow:0 4px 10px rgba(20,20,19,.2);z-index:2}\n.dw .stat{transition:transform .2s cubic-bezier(.2,.8,.2,1),box-shadow .2s}.dw .stat:hover{transform:translateY(-2px);box-shadow:0 10px 22px rgba(20,20,19,.07)}\n@media (prefers-reduced-motion: reduce){.dw *{animation:none!important;transition:none!important}}";

export default class DashCalls extends Component {
  render() {
    const __dc = this.renderVals() || {};
    return (<>
      <DcStyle css={CSS} />
      <div className="dw" style={{ display: "flex", alignItems: "stretch", background: "#F6F4EE", color: "#141413", fontFamily: "Inter, Arial, sans-serif", minHeight: "100vh" }}><div style={{ flex: "0 0 240px", background: "#1C1B19" }}><DashNav active="calls" /></div><div style={{ flex: "1 1 0", minWidth: "0" }}><DashTop crumb="Calls" /><main style={{ padding: "28px", maxWidth: "1200px", display: "flex", flexDirection: "column", gap: "18px" }}><header className="in" style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "14px" }}><div style={{ marginRight: "auto" }}><h1 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "36px", lineHeight: "42px", letterSpacing: "-0.01em" }}>Calls</h1><p style={{ margin: "4px 0 0", fontSize: "15px", color: "#5E5D59" }}>Every call Fin answered. Play any of them, or open one to read the whole conversation.</p></div><div role="group" aria-label="Date range" style={{ position: "relative", display: "flex", padding: "3px", borderRadius: "12px", background: "#EDEAE2" }}><span aria-hidden="true" style={dcStyle(__dc.rangeInk)} />{dcList(__dc.ranges).map((r, $index) => (<React.Fragment key={$index}><button type="button" onClick={r?.pick} aria-pressed={r?.sel} style={dcStyle(r?.style)}>{dcInterp(r?.label)}</button></React.Fragment>))}</div><button type="button" onClick={__dc.exportCsv} style={{ height: "40px", padding: "0 14px", border: "1px solid #DEDBD0", borderRadius: "10px", background: "#FFFFFF", fontWeight: "600", fontSize: "14px", color: "#141413", cursor: "pointer" }}>Export</button></header><section className="in" aria-label="Call numbers" style={{ animationDelay: "50ms", display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: "10px" }}>{dcList(__dc.stats).map((st, $index) => (<React.Fragment key={$index}><div className="stat" style={{ display: "flex", flexDirection: "column", gap: "6px", padding: "14px 16px", background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "16px" }}><span style={{ fontSize: "12px", fontWeight: "500", color: "#6F6E68" }}>{dcInterp(st?.label)}</span><span style={{ display: "flex", alignItems: "baseline", gap: "8px" }}><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "30px", lineHeight: "32px", fontWeight: "500", fontVariantNumeric: "tabular-nums" }}>{dcInterp(st?.v)}</span><span style={dcStyle(st?.dStyle)}>{dcInterp(st?.d)}</span></span><span style={dcStyle(st?.track)} aria-hidden="true"><span style={dcStyle(st?.fill)} /></span><span style={{ fontSize: "11px", color: "#8B897F" }}>{dcInterp(st?.sub)}</span></div></React.Fragment>))}</section><div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 320px", gap: "18px" }}><section className="in" aria-labelledby="hm-t" style={{ animationDelay: "100ms", background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "20px", padding: "20px 22px", display: "flex", flexDirection: "column", gap: "14px" }}><div style={{ display: "flex", alignItems: "baseline", gap: "12px" }}><h2 id="hm-t" style={{ margin: "0 auto 0 0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "20px" }}>When people call</h2><span role="status" style={{ fontSize: "13px", color: "#5E5D59" }}>{dcInterp(__dc.hmNote)}</span></div><div style={{ display: "grid", gridTemplateColumns: "40px minmax(0, 1fr) 70px", gap: "8px 10px", alignItems: "center" }} onMouseLeave={__dc.hmLeave}>{dcList(__dc.hmRows).map((hr, $index) => (<React.Fragment key={$index}><span style={dcStyle(hr?.labStyle)}>{dcInterp(hr?.lab)}</span><div style={{ display: "grid", gridTemplateColumns: "repeat(17, minmax(0, 1fr))", gap: "4px" }}>{dcList(hr?.cells).map((c, $index) => (<React.Fragment key={$index}><span className="cell" onMouseEnter={c?.hover} style={dcStyle(c?.style)} aria-hidden="true" /></React.Fragment>))}</div><span style={{ display: "flex", alignItems: "center", gap: "6px" }}><span style={dcStyle(hr?.bar)} aria-hidden="true" /><span style={{ fontSize: "12px", fontWeight: "600", fontVariantNumeric: "tabular-nums", color: "#5E5D59" }}>{dcInterp(hr?.total)}</span></span></React.Fragment>))}<span /><div style={{ display: "grid", gridTemplateColumns: "repeat(17, minmax(0, 1fr))", gap: "4px" }}>{dcList(__dc.hmHours).map((hh, $index) => (<React.Fragment key={$index}><span style={dcStyle(hh?.style)}>{dcInterp(hh?.t)}</span></React.Fragment>))}</div><span /></div><div style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "12px", color: "#6F6E68" }}><span>Fewer</span><span style={{ display: "flex", gap: "3px" }} aria-hidden="true">{dcList(__dc.ramp).map((rp, $index) => (<React.Fragment key={$index}><span style={dcStyle(rp)} /></React.Fragment>))}</span><span>More</span><span style={{ marginLeft: "auto" }}>{__dc.hoursText}<b style={{ color: "#141413", fontWeight: "600" }}>{__dc.afterB}</b>{__dc.afterTail}</span></div></section><section className="in" aria-labelledby="oc-t" style={{ animationDelay: "150ms", background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "20px", padding: "20px 22px", display: "flex", flexDirection: "column", gap: "14px" }}><h2 id="oc-t" style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "20px" }}>How calls ended</h2><div style={{ position: "relative", width: "168px", height: "168px", margin: "0 auto" }}><svg width="168" height="168" viewBox="0 0 168 168" aria-hidden="true" style={{ transform: "rotate(-90deg)" }}>{dcList(__dc.arcs).map((a, $index) => (<React.Fragment key={$index}><circle cx="84" cy="84" r="66" fill="none" stroke={a?.c} strokeWidth={a?.w} pathLength="100" strokeDasharray={a?.dash} strokeDashoffset={a?.off} style={dcStyle(a?.style)} /></React.Fragment>))}</svg><div style={{ position: "absolute", inset: "0", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "0" }}><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "34px", lineHeight: "36px", fontWeight: "500", fontVariantNumeric: "tabular-nums" }}>{dcInterp(__dc.donutN)}</span><span style={{ fontSize: "12px", color: "#6F6E68", textAlign: "center", maxWidth: "90px" }}>{dcInterp(__dc.donutL)}</span></div></div><div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>{dcList(__dc.outs).map((o, $index) => (<React.Fragment key={$index}><button type="button" onClick={o?.pick} onMouseEnter={o?.hover} onMouseLeave={__dc.outLeave} aria-pressed={o?.on} style={dcStyle(o?.style)}><span style={dcStyle(o?.sw)} aria-hidden="true" /><span style={{ flex: "1", textAlign: "left" }}>{dcInterp(o?.l)}</span><b style={{ fontWeight: "600", fontVariantNumeric: "tabular-nums" }}>{dcInterp(o?.v)}</b><span style={{ width: "36px", textAlign: "right", color: "#8B897F", fontVariantNumeric: "tabular-nums" }}>{dcInterp(o?.pct)}</span></button></React.Fragment>))}</div></section></div><section className="in" style={{ animationDelay: "200ms", background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "20px", overflow: "hidden" }}><div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px", padding: "14px 18px", borderBottom: "1px solid #EFEDE6" }}><label style={{ flex: "1 1 220px", display: "flex", alignItems: "center", gap: "8px", height: "38px", padding: "0 12px", border: "1px solid #DEDBD0", borderRadius: "10px", color: "#6F6E68" }}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg><span style={{ position: "absolute", left: "-9999px" }}>Search calls</span><input type="search" value={__dc.q} onChange={__dc.setQ} placeholder="Number, name, order or topic" style={{ flex: "1", border: "0", outline: "0", fontSize: "14px", color: "#141413", background: "none" }} /></label>{dcList(__dc.smart).map((sm, $index) => (<React.Fragment key={$index}><button type="button" onClick={sm?.pick} aria-pressed={sm?.on} style={dcStyle(sm?.style)}>{dcInterp(sm?.label)}</button></React.Fragment>))}<span style={{ marginLeft: "auto", fontSize: "13px", color: "#6F6E68" }}>{dcInterp(__dc.countText)}</span></div><div style={{ display: "grid", gridTemplateColumns: "44px 92px minmax(0, 1.3fr) minmax(0, 1.2fr) 90px 150px 150px", gap: "12px", padding: "10px 18px", background: "#FCFBF8", borderBottom: "1px solid #EFEDE6", fontSize: "11px", fontWeight: "700", color: "#8B897F" }}><span /><span>When</span><span>Caller and topic</span><span>Recording</span><span>Mood</span><span>Ended with</span><span>Linked</span></div>{dcList(__dc.rows).map((r, $index) => (<React.Fragment key={$index}><div style={{ borderBottom: "1px solid #EFEDE6" }}><div className="tr" style={dcStyle(r?.style)}><button type="button" onClick={r?.play} aria-label={r?.playLabel} title={r?.noRec ? r?.playLabel : undefined} aria-disabled={r?.noRec ? "true" : undefined} style={dcStyle(r?.playBtn)}><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={r?.playIcon} /></svg></button><span style={{ display: "flex", flexDirection: "column", gap: "1px" }}><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "13px" }}>{dcInterp(r?.time)}</span><span style={{ fontSize: "12px", color: "#8B897F" }}>{dcInterp(r?.day)}</span></span><button type="button" onClick={r?.toggle} aria-expanded={r?.openStr} aria-label={r?.openLabel} style={{ display: "flex", flexDirection: "column", gap: "2px", minWidth: "0", padding: "0", border: "0", background: "none", textAlign: "left", cursor: "pointer", color: "#141413" }}><span style={{ fontSize: "14px", fontWeight: "600", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{dcInterp(r?.caller)}</span><span style={{ fontSize: "12px", color: "#6F6E68", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{dcInterp(r?.topic)}</span></button><span style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: "0" }}><span style={{ flex: "1", display: "flex", alignItems: "center", gap: "2px", height: "26px" }} aria-hidden="true">{dcList(r?.wave).map((w, $index) => (<React.Fragment key={$index}><span style={dcStyle(w)} /></React.Fragment>))}</span><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "12px", color: "#5E5D59", whiteSpace: "nowrap" }}>{dcInterp(r?.clock)}</span></span><svg width="80" height="24" viewBox="0 0 80 24" aria-label={r?.moodAria} role="img"><line x1="0" y1="12" x2="80" y2="12" stroke="#EFEDE6" strokeWidth="1" strokeDasharray="2 3" /><polyline points={r?.mood} fill="none" stroke={r?.moodC} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /><circle cx="80" cy={r?.moodEnd} r="3" fill={r?.moodC} /></svg><span style={dcStyle(r?.chip)}><span style={dcStyle(r?.dot)} />{dcInterp(r?.out)}</span><span style={{ fontSize: "13px", display: "flex", flexDirection: "column", gap: "2px" }}>{(r?.hasOrder) ? (<><DcLink href={r?.orderHref} style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "12px", textDecoration: "none" }}>{dcInterp(r?.order)}</DcLink></>) : null}{(r?.hasEsc) ? (<><DcLink href={r?.escHref} style={{ fontSize: "12px", color: "#9E2F1F", textDecoration: "none" }}>{dcInterp(r?.esc)}</DcLink></>) : null}{(r?.none) ? (<><span style={{ fontSize: "12px", color: "#B5B2A7" }}>Nothing linked</span></>) : null}</span></div>{(r?.open) ? (<><div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: "18px", padding: "4px 18px 18px 74px", overflow: "hidden", animation: "clOpen .4s cubic-bezier(.2,.8,.2,1) both", background: "#FBF8F3" }}><div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "14px", borderRadius: "14px", background: "#FFFFFF", border: "1px solid #EFEDE6" }}><span style={{ fontSize: "11px", fontWeight: "700", color: "#8B897F" }}>From the transcript</span>{dcList(r?.lines).map((ln, $index) => (<React.Fragment key={$index}><div style={dcStyle(ln?.style)}><span style={dcStyle(ln?.who)}>{dcInterp(ln?.name)}</span><span style={{ fontSize: "13px", lineHeight: "19px" }} dir={dcDir(ln?.text)}>{dcInterp(ln?.text)}</span></div></React.Fragment>))}</div><div style={{ display: "flex", flexDirection: "column", gap: "10px" }}><span style={{ fontSize: "11px", fontWeight: "700", color: "#8B897F" }}>Fin's summary</span><p style={{ margin: "0", fontSize: "13px", lineHeight: "20px", color: "#3D3D3A" }}>{dcInterp(r?.summary)}</p><span style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>{dcList(r?.tags).map((tg, $index) => (<React.Fragment key={$index}><span style={{ height: "24px", padding: "0 9px", borderRadius: "999px", background: "#F2EFE8", fontSize: "12px", fontWeight: "500", lineHeight: "24px", color: "#5E5D59" }}>{dcInterp(tg)}</span></React.Fragment>))}</span><span style={{ display: "flex", gap: "8px", marginTop: "auto" }}><DcLink href={r?.callHref} style={{ display: "inline-flex", alignItems: "center", height: "34px", padding: "0 14px", borderRadius: "10px", background: "#141413", color: "#FAF9F5", fontSize: "13px", fontWeight: "600", textDecoration: "none" }}>Open full call</DcLink><button type="button" onClick={r?.callBack} disabled={r?.noPhone} title={r?.callBackTitle} style={{ height: "34px", padding: "0 12px", border: "1px solid #DEDBD0", borderRadius: "10px", background: "#FFFFFF", fontSize: "13px", fontWeight: "600", color: "#141413", cursor: r?.noPhone ? "not-allowed" : "pointer", opacity: r?.noPhone ? 0.5 : 1 }}>Call back</button></span></div></div></>) : null}</div></React.Fragment>))}{(__dc.empty) ? (<><p style={{ margin: "0", padding: "40px", textAlign: "center", fontSize: "14px", color: "#5E5D59" }}>No calls match. Clear a filter or try another number.</p></>) : null}</section></main></div></div>
    </>);
  }
}
DashCalls.displayName = "DashCalls";
DashCalls.designTitle = "Dashboard: Calls";
DashCalls.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600&family=JetBrains+Mono:wght@500&display=swap"];
