'use client';
/* eslint-disable */
// Generated from the DeepWork design file DashAgent.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcStyle, dcInterp, dcList, dcStyle, dcText } from '../lib/dc';
import { api, attachData, toast } from '../lib/client';
import DashNav from './DashNav';
import DashTop from './DashTop';

export const DESIGN_PROPS = {"$preview":{"width":1440,"height":2280}};

// ---- logic (from the design) ----
const V = [['Warm', 'Lower, steady'], ['Bright', 'Quick, upbeat'], ['Calm', 'Slow, soft']];
const LANGS = ['English', 'Urdu', 'Sindhi'];
const ICONS = ['M3 11v2a9 9 0 0 0 18 0v-2M12 3v10', 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', 'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6', 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11', 'M20 6 9 17l-5-5'];
const DOT = { ok: '#9AB07D', warn: '#E0A458', off: '#8B897F' };

/** The form starts from the saved draft if there is one, else from the version that is live. */
function fromData(d) {
  const src = (d && d.draft) || {};
  const pick = (k, dflt) => (src[k] !== undefined && src[k] !== null ? src[k] : d && d[k] !== undefined && d[k] !== null ? d[k] : dflt);
  const langs = pick('langs', ['English']);
  const vals = {};
  Object.entries(src.rules || {}).forEach(([k, v]) => { if (typeof v === 'number') vals[k] = v; });
  return {
    greet: pick('greeting', ''), voice: Math.max(0, V.findIndex((v) => v[0] === pick('voice', 'Warm'))), speed: Number(pick('speed', 100)),
    tr: (pick('traits', [2, 1, 1]) || [2, 1, 1]).slice(0, 3), lang: Object.fromEntries(LANGS.map((l) => [l, langs.includes(l)])), vals
  };
}

