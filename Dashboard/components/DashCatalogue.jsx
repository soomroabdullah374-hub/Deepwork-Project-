'use client';
/* eslint-disable */
// Generated from the DeepWork design file DashCatalogue.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcStyle, dcInterp, dcList, dcStyle, dcText } from '../lib/dc';
import { api, attachData, toast } from '../lib/client';
import DashNav from './DashNav';
import DashTop from './DashTop';
import Logo from './Logo';

export const DESIGN_PROPS = {"$preview":{"width":1440,"height":1400}};

// ---- logic (from the design) ----
const COLORS = { Development: '#B5532F', AI: '#5E4A7A', Design: '#38668F', Video: '#5A6B44', Data: '#2F6F6A', Animation: '#C99A2E', More: '#8B897F' };

/** The price as the catalogue writes it, by the same rules as the server: "450", "$1,200", "$40 / minute" or "Quote". */
function priceLabel(value, old) {
  const t = String(value || '').trim();
  if (/^(quote|custom|on quote)$/i.test(t)) return 'Quote';
  const m = t.match(/^\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:\/\s*([a-z ]+))?$/i);
  if (!m) return null;
  const amount = Number(m[1].replace(/,/g, ''));
  const unit = (m[2] || (String(old).includes('/') ? String(old).split('/').slice(1).join('/') : '')).trim();
  const num = Number.isInteger(amount) ? amount.toLocaleString('en-US') : amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return '$' + num + (unit ? ' / ' + unit : '');
}