class Component extends DCLogic {
  constructor(p) {
    super(p);
    this.state = Object.assign({ fstep: 2, pgen: 0, sp: -1, test: -1, fail: 0, done: false, results: null, failText: '', saving: false }, fromData((p && p.data) || {}));
  }
  componentDidMount() {
    attachData(this, 'agent');
    this.poll(60000);
  }
  componentWillUnmount() {
    this.stopData(); clearInterval(this.si); clearInterval(this.ti); clearTimeout(this.sw);
    if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
  }
  data() { return this.state.api || this.props.data || {}; }
  owner() { return (((this.data().nav || {}).user || {}).role) === 'Owner'; }
  body(publish) {
    const s = this.state;
    const rules = {};
    Object.entries(s.vals).forEach(([k, v]) => { if (typeof v === 'number') rules[k] = v; });
    return { greeting: s.greet.trim(), voice: V[s.voice][0], speed: s.speed, traits: s.tr, langs: LANGS.filter((l) => s.lang[l]), rules, publish };
  }
  formError() {
    const b = this.body(false);
    if (b.greeting.length < 10) return 'Write a greeting of at least 10 characters.';
    if (!b.langs.length) return 'Pick at least one language.';
    return '';
  }
  saveDraft() {
    const bad = this.formError();
    if (bad) { toast(this, bad, true); return; }
    this.setState({ saving: true });
    api('PUT', '/agent', this.body(false)).then(() => this.reload()).then(() => toast(this, 'Draft saved. It is not live yet.'))
      .catch((e) => toast(this, e.message, true)).then(() => this.setState({ saving: false }));
  }
  /** Read the greeting aloud in the browser at the chosen speed, and show the words as they are spoken. */
  sample() {
    const s = this.state;
    const text = s.greet;
    clearInterval(this.si); clearTimeout(this.sw);
    this.setState({ sp: 0 });
    const timer = () => {
      clearInterval(this.si);
      const step = Math.round(2 * this.state.speed / 100) || 1;
      this.si = setInterval(() => { const st = this.state; if (st.sp >= st.greet.length) clearInterval(this.si); else this.setState({ sp: st.sp + step }); }, 40);
    };
    const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') { timer(); return; }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = (s.speed / 100) * [1, 1.05, 0.9][s.voice];
    u.pitch = [0.9, 1.15, 0.95][s.voice];
    u.lang = 'en-US';
    let heard = false;
    u.onboundary = (e) => { heard = true; clearInterval(this.si); this.setState((st) => ({ sp: Math.max(st.sp, e.charIndex) })); };
    u.onend = () => { if (heard) this.setState({ sp: text.length }); };
    u.onerror = () => { if (!heard) timer(); };
    synth.speak(u);
    // no word events (some browsers, or no voices installed): show the words at the design's pace
    this.sw = setTimeout(() => { if (!heard) timer(); }, 700);
  }
  renderVals() {
    const s = this.state; const g = s.greet.toLowerCase();
    const data = this.data();
    const owner = this.owner();
    const auto = /automated|ai assistant|virtual assistant/.test(g), rec = g.includes('record'), short = s.greet.length <= 220;
    const R = data.R || [];
    const version = data.version || 1;
    const val = (r) => (s.vals[r[0]] ?? r[3]);
    const fmt = (r, v) => r[0] === 'E8' ? '$' + v.toLocaleString('en-US') : r[0] === 'E1' ? v.toFixed(2) : v + r[7];
    const speaking = s.sp >= 0 && s.sp < s.greet.length;
    const ok = auto && rec;
    const startTest = () => {
      if (!owner) { toast(this, 'Only the owner can put a new version live. Save it as a draft instead.', true); return; }
      clearInterval(this.ti);
      if (!ok) { this.setState({ fail: s.fail + 1, test: -1, done: false, results: null, failText: '' }); return; }
      const bad = this.formError();
      if (bad) { toast(this, bad, true); return; }
      this.setState({ test: 0, done: false, fail: 0, results: null, failText: '' });
      let res = null, err = null;
      api('PUT', '/agent', this.body(true)).then((r) => { res = r; }).catch((e) => { err = e; });
      // the ticks run while the server runs the test calls, and wait on the last one for its answer
      this.ti = setInterval(() => {
        const st = this.state;
        if (err) { clearInterval(this.ti); this.setState({ test: -1 }); toast(this, err.message, true); return; }
        if (st.test < 25 || (res && st.test < 26)) { this.setState({ test: st.test + 1 }); return; }
        if (!res) return;
        clearInterval(this.ti);
        const tests = res.tests || [];
        if (res.ok) {
          this.reload().then(() => this.setState({ done: true, vals: {}, results: tests }));
        } else {
          const failed = tests.filter((t) => !t[1]);
          this.setState({ fail: st.fail + 1, results: tests, failText: 'Can\'t activate: ' + failed.length + ' of ' + tests.length + ' test calls failed. ' + (failed[0] ? failed[0][0] + '. ' + failed[0][2] : '') });
        }
      }, 90);
    };
    const testing = s.test >= 0 && !s.done && !s.fail;
    const VH = (data.history || []).map((h) => [h[0], h[1], h[2]]);
    const F = data.funnel || [];
    const fi = Math.min(s.fstep, Math.max(0, F.length - 1));
    const T3 = [['Formal', 'Casual', ['Very formal', 'Formal', 'Balanced', 'Relaxed', 'Casual']], ['Brief', 'Detailed', ['Very brief', 'Brief', 'Balanced', 'Detailed', 'Very detailed']], ['Never sells', 'Suggests extras', ['Never', 'Rarely', 'Sometimes', 'Often', 'Always']]];
    const [tf, td, ts] = s.tr;
    const q = data.quote || {};
    const lp = q['WEB-001'] || ['$450', 5], bw = q['WEB-002'] || ['$900', 10], seo = q['MOR-002'];
    const open = ['Good question.', 'Good question.', 'Sure.', 'Happy to help!', 'Oh, great question!'][tf];
    const core = td <= 1 ? ' A Landing Page is ' + lp[0] + ' and a Business Website is ' + bw[0] + '.' : ' A one-page Landing Page is ' + lp[0] + ' and takes about ' + lp[1] + ' days. A Business Website with up to five pages is ' + bw[0] + ' and takes about ' + bw[1] + ' days. Both include two rounds of changes.';
    const sell = ts >= 3 && seo ? ' Many customers add the SEO Audit for ' + String(seo[0]).split(' / ')[0] + ' so people can find the site.' : ts >= 2 ? ' I can also tell you about add-ons if you like.' : '';
    const close = tf >= 3 ? ' Want me to set one up for you?' : ' Would you like me to start an order?';
    const maxHits = Math.max(1, ...R.map((r) => r[8] || 0));
    const calls = data.calls || 0;
    const passed = (s.results || []).filter((t) => t[1]).length;
    return {
      liveText: data.status || 'Answering calls now', liveDot: DOT[data.tone] || DOT.ok,
      flowHead: calls ? 'From ' + calls + ' call' + (calls === 1 ? '' : 's') + ' in 14 days. Click a step to see where callers leave.' : 'No calls in the last 14 days yet. The steps fill in as Fin answers calls.',
      handedText: 'Last 14 days: ' + (data.handed || 0) + ' hand-over' + (data.handed === 1 ? '' : 's'),
      flow: F.map(([l, n, sec], i) => { const on = i === fi; const prev = i ? F[i - 1][1] : n; const low = i && prev && n / prev < 0.7;
        return { l, icon: ICONS[i] || ICONS[0], sub: n + ' call' + (n === 1 ? '' : 's') + (sec === null || sec === undefined ? '' : ' · ' + sec + ' s'), on: String(on), pick: () => this.setState({ fstep: i }),
          keepText: i ? (prev ? Math.round(n / prev * 100) + '% stay' : 'no calls') : 'start', keep: 'height:20px;padding:0 7px;border-radius:999px;font-size:11px;font-weight:700;line-height:20px;background:' + (low ? '#FBEDE9' : '#EEF3E8') + ';color:' + (low ? '#9E2F1F' : '#3F4B30'),
          node: 'position:relative;z-index:1;width:56px;height:56px;box-sizing:border-box;border-radius:18px;display:flex;align-items:center;justify-content:center;transition:all .25s cubic-bezier(.2,.8,.2,1);animation:agNode .5s cubic-bezier(.2,.8,.2,1) ' + (i * 80) + 'ms both;transform:scale(' + (on ? 1.08 : 1) + ');background:' + (on ? '#141413' : '#FFFFFF') + ';color:' + (on ? '#F1B49C' : '#5E5D59') + ';border:2px solid ' + (on ? '#141413' : '#E8E6DC') + ';box-shadow:' + (on ? '0 12px 24px rgba(20,20,19,.18)' : 'none') }; }),
      flowDot: 'position:absolute;top:22px;width:12px;height:12px;margin-left:-6px;border-radius:50%;background:#D97757;box-shadow:0 0 0 4px rgba(217,119,87,.2);animation:agTravel 4.5s cubic-bezier(.65,0,.35,1) infinite',
      flowPct: F[fi] && F[0][1] ? Math.round(F[fi][1] / F[0][1] * 100) + '%' : '—', flowNote: F[fi] ? F[fi][0] + ': ' + F[fi][3] : '',
      traits: T3.map(([a, b, names], i) => ({ a, b, now: names[s.tr[i]], v: String(s.tr[i]), aria: a + ' to ' + b, set: (e) => { const t = this.state.tr.slice(); t[i] = +e.target.value; this.setState({ tr: t, pgen: this.state.pgen + 1 }); } })),
      langs: LANGS.map((l) => { const on = !!s.lang[l]; return { l, on: String(on),
        pick: () => {
          if (on && LANGS.filter((x) => this.state.lang[x]).length === 1) { toast(this, 'Fin needs at least one language.', true); return; }
          this.setState({ lang: Object.assign({}, this.state.lang, { [l]: !on }) });
        },
        style: 'height:30px;padding:0 12px;border-radius:999px;cursor:pointer;font-size:12px;font-weight:600;border:1px solid ' + (on ? '#141413' : '#E8E6DC') + ';background:' + (on ? '#141413' : '#FFFFFF') + ';color:' + (on ? '#FAF9F5' : '#5E5D59') }; }),
      persReply: open + core + sell + close,
      replyBox: 'align-self:flex-start;max-width:92%;display:flex;flex-direction:column;gap:4px;padding:12px 16px;border-radius:16px 16px 16px 4px;background:#1C1B19;color:#FAF9F5;animation:' + (s.pgen % 2 ? 'agReply' : 'agNode') + ' .35s cubic-bezier(.2,.8,.2,1) both',
      versionLine: 'Version ' + version + ' is live' + (data.draft ? '. Draft v' + (version + 1) + ' saved, not live yet.' : '. Changes go live after 26 test calls pass.'),
      saveDraft: () => this.saveDraft(),
      activate: startTest, testing,
      actLabel: testing ? 'Testing' : 'Test and activate v' + (version + 1),
      actStyle: 'min-height:44px;padding:0 18px;border:0;border-radius:12px;background:#B5532F;color:#FFFFFF;font-weight:600;cursor:pointer;' + (testing ? 'opacity:.7' : ''),
      showTest: testing || s.done || s.fail > 0,
      testBox: 'display:flex;flex-direction:column;gap:10px;padding:16px 18px;border-radius:18px;' + (s.fail ? 'background:#FBEDE6;border:1px solid #E7B7A8;color:#5E2416;animation:' + (s.fail % 2 ? 'dwShake' : 'dwShakeB') + ' .4s ease both' : s.done ? 'background:#EEF3E8;border:1px solid #C8D5B9;color:#3F4B30' : 'background:#FFFFFF;border:1px solid #E8E6DC'),
      testText: s.fail ? (s.failText || 'Can\'t activate: the greeting must say Fin is automated and that the call is recorded.') : s.done ? 'All 26 test calls passed. Version ' + version + ' is live for new calls.' : 'Running test calls against the new settings',
      testCount: s.fail ? (s.results ? passed + ' / ' + s.results.length : '') : Math.max(0, Math.min(26, s.test)) + ' / 26',
      ticks: Array.from({ length: 26 }, (_, i) => { const r = s.results && s.results[i];
        const bg = r ? (r[1] ? '#5A6B44' : '#B5532F') : s.fail ? '#E7B7A8' : i < s.test ? '#5A6B44' : '#EFEDE6';
        return 'height:10px;border-radius:3px;background:' + bg + ';' + (i < s.test ? 'animation:dwPop .3s ease both' : ''); }),
      avatar: Array.from({ length: 5 }, (_, k) => 'width:6px;height:38px;border-radius:3px;background:' + (k % 2 ? '#F1B49C' : '#D97757') + ';transform-origin:center;' + (speaking ? 'animation:dwWave ' + (0.5 + k * 0.12) + 's ease-in-out ' + (k * 0.08) + 's infinite' : 'transform:scaleY(.3)')),
      voices: V.map(([n, d], i) => ({ n, d, on: String(i === s.voice), pick: () => this.setState({ voice: i }),
        style: 'display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:12px;border-radius:14px;cursor:pointer;text-align:left;' + (i === s.voice ? 'background:#FAF9F5;color:#141413;border:1.5px solid #FAF9F5' : 'background:transparent;color:#FAF9F5;border:1.5px solid #3A3934') })),
      speed: String(s.speed), speedText: (s.speed / 100).toFixed(2) + '×', setSpeed: (e) => this.setState({ speed: Number(e.target.value) }),
      sample: () => this.sample(),
      sampleLabel: speaking ? 'Playing ' + V[s.voice][0].toLowerCase() + ' voice' : 'Play the greeting',
      speaking, spoken: s.sp < 0 ? 'Press play to hear the greeting in the chosen voice.' : s.greet.slice(0, s.sp),
      wave: Array.from({ length: 36 }, (_, i) => 'flex:1;height:100%;border-radius:2px;transform-origin:center;transform:scaleY(.12);background:' + (i % 5 === 0 ? '#F1B49C' : '#D97757') + ';' + (speaking ? 'animation:dwWave ' + ((0.45 + ((i * 37) % 50) / 100) * (100 / s.speed) * (s.voice === 2 ? 1.3 : s.voice === 1 ? 0.8 : 1)).toFixed(2) + 's ease-in-out ' + (((i * 17) % 60) / 100) + 's infinite' : 'opacity:.4')),
      greet: s.greet, setGreet: (e) => this.setState({ greet: e.target.value }), greetCount: s.greet.length + ' / 220 characters',
      checks: [[auto, 'Says Fin is automated'], [rec, 'Says the call is recorded'], [short, 'Under 15 seconds to say']].map(([b, t]) => ({ t, icon: b ? 'M20 6 9 17l-5-5' : 'M6 6l12 12M18 6 6 18',
        style: 'display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 11px;border-radius:999px;font-size:13px;font-weight:500;transition:background-color .3s,color .3s;' + (b ? 'background:#EEF3E8;color:#3F4B30' : 'background:#FBEDE6;color:#9E2F1F') })),
      rules: R.map((r) => { const v = val(r); const set = (nv) => this.setState((st) => ({ vals: Object.assign({}, st.vals, { [r[0]]: Math.round(Math.min(r[5], Math.max(r[4], nv)) * 100) / 100 }) }));
        const hits = r[8] || 0;
        return { code: r[0], name: r[1], hint: r[2], locked: r[3] === null, toggleOnly: r[3] === 'topics', editable: typeof r[3] === 'number', val: typeof r[3] === 'number' ? fmt(r, v) : '',
          hits: hits + (hits === 1 ? ' time' : ' times'),
          bar: 'display:block;height:100%;border-radius:8px;background:' + (hits ? '#D97757' : 'transparent') + ';width:' + (hits / maxHits * 100) + '%;transform-origin:left;animation:dwGrowX .8s cubic-bezier(.2,.8,.2,1) both',
          codeStyle: 'display:inline-flex;align-items:center;justify-content:center;height:30px;border-radius:9px;font-family:\'JetBrains Mono\',monospace;font-size:13px;font-weight:500;' + (r[3] === null ? 'background:#1C1B19;color:#F1B49C' : 'background:#F3F1EA;color:#141413'),
          valStyle: 'min-width:82px;text-align:center;font-family:\'JetBrains Mono\',monospace;font-size:13px;' + (s.vals[r[0]] !== undefined && s.vals[r[0]] !== r[3] ? 'color:#B5532F;font-weight:600' : ''),
          dec: () => set(v - r[6]), inc: () => set(v + r[6]), decLabel: 'Lower ' + r[1], incLabel: 'Raise ' + r[1] }; }),
      versions: VH.map(([n, note, by], i) => ({ n: String(n), note, by,
        row: 'display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid #EFEDE6;' + (i === 0 && s.done ? 'animation:dwUp .4s ease both' : ''),
        badge: 'display:inline-flex;align-items:center;justify-content:center;min-width:40px;height:26px;border-radius:8px;font-family:\'JetBrains Mono\',monospace;font-size:12px;' + (i === 0 ? 'background:#5A6B44;color:#FFFFFF' : 'background:#F3F1EA;color:#5E5D59') }))
    };
  }
}