class Component extends DCLogic {
  constructor(p) {
    super(p);
    this.state = { adj: 0, area: 'All', q: '', price: {}, av: {}, edit: null, draft: '', focus: null, flash: null, fl: 0, gen: 0, ch: 0 };
  }
  componentDidMount() {
    attachData(this, 'catalogue');
    this.poll(30000);
    this.ty = setInterval(() => { if (this.state.ch < 400) this.setState({ ch: this.state.ch + 3 }); }, 30);
  }
  componentWillUnmount() { this.stopData(); clearInterval(this.ty); }
  data() { return this.state.api || this.props.data || {}; }
  owner() { return (((this.data().nav || {}).user || {}).role) === 'Owner'; }
  /** Show a change at once and save it; put it back if the server says no. */
  change(c, body, key, value) {
    const drop = () => this.setState((st) => { const m = Object.assign({}, st[key]); delete m[c[0]]; return { [key]: m }; });
    this.setState((st) => ({ [key]: Object.assign({}, st[key], { [c[0]]: value }) }));
    api('PATCH', '/catalogue/' + encodeURIComponent(c[0]), body).then(() => this.reload()).then((d) => { if (d) drop(); }).catch((e) => {
      drop();
      toast(this, e.message, true);
    });
  }
  renderVals() {
    const s = this.state;
    const data = this.data();
    const owner = this.owner();
    // [code, name, area, price, days, availability, quoted in 14 days, id, orders a month]
    const C = data.C || [];
    const AREAS = ['All'].concat(Array.from(new Set(C.map((c) => c[2]))));
    const AV = [['available', 'Open', '#5A6B44'], ['limited', 'Few slots', '#B07A12'], ['paused', 'Paused', '#9E2F1F']];
    const get = (c) => ({ price: s.price[c[0]] ?? c[3], av: s.av[c[0]] ?? c[5] });
    const q = s.q.trim().toLowerCase();
    const list = C.filter((c) => (s.area === 'All' || c[2] === s.area) && (!q || c[1].toLowerCase().includes(q) || c[0].toLowerCase().includes(q)));
    const fc = C.find((c) => c[0] === s.focus) || C[0] || ['', '—', '', 'Quote', 0, 'available', 0, 0, 0];
    const fg = get(fc);
    const say = fg.av === 'paused' ? "We're not taking " + fc[1] + ' orders at the moment. I can take your details and a person will call you when it reopens.' : fg.price === 'Quote' ? 'A ' + fc[1] + ' is priced after a short call with our team, usually around ' + fc[4] + ' working days of work. Shall I book that call?' : 'The ' + fc[1] + ' is ' + fg.price.replace('/', 'per') + ' and usually takes about ' + fc[4] + ' working days.' + (fg.av === 'limited' ? ' We only have a few slots this month, so I would book soon.' : ' Would you like me to add it to an order?');
    const focus = (sku) => { if ((this.state.focus || (C[0] && C[0][0])) !== sku) this.setState({ focus: sku, ch: 0 }); };
    const anim = s.gen % 2 ? 'dwUpB' : 'dwUp';
    const E = data.E || [];
    const total = data.earned || 0;
    const maxQ = Math.max(1, ...C.map((c) => c[6]));
    const pnum = parseInt(String(fg.price).replace(/[^\d]/g, ''), 10) || 0;
    const base30 = fc[8] || 0;
    const ordersNew = Math.max(0, base30 * (1 - s.adj * 0.014));
    const priceNew = Math.round(pnum * (1 + s.adj / 100));
    const revOld = pnum * base30, revNew = priceNew * ordersNew;
    const pct = (a, b) => (b ? Math.round((a - b) / b * 100) : 0);
    const sign = (n) => (n > 0 ? '+' : '') + n + '%';
    const log = (data.log || []).slice(0, 5);
    return {
      intro: C.length + ' services. Fin and the website quote from this list, so a change here applies to the next call.',
      earnTotal: '$' + total.toLocaleString('en-US'), earnTail: ' across ' + C.length + ' services. Click an area to filter.',
      tiles: E.map(([n, v], i) => { const on = s.area === n; const dim = s.area !== 'All' && !on;
        return { n: n === 'More' ? 'UI/UX and more' : n, v: v ? '$' + (v / 1000).toFixed(1) + 'k' : '$0', pct: (total ? Math.round(v / total * 100) : 0) + '%', on: String(on), aria: n + ', $' + v.toLocaleString('en-US'),
          pick: () => this.setState({ area: on ? 'All' : n, gen: s.gen + 1 }),
          style: 'flex:' + Math.max(1, on ? v * 2.2 : v) + ' 1 0;min-width:64px;display:flex;flex-direction:column;justify-content:flex-end;align-items:flex-start;gap:1px;padding:10px;border:0;border-radius:12px;cursor:pointer;text-align:left;color:#FFFFFF;overflow:hidden;white-space:nowrap;transition:flex-grow .5s cubic-bezier(.2,.8,.2,1),opacity .3s,transform .2s;background:' + (COLORS[n] || '#8B897F') + ';opacity:' + (dim ? 0.35 : 1) + ';animation:catTile .6s cubic-bezier(.2,.8,.2,1) ' + (i * 60) + 'ms both' }; }),
      adj: String(s.adj), setAdj: (e) => this.setState({ adj: +e.target.value }),
      adjText: s.adj === 0 ? 'No change' : (s.adj > 0 ? '+' : '') + s.adj + '% → $' + priceNew.toLocaleString('en-US'),
      adjStyle: 'font-weight:600;font-variant-numeric:tabular-nums;color:' + (s.adj > 0 ? '#3F4B30' : s.adj < 0 ? '#9E2F1F' : '#141413'),
      simOut: [['Orders a month', ordersNew.toFixed(1), sign(pct(ordersNew, base30)), pct(ordersNew, base30)], ['Price', '$' + priceNew.toLocaleString('en-US'), sign(s.adj), s.adj], ['Earnings a month', '$' + Math.round(revNew).toLocaleString('en-US'), sign(pct(revNew, revOld)), pct(revNew, revOld)]].map(([k, v, d, n]) => ({ k, v, d: n === 0 ? 'same' : d,
        dStyle: 'font-size:11px;font-weight:700;color:' + (n > 0 ? '#3F4B30' : n < 0 ? '#9E2F1F' : '#8B897F') })),
      setQ: (e) => this.setState({ q: e.target.value, gen: s.gen + 1 }),
      areas: AREAS.map((a) => { const on = a === s.area; return { n: a === 'More' ? 'UI/UX and more' : a, c: String(a === 'All' ? C.length : C.filter((x) => x[2] === a).length), on: String(on), pick: () => this.setState({ area: a, gen: s.gen + 1 }),
        style: 'display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 8px 0 14px;border-radius:999px;cursor:pointer;font-size:13px;font-weight:500;' + (on ? 'background:#141413;color:#FAF9F5;border:1px solid #141413' : 'background:#FFFFFF;color:#141413;border:1px solid #D1CFC5'),
        cStyle: 'min-width:22px;height:22px;padding:0 6px;box-sizing:border-box;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;font-size:11px;' + (on ? 'background:#D97757;color:#1C1B19' : 'background:#F3F1EA;color:#5E5D59') }; }),
      empty: list.length === 0,
      rows: list.map((c, k) => { const g = get(c); const ed = s.edit === c[0]; const isF = fc[0] === c[0];
        const save = (e) => {
          if (e && e.preventDefault) e.preventDefault();
          if (this.state.edit !== c[0]) return;
          const raw = this.state.draft.trim();
          this.setState({ edit: null, focus: c[0], ch: 0 });
          if (!raw) return;
          const label = priceLabel(raw, g.price);
          if (!label) { toast(this, 'Enter a price like $450, $40 / minute or Quote.', true); return; }
          if (label === g.price) return;
          this.setState((st) => ({ flash: c[0], fl: st.fl + 1 }));
          this.change(c, { price: label }, 'price', label);
        };
        return { sku: c[0], name: c[1], lead: c[4] + ' days', price: g.price, q: String(c[6]), editing: ed, notEditing: !ed, draft: s.draft, editLabel: 'Edit price of ' + c[1] + ', now ' + g.price, avLabel: 'Availability of ' + c[1],
          focus: () => focus(c[0]),
          edit: () => { if (!owner) { toast(this, 'Only the owner can change prices.', true); return; } this.setState({ edit: c[0], draft: g.price === 'Quote' ? 'Quote' : g.price.replace(/[^\d,.]/g, ''), focus: c[0], ch: 0 }); },
          setDraft: (e) => this.setState({ draft: e.target.value }), save,
          row: 'display:grid;grid-template-columns:1.7fr 1.1fr 1fr 1.6fr;gap:12px;align-items:center;padding:12px 18px;border-top:1px solid #EFEDE6;animation:' + (s.flash === c[0] ? (s.fl % 2 ? 'dwFlash' : 'dwFlashB') + ' 1.4s ease both' : anim + ' .4s cubic-bezier(.2,.8,.2,1) ' + Math.min(k * 30, 300) + 'ms both') + (isF ? ';box-shadow:inset 3px 0 0 #D97757' : '') + (g.av === 'paused' ? ';opacity:.6' : ''),
          priceBtn: 'display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:0 10px;border-radius:9px;border:1px dashed #D1CFC5;background:#FFFFFF;cursor:text;font-family:\'JetBrains Mono\',monospace;font-size:13px;color:#141413' + (s.price[c[0]] ? ';color:#B5532F;font-weight:600' : ''),
          pop: 'display:block;height:100%;border-radius:6px;background:#D97757;width:' + (c[6] / maxQ * 100) + '%;transform-origin:left;animation:dwGrowX .8s cubic-bezier(.2,.8,.2,1) both',
          avs: AV.map(([key, n, colr]) => { const on = g.av === key; return { n, on: String(on),
            pick: () => {
              if (on) return;
              if (!owner) { toast(this, 'Only the owner can change availability.', true); return; }
              this.setState({ focus: c[0], ch: 0 });
              this.change(c, { availability: key }, 'av', key);
            },
            style: 'min-height:30px;padding:0 9px;border:0;border-radius:8px;cursor:pointer;font-size:12px;font-weight:600;' + (on ? 'background:#FFFFFF;color:' + colr + ';box-shadow:0 1px 3px rgba(20,20,19,.12)' : 'background:transparent;color:#5E5D59') }; }) }; }),
      fName: fc[1], fPrice: fg.av === 'paused' ? 'hidden while paused' : fg.price, fAv: AV.find((x) => x[0] === fg.av)[1],
      fAvChip: 'display:inline-flex;align-items:center;height:28px;padding:0 10px;border-radius:999px;font-weight:600;background:' + (fg.av === 'available' ? '#3F4B30' : fg.av === 'limited' ? '#6B5320' : '#6B2A1F') + ';color:#FAF9F5',
      say: say.slice(0, s.ch),
      wave: Array.from({ length: 28 }, (_, i) => 'flex:1;height:100%;border-radius:2px;transform-origin:center;background:' + (i % 5 === 0 ? '#F1B49C' : '#D97757') + ';' + (s.ch < say.length ? 'animation:dwWave ' + (0.5 + ((i * 37) % 50) / 100) + 's ease-in-out ' + (((i * 17) % 60) / 100) + 's infinite' : 'transform:scaleY(.15);opacity:.4')),
      logHead: 'Recent changes',
      log: log.map(([t, w], i) => ({ t, w, row: 'display:flex;gap:10px;align-items:baseline;padding:8px 0;border-top:1px solid #EFEDE6;' + (i === 0 ? 'animation:dwUp .4s ease both' : '') })), noLog: log.length === 0
    };
  }
}