const CSS = "body{margin:0;background:#F6F4EE}\n.dw a{color:#B5532F}.dw a:hover{color:#9A4426}\n.dw button,.dw textarea,.dw input{font:inherit}\n.dw :focus-visible{outline:3px solid #B5532F;outline-offset:2px;border-radius:6px}\n.dw textarea:focus{outline:none;border-color:#141413!important;box-shadow:0 0 0 4px rgba(217,119,87,.22)}\n@keyframes dwUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}\n@keyframes dwWave{0%,100%{transform:scaleY(.15)}50%{transform:scaleY(1)}}\n@keyframes dwBlink{50%{opacity:0}}\n@keyframes dwGrowX{from{transform:scaleX(0)}to{transform:scaleX(1)}}\n@keyframes dwPop{0%{transform:scale(.6);opacity:0}60%{transform:scale(1.15);opacity:1}100%{transform:scale(1)}}\n@keyframes dwShake{0%,100%{transform:none}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}\n@keyframes dwShakeB{0%,100%{transform:none}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}\n.dw main>section,.dw main>div>section{animation:dwUp .55s cubic-bezier(.2,.8,.2,1) both}\n.dw .tr{transition:background-color .15s}.dw .tr:hover{background:#FBF8F3}\n.dw .st{transition:background-color .2s,transform .15s}.dw .st:hover{background:#F3F1EA}.dw .st:active{transform:scale(.92)}\n.dw .vc{transition:background-color .2s,border-color .2s,transform .2s}.dw .vc:hover{transform:translateY(-2px)}\n.dw input[type=range]{accent-color:#D97757;width:100%}\n@keyframes agTravel{0%{left:6%}100%{left:94%}}\n@keyframes agReply{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}\n@keyframes agNode{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:none}}\n@media (prefers-reduced-motion: reduce){.dw *{animation:none!important;transition:none!important}}";