const CSS = "body{margin:0;background:#F6F4EE}\n.dw a{color:#B5532F}.dw a:hover{color:#9A4426}\n.dw button,.dw input{font:inherit}\n.dw :focus-visible{outline:3px solid #B5532F;outline-offset:2px;border-radius:6px}\n.dw input:focus{outline:none;border-color:#141413!important;box-shadow:0 0 0 4px rgba(217,119,87,.22)}\n@keyframes dwUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}\n@keyframes dwUpB{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}\n@keyframes dwFlash{0%{background:#FBEDE6}100%{background:#FFFFFF}}\n@keyframes dwFlashB{0%{background:#FBEDE6}100%{background:#FFFFFF}}\n@keyframes dwGrowX{from{transform:scaleX(0)}to{transform:scaleX(1)}}\n@keyframes dwBlink{50%{opacity:0}}\n@keyframes dwWave{0%,100%{transform:scaleY(.2)}50%{transform:scaleY(1)}}\n.dw main>section,.dw main>div>section{animation:dwUp .55s cubic-bezier(.2,.8,.2,1) both}\n.dw .tr{transition:background-color .15s}.dw .tr:hover{background:#FBF8F3}\n.dw .pe{transition:background-color .2s,border-color .2s}.dw .pe:hover{border-color:#B5532F;background:#FBF8F3}\n.dw .sg{transition:background-color .2s,color .2s}\n@keyframes catTile{from{opacity:0;transform:scaleY(.4);transform-origin:bottom}to{opacity:1;transform:none}}\n@media (prefers-reduced-motion: reduce){.dw *{animation:none!important;transition:none!important}}";