export default class DashAgent extends Component {
  render() {
    const __dc = this.renderVals() || {};
    return (<>
      <DcStyle css={CSS} />
      <div className="dw" style={{ display: "flex", flexWrap: "wrap", alignItems: "stretch", background: "#F6F4EE", color: "#141413", fontFamily: "Inter, Arial, sans-serif", minHeight: "100vh" }}><div style={{ flex: "0 0 240px", background: "#1C1B19" }}><DashNav active="agent" /></div><div style={{ flex: "999 1 560px", minWidth: "0" }}><DashTop crumb="Agent" /><main style={{ padding: "28px", maxWidth: "1240px", display: "flex", flexDirection: "column", gap: "18px" }}><section style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "12px" }}><div style={{ marginRight: "auto" }}><h1 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "34px", lineHeight: "40px" }}>Fin, the phone agent</h1><p style={{ margin: "4px 0 0", fontSize: "14px", color: "#5E5D59" }}>{dcInterp(__dc.versionLine)}</p></div><button type="button" onClick={__dc.saveDraft} style={{ minHeight: "44px", padding: "0 16px", borderRadius: "12px", border: "1px solid #D1CFC5", background: "#FFFFFF", fontWeight: "500", cursor: "pointer" }}>Save draft</button><button type="button" onClick={__dc.activate} disabled={__dc.testing} style={dcStyle(__dc.actStyle)}>{dcInterp(__dc.actLabel)}</button></section>{(__dc.showTest) ? (<><section role="status" style={dcStyle(__dc.testBox)}><div style={{ display: "flex", justifyContent: "space-between", gap: "12px", fontSize: "14px", fontWeight: "500" }}><span>{dcInterp(__dc.testText)}</span><span style={{ fontFamily: "'JetBrains Mono', monospace" }}>{dcInterp(__dc.testCount)}</span></div><div style={{ display: "grid", gridTemplateColumns: "repeat(26, 1fr)", gap: "3px" }}>{dcList(__dc.ticks).map((t, $index) => (<React.Fragment key={$index}><span style={dcStyle(t)} /></React.Fragment>))}</div></section></>) : null}<div style={{ display: "flex", flexWrap: "wrap", gap: "18px", alignItems: "flex-start" }}><section style={{ flex: "1 1 380px", background: "#1C1B19", color: "#FAF9F5", borderRadius: "24px", padding: "24px", display: "flex", flexDirection: "column", gap: "18px" }}><div style={{ display: "flex", alignItems: "center", gap: "16px" }}><span style={{ position: "relative", width: "76px", height: "76px", borderRadius: "24px", background: "#2A2925", display: "flex", alignItems: "center", justifyContent: "center", gap: "4px" }} aria-hidden="true">{dcList(__dc.avatar).map((b, $index) => (<React.Fragment key={$index}><span style={dcStyle(b)} /></React.Fragment>))}</span><div style={{ flex: "1" }}><div style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "26px" }}>Fin</div><div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", color: "#C9C7BE" }}><span style={{ width: "8px", height: "8px", borderRadius: "50%", background: __dc.liveDot }} />{dcText(__dc.liveText)}</div></div></div><fieldset style={{ border: "0", margin: "0", padding: "0", display: "flex", flexDirection: "column", gap: "10px" }}><legend style={{ fontSize: "13px", fontWeight: "600", color: "#C9C7BE", marginBottom: "10px", padding: "0" }}>Voice</legend><div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px" }}>{dcList(__dc.voices).map((v, $index) => (<React.Fragment key={$index}><button type="button" className="vc" aria-pressed={v?.on} onClick={v?.pick} style={dcStyle(v?.style)}><span style={{ fontWeight: "600", fontSize: "14px" }}>{dcInterp(v?.n)}</span><span style={{ fontSize: "12px", opacity: ".75" }}>{dcInterp(v?.d)}</span></button></React.Fragment>))}</div></fieldset><label style={{ display: "flex", flexDirection: "column", gap: "8px" }}><span style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", color: "#C9C7BE" }}><span style={{ fontWeight: "600" }}>Speaking speed</span><span style={{ fontFamily: "'JetBrains Mono', monospace", color: "#FAF9F5" }}>{dcInterp(__dc.speedText)}</span></span><input type="range" min="80" max="120" step="5" value={__dc.speed} onChange={__dc.setSpeed} /></label><button type="button" onClick={__dc.sample} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "10px", minHeight: "48px", border: "0", borderRadius: "14px", background: "#D97757", color: "#1C1B19", fontWeight: "600", cursor: "pointer" }}><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5v14l12-7z" /></svg>{dcInterp(__dc.sampleLabel)}</button><div aria-live="polite" style={{ minHeight: "104px", padding: "14px", borderRadius: "16px", background: "#2A2925", display: "flex", flexDirection: "column", gap: "10px" }}><div aria-hidden="true" style={{ display: "flex", alignItems: "center", gap: "3px", height: "30px" }}>{dcList(__dc.wave).map((b, $index) => (<React.Fragment key={$index}><span style={dcStyle(b)} /></React.Fragment>))}</div><div style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "15px", lineHeight: "23px", color: "#F3F1EA" }}>{dcInterp(__dc.spoken)}{(__dc.speaking) ? (<><span style={{ display: "inline-block", width: "2px", height: "15px", marginLeft: "2px", verticalAlign: "-2px", background: "#F1B49C", animation: "dwBlink .8s steps(1) infinite" }} /></>) : null}</div></div></section><section style={{ flex: "2 1 520px", background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "24px", padding: "24px", display: "flex", flexDirection: "column", gap: "12px" }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "12px" }}><label htmlFor="greet" style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "22px" }}>Greeting</label><span style={{ fontSize: "12px", color: "#5E5D59", fontVariantNumeric: "tabular-nums" }}>{dcInterp(__dc.greetCount)}</span></div><textarea id="greet" rows="4" onChange={__dc.setGreet} style={{ width: "100%", boxSizing: "border-box", padding: "14px", border: "1.5px solid #D1CFC5", borderRadius: "14px", background: "#FAF9F5", fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "17px", lineHeight: "26px", resize: "vertical" }} value={__dc.greet} /><div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>{dcList(__dc.checks).map((c, $index) => (<React.Fragment key={$index}><span style={dcStyle(c?.style)}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={c?.icon} /></svg>{dcInterp(c?.t)}</span></React.Fragment>))}</div><p style={{ margin: "0", fontSize: "13px", color: "#5E5D59" }}>Fin can't go live unless the greeting says it is automated and that the call is recorded.</p></section></div><section aria-labelledby="flow-t" style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "24px", padding: "20px 22px", display: "flex", flexDirection: "column", gap: "16px" }}><div style={{ display: "flex", alignItems: "baseline", gap: "12px" }}><h2 id="flow-t" style={{ margin: "0 auto 0 0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "22px" }}>How a call flows</h2><span style={{ fontSize: "13px", color: "#5E5D59" }}>{dcText(__dc.flowHead)}</span></div><div style={{ position: "relative", display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: "14px" }}><span aria-hidden="true" style={{ position: "absolute", left: "6%", right: "6%", top: "27px", height: "2px", background: "repeating-linear-gradient(90deg, #E8E6DC 0 6px, transparent 6px 12px)" }} /><span aria-hidden="true" style={dcStyle(__dc.flowDot)} />{dcList(__dc.flow).map((fl, $index) => (<React.Fragment key={$index}><button type="button" onClick={fl?.pick} aria-pressed={fl?.on} style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", padding: "0", border: "0", background: "none", cursor: "pointer", color: "#141413" }}><span style={dcStyle(fl?.node)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={fl?.icon} /></svg></span><span style={{ fontSize: "13px", fontWeight: "600", textAlign: "center" }}>{dcInterp(fl?.l)}</span><span style={{ fontSize: "11px", color: "#6F6E68", textAlign: "center" }}>{dcInterp(fl?.sub)}</span><span style={dcStyle(fl?.keep)}>{dcInterp(fl?.keepText)}</span></button></React.Fragment>))}</div><div style={{ display: "flex", alignItems: "center", gap: "14px", padding: "14px 16px", borderRadius: "16px", background: "#FAF9F5" }}><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "30px", fontVariantNumeric: "tabular-nums", color: "#B5532F" }}>{dcInterp(__dc.flowPct)}</span><span style={{ flex: "1", fontSize: "13px", lineHeight: "20px", color: "#3D3D3A" }}>{dcInterp(__dc.flowNote)}</span></div></section><section aria-labelledby="pers-t" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: "18px" }}><div style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "24px", padding: "20px 22px", display: "flex", flexDirection: "column", gap: "16px" }}><h2 id="pers-t" style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "22px" }}>Personality</h2>{dcList(__dc.traits).map((tr, $index) => (<React.Fragment key={$index}><label style={{ display: "flex", flexDirection: "column", gap: "6px" }}><span style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", color: "#6F6E68" }}><span>{dcInterp(tr?.a)}</span><b style={{ fontWeight: "600", color: "#141413" }}>{dcInterp(tr?.now)}</b><span>{dcInterp(tr?.b)}</span></span><input type="range" min="0" max="4" step="1" value={tr?.v} onChange={tr?.set} aria-label={tr?.aria} /></label></React.Fragment>))}<div style={{ display: "flex", flexWrap: "wrap", gap: "6px", paddingTop: "6px", borderTop: "1px solid #EFEDE6" }}><span style={{ fontSize: "12px", fontWeight: "600", color: "#6F6E68", alignSelf: "center", marginRight: "4px" }}>Speaks</span>{dcList(__dc.langs).map((lg, $index) => (<React.Fragment key={$index}><button type="button" onClick={lg?.pick} aria-pressed={lg?.on} style={dcStyle(lg?.style)}>{dcInterp(lg?.l)}</button></React.Fragment>))}</div></div><div style={{ background: "#FAF8F3", border: "1px solid #E8E6DC", borderRadius: "24px", padding: "20px 22px", display: "flex", flexDirection: "column", gap: "12px" }}><span style={{ fontSize: "12px", fontWeight: "700", color: "#8B897F" }}>A caller asks "How much is a website?"</span><div style={{ alignSelf: "flex-end", maxWidth: "80%", padding: "10px 14px", borderRadius: "16px 16px 4px 16px", background: "#E4EEF7", fontSize: "14px", lineHeight: "21px", color: "#1E3A55" }}>How much is a website?</div><div style={dcStyle(__dc.replyBox)}><span style={{ fontSize: "11px", fontWeight: "700", color: "#F1B49C" }}>Fin</span><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "16px", lineHeight: "25px" }}>{dcInterp(__dc.persReply)}</span></div><span style={{ fontSize: "12px", color: "#6F6E68", marginTop: "auto" }}>Fin's reply changes as you move the sliders. Prices always come from the catalogue.</span></div></section><section style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "24px", overflow: "hidden" }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "12px", padding: "18px 22px", borderBottom: "1px solid #EFEDE6" }}><h2 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "22px" }}>When Fin hands over to a person</h2><span style={{ fontSize: "13px", color: "#5E5D59" }}>{dcText(__dc.handedText)}</span></div>{dcList(__dc.rules).map((r, $index) => (<React.Fragment key={$index}><div className="tr" style={{ display: "grid", gridTemplateColumns: "56px 1.6fr 1fr 190px", gap: "16px", alignItems: "center", padding: "14px 22px", borderBottom: "1px solid #EFEDE6" }}><span style={dcStyle(r?.codeStyle)}>{dcInterp(r?.code)}</span><span style={{ display: "flex", flexDirection: "column", gap: "3px" }}><span style={{ fontWeight: "600", fontSize: "15px" }}>{dcInterp(r?.name)}</span><span style={{ fontSize: "13px", lineHeight: "19px", color: "#5E5D59" }}>{dcInterp(r?.hint)}</span></span><span style={{ display: "flex", alignItems: "center", gap: "10px" }}><span style={{ flex: "1", height: "8px", borderRadius: "8px", background: "#F3F1EA", overflow: "hidden" }}><span style={dcStyle(r?.bar)} /></span><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "12px", color: "#5E5D59", width: "54px" }}>{dcInterp(r?.hits)}</span></span><span style={{ display: "flex", justifyContent: "flex-end" }}>{(r?.locked) ? (<><span style={{ display: "inline-flex", alignItems: "center", gap: "6px", height: "34px", padding: "0 12px", borderRadius: "10px", background: "#EEF3E8", color: "#3F4B30", fontSize: "13px", fontWeight: "500" }}><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>Always on</span></>) : null}{(r?.toggleOnly) ? (<><span style={{ display: "inline-flex", alignItems: "center", gap: "6px", height: "34px", padding: "0 12px", borderRadius: "10px", background: "#F3F1EA", fontSize: "13px", fontWeight: "500" }}>8 topics, first mention</span></>) : null}{(r?.editable) ? (<><span style={{ display: "inline-flex", alignItems: "center", border: "1px solid #D1CFC5", borderRadius: "12px", overflow: "hidden" }}><button type="button" className="st" onClick={r?.dec} aria-label={r?.decLabel} style={{ width: "38px", height: "38px", border: "0", background: "#FFFFFF", cursor: "pointer", fontSize: "18px" }}>−</button><span style={dcStyle(r?.valStyle)}>{dcInterp(r?.val)}</span><button type="button" className="st" onClick={r?.inc} aria-label={r?.incLabel} style={{ width: "38px", height: "38px", border: "0", background: "#FFFFFF", cursor: "pointer", fontSize: "18px" }}>+</button></span></>) : null}</span></div></React.Fragment>))}</section><section style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "24px", padding: "20px 22px", display: "flex", flexDirection: "column", gap: "6px" }}><h2 style={{ margin: "0 0 8px", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "22px" }}>Version history</h2>{dcList(__dc.versions).map((v, $index) => (<React.Fragment key={$index}><div style={dcStyle(v?.row)}><span style={dcStyle(v?.badge)}>{"v"}{dcInterp(v?.n)}</span><span style={{ flex: "1", fontSize: "14px" }}>{dcInterp(v?.note)}</span><span style={{ fontSize: "13px", color: "#5E5D59" }}>{dcInterp(v?.by)}</span></div></React.Fragment>))}</section></main></div></div>
    </>);
  }
}
DashAgent.displayName = "DashAgent";
DashAgent.designTitle = "Dashboard: Agent settings";
DashAgent.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600&family=JetBrains+Mono:wght@500&display=swap"];