export default class DashCatalogue extends Component {
  render() {
    const __dc = this.renderVals() || {};
    return (<>
      <DcStyle css={CSS} />
      <div className="dw" style={{ display: "flex", flexWrap: "wrap", alignItems: "stretch", background: "#F6F4EE", color: "#141413", fontFamily: "Inter, Arial, sans-serif", minHeight: "100vh" }}><div style={{ flex: "0 0 240px", background: "#1C1B19" }}><DashNav active="catalogue" /></div><div style={{ flex: "999 1 560px", minWidth: "0" }}><DashTop crumb="Catalogue" /><main style={{ padding: "28px", maxWidth: "1240px", display: "flex", flexDirection: "column", gap: "16px" }}><section style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "12px" }}><div style={{ marginRight: "auto" }}><h1 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "34px", lineHeight: "40px" }}>Catalogue</h1><p style={{ margin: "4px 0 0", fontSize: "14px", color: "#5E5D59" }}>{dcText(__dc.intro)}</p></div><label style={{ position: "relative", width: "260px" }}><span style={{ position: "absolute", left: "-9999px" }}>Search services</span><input type="search" placeholder="Search services" onChange={__dc.setQ} style={{ width: "100%", boxSizing: "border-box", height: "42px", padding: "0 14px", border: "1px solid #D1CFC5", borderRadius: "12px", background: "#FFFFFF", fontSize: "14px" }} /></label></section><section aria-label="Earnings by area" style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "20px", padding: "18px 20px", display: "flex", flexDirection: "column", gap: "12px" }}><div style={{ display: "flex", alignItems: "baseline", gap: "10px" }}><h2 style={{ margin: "0 auto 0 0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "20px" }}>Where the money comes from</h2><span style={{ fontSize: "13px", color: "#5E5D59" }}>{"Last 30 days · "}<b style={{ color: "#141413", fontWeight: "600" }}>{dcInterp(__dc.earnTotal)}</b>{dcText(__dc.earnTail)}</span></div><div style={{ display: "flex", gap: "4px", height: "96px" }}>{dcList(__dc.tiles).map((t, $index) => (<React.Fragment key={$index}><button type="button" onClick={t?.pick} aria-pressed={t?.on} aria-label={t?.aria} style={dcStyle(t?.style)}><span style={{ fontSize: "12px", fontWeight: "700" }}>{dcInterp(t?.n)}</span><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "18px", fontVariantNumeric: "tabular-nums" }}>{dcInterp(t?.v)}</span><span style={{ fontSize: "11px", opacity: ".8" }}>{dcInterp(t?.pct)}</span></button></React.Fragment>))}</div></section><section role="tablist" aria-label="Areas" style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>{dcList(__dc.areas).map((a, $index) => (<React.Fragment key={$index}><button type="button" role="tab" aria-selected={a?.on} onClick={a?.pick} style={dcStyle(a?.style)}>{dcInterp(a?.n)}<span style={dcStyle(a?.cStyle)}>{dcInterp(a?.c)}</span></button></React.Fragment>))}</section><div style={{ display: "flex", flexWrap: "wrap", gap: "16px", alignItems: "flex-start" }}><section style={{ flex: "2 1 600px", background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "20px", overflow: "hidden" }}><div style={{ display: "grid", gridTemplateColumns: "1.7fr 1.1fr 1fr 1.6fr", gap: "12px", padding: "12px 18px", fontSize: "12px", fontWeight: "600", color: "#5E5D59", background: "#FAF9F5" }}><span>Service</span><span>Price (click to edit)</span><span>Quoted, 14 days</span><span>Availability</span></div>{dcList(__dc.rows).map((r, $index) => (<React.Fragment key={$index}><div className="tr" onMouseEnter={r?.focus} style={dcStyle(r?.row)}><button type="button" onClick={r?.focus} style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "2px", border: "0", background: "transparent", padding: "0", textAlign: "left", cursor: "pointer" }}><span style={{ fontSize: "14px", fontWeight: "600" }}>{dcInterp(r?.name)}</span><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "11px", color: "#5E5D59" }}>{dcInterp(r?.sku)}{", "}{dcInterp(r?.lead)}</span></button><span>{(r?.editing) ? (<><form onSubmit={r?.save} style={{ display: "flex", gap: "4px" }}><label style={{ flex: "1" }}><span style={{ position: "absolute", left: "-9999px" }}>New price</span><input type="text" value={r?.draft} onChange={r?.setDraft} onBlur={r?.save} style={{ width: "100%", boxSizing: "border-box", height: "34px", padding: "0 8px", border: "1.5px solid #B5532F", borderRadius: "9px", fontFamily: "'JetBrains Mono', monospace", fontSize: "13px" }} /></label></form></>) : null}{(r?.notEditing) ? (<><button type="button" className="pe" onClick={r?.edit} aria-label={r?.editLabel} style={dcStyle(r?.priceBtn)}>{dcInterp(r?.price)}<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" style={{ opacity: ".5" }}><path d="M4 20h4L19 9l-4-4L4 16z" /></svg></button></>) : null}</span><span style={{ display: "flex", alignItems: "center", gap: "8px" }}><span style={{ flex: "1", height: "6px", borderRadius: "6px", background: "#F3F1EA", overflow: "hidden" }}><span style={dcStyle(r?.pop)} /></span><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "12px", width: "18px", textAlign: "right" }}>{dcInterp(r?.q)}</span></span><span role="radiogroup" aria-label={r?.avLabel} style={{ display: "inline-flex", padding: "3px", borderRadius: "10px", background: "#F3F1EA", justifySelf: "start" }}>{dcList(r?.avs).map((v, $index) => (<React.Fragment key={$index}><button type="button" className="sg" role="radio" aria-checked={v?.on} onClick={v?.pick} style={dcStyle(v?.style)}>{dcInterp(v?.n)}</button></React.Fragment>))}</span></div></React.Fragment>))}{(__dc.empty) ? (<><div style={{ padding: "40px", textAlign: "center", color: "#5E5D59" }}>No services match that search.</div></>) : null}</section><section style={{ flex: "1 1 340px", position: "sticky", top: "20px", display: "flex", flexDirection: "column", gap: "14px" }}><div style={{ background: "#1C1B19", color: "#FAF9F5", borderRadius: "22px", padding: "22px", display: "flex", flexDirection: "column", gap: "14px" }}><div style={{ display: "flex", alignItems: "center", gap: "10px" }}><Logo size="20" variant="mark" tone="dark" /><span style={{ fontSize: "13px", color: "#C9C7BE" }}>If a caller asks about</span></div><div style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "26px", lineHeight: "30px" }}>{dcInterp(__dc.fName)}</div><div aria-hidden="true" style={{ display: "flex", alignItems: "center", gap: "3px", height: "28px" }}>{dcList(__dc.wave).map((b, $index) => (<React.Fragment key={$index}><span style={dcStyle(b)} /></React.Fragment>))}</div><div aria-live="polite" style={{ minHeight: "96px", padding: "14px", borderRadius: "14px", background: "#2A2925", fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "16px", lineHeight: "25px" }}>{dcInterp(__dc.say)}<span style={{ display: "inline-block", width: "2px", height: "16px", marginLeft: "2px", verticalAlign: "-2px", background: "#F1B49C", animation: "dwBlink .8s steps(1) infinite" }} /></div><div style={{ display: "flex", flexWrap: "wrap", gap: "8px", fontSize: "13px" }}><span style={{ display: "inline-flex", alignItems: "center", height: "28px", padding: "0 10px", borderRadius: "999px", background: "#2A2925" }}>{"On the website:\u00a0"}{dcInterp(__dc.fPrice)}</span><span style={dcStyle(__dc.fAvChip)}>{dcInterp(__dc.fAv)}</span></div></div><div style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "20px", padding: "18px 20px", display: "flex", flexDirection: "column", gap: "12px" }}><div style={{ display: "flex", alignItems: "baseline", gap: "8px" }}><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "20px", marginRight: "auto" }}>Try a new price</span><span style={{ fontSize: "12px", color: "#6F6E68" }}>{dcInterp(__dc.fName)}</span></div><label style={{ display: "flex", flexDirection: "column", gap: "8px" }}><span style={{ display: "flex", justifyContent: "space-between", fontSize: "13px" }}><span style={{ color: "#5E5D59" }}>Change</span><b style={dcStyle(__dc.adjStyle)}>{dcInterp(__dc.adjText)}</b></span><input type="range" min="-20" max="20" step="5" value={__dc.adj} onChange={__dc.setAdj} style={{ accentColor: "#B5532F", width: "100%" }} /></label><div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px" }}>{dcList(__dc.simOut).map((so, $index) => (<React.Fragment key={$index}><div style={{ display: "flex", flexDirection: "column", gap: "2px", padding: "10px", borderRadius: "12px", background: "#FAF9F5" }}><span style={{ fontSize: "11px", color: "#6F6E68" }}>{dcInterp(so?.k)}</span><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "19px", fontVariantNumeric: "tabular-nums" }}>{dcInterp(so?.v)}</span><span style={dcStyle(so?.dStyle)}>{dcInterp(so?.d)}</span></div></React.Fragment>))}</div><span style={{ fontSize: "12px", lineHeight: "18px", color: "#6F6E68" }}>A rough guide from the last 90 days of orders. Nothing changes until you edit the price in the table.</span></div><div style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "20px", padding: "18px 20px", display: "flex", flexDirection: "column", gap: "4px" }}><div style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "20px", marginBottom: "6px" }}>{dcText(__dc.logHead)}</div>{dcList(__dc.log).map((l, $index) => (<React.Fragment key={$index}><div style={dcStyle(l?.row)}><span style={{ flex: "1", fontSize: "13px", lineHeight: "19px" }}>{dcInterp(l?.t)}</span><span style={{ fontSize: "12px", color: "#5E5D59" }}>{dcInterp(l?.w)}</span></div></React.Fragment>))}{(__dc.noLog) ? (<><span style={{ fontSize: "13px", color: "#5E5D59" }}>Nothing changed yet. Click a price or an availability to edit it.</span></>) : null}</div></section></div></main></div></div>
    </>);
  }
}
DashCatalogue.displayName = "DashCatalogue";
DashCatalogue.designTitle = "Dashboard: Catalogue";
DashCatalogue.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600&family=JetBrains+Mono:wght@500&display=swap"];
