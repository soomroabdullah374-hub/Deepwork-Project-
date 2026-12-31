'use client';
/* eslint-disable */
// Generated from the DeepWork design file DashKnowledge.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcStyle, dcDir, dcInterp, dcList, dcStyle, dcText } from '../lib/dc';
import { api, attachData, toast } from '../lib/client';
import DashNav from './DashNav';
import DashTop from './DashTop';
import Logo from './Logo';

export const DESIGN_PROPS = {"$preview":{"width":1440,"height":1580}};

// ---- logic (from the design) ----
const HANDOVER = "I don't have that in front of me. I can pass you to a team member, or record it as a custom request.";
const FILE_TYPES = /\.(pdf|docx|txt|md|csv)$/i;
const MAX_BYTES = 10 * 1024 * 1024;

function guessKind(name) {
  const n = String(name || '').toLowerCase();
  return /polic|terms|refund|payment|contract/.test(n) ? 'Policy' : /faq/.test(n) ? 'FAQ' : /company|about|profile|team/.test(n) ? 'Company' : 'Other';
}
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'the team';
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

class Component extends DCLogic {
  constructor(p) {
    super(p);
    // The design's three sample questions. Each one is asked for real.
    this.Q = ['Do you do revisions?', "What's your refund policy?", 'Do you build Flutter apps?'];
    this.state = { cur: 0, phase: 'search', ch: 0, draft: '', custom: null, res: null, testErr: '', thr: null, decided: null,
      up: 0, upPct: 0, upName: '', upDoc: null, gaps: {}, gapText: {} };
    this.tm = [];
    this.seq = 0;
    this.fileRef = React.createRef();
  }
  componentDidMount() {
    attachData(this, 'knowledge');
    this.poll(30000);
    this.run(0);
  }
  componentWillUnmount() {
    this.stopData();
    this.tm.forEach(clearTimeout); clearInterval(this.ty); clearInterval(this.ui); clearTimeout(this.thrT); clearTimeout(this.upT);
    if (this.xhr) this.xhr.abort();
  }
  data() { return this.state.api || this.props.data || {}; }
  owner() { return (((this.data().nav || {}).user || {}).role) === 'Owner'; }

  // ---- the test panel: ask the API, then show the passages and type out the answer
  run(i, custom) {
    const question = custom || this.Q[i];
    this.tm.forEach(clearTimeout); this.tm = []; clearInterval(this.ty);
    const seq = ++this.seq;
    const started = Date.now();
    this.setState({ cur: i, custom: custom || null, phase: 'search', ch: 0, res: null, testErr: '' });
    api('POST', '/knowledge/test', { question }).then((res) => {
      if (seq !== this.seq || this.__gone) return;
      const wait = Math.max(0, 900 - (Date.now() - started));
      this.tm.push(setTimeout(() => this.setState({ phase: 'hits', res }), wait));
      this.tm.push(setTimeout(() => this.type(), wait + 1000));
    }).catch((e) => {
      if (seq !== this.seq || this.__gone) return;
      this.setState({ phase: 'error', testErr: e.message || 'The test did not run. Try again.' });
      this.type();
    });
  }
  type() {
    clearInterval(this.ty);
    this.setState({ phase: this.state.phase === 'error' ? 'error' : 'answer', ch: 0 });
    this.ty = setInterval(() => {
      const st = this.state;
      if (st.ch >= (this.textLen || 0)) { clearInterval(this.ty); this.setState({ ch: 9999 }); } else this.setState({ ch: st.ch + 3 });
    }, 30);
  }

  // ---- documents waiting for approval
  decide(p, ok) {
    if (!p) return;
    this.setState({ decided: { id: p.id, title: p.title, ok } });
    api('POST', '/knowledge/docs/' + p.id + (ok ? '/approve' : '/reject')).then(() => this.reload()).catch((e) => {
      this.setState({ decided: null });
      toast(this, e.message, true);
    });
  }

  // ---- uploads: pick a file or drop one on the box
  pick() {
    if (this.state.up === 1) return;
    if (this.fileRef.current) this.fileRef.current.click();
  }
  send(file) {
    if (!file || this.state.up === 1) return;
    if (!FILE_TYPES.test(file.name)) { toast(this, 'Upload a PDF, Word (.docx), text or Markdown file.', true); return; }
    if (file.size > MAX_BYTES) { toast(this, 'That file is over 10 MB. Save the text part as a smaller file and try again.', true); return; }
    const fd = new FormData();
    fd.append('file', file);
    const xhr = new XMLHttpRequest();
    this.xhr = xhr;
    const started = Date.now();
    this.setState({ up: 1, upPct: 0, upName: file.name, upDoc: null });
    const fail = (msg) => {
      clearInterval(this.ui); this.xhr = null;
      if (this.__gone) return;
      this.setState({ up: 0, upPct: 0 });
      toast(this, msg, true);
    };
    // sending is the first 70%; reading and splitting the file on the server is the rest
    xhr.upload.onprogress = (ev) => { if (ev.lengthComputable) this.setState({ upPct: Math.round(ev.loaded / ev.total * 70) }); };
    xhr.upload.onload = () => {
      clearInterval(this.ui);
      this.ui = setInterval(() => { const p = this.state.upPct; if (p < 95) this.setState({ upPct: Math.max(p, 70) + 1 }); }, 120);
    };
    xhr.onerror = () => fail('No connection. Check your internet and try again.');
    xhr.onload = () => {
      let body = {};
      try { body = JSON.parse(xhr.responseText || '{}'); } catch (e) { body = {}; }
      if (xhr.status === 401) { window.location.href = '/login?expired=1&next=' + encodeURIComponent(window.location.pathname); return; }
      if (xhr.status < 200 || xhr.status >= 300) {
        fail(typeof body.detail === 'string' ? body.detail : 'The upload did not work. Try again.');
        return;
      }
      // keep the progress on screen for a moment, even for a small file
      this.upT = setTimeout(() => {
        clearInterval(this.ui); this.xhr = null;
        if (this.__gone) return;
        this.setState({ up: 2, upPct: 100, upDoc: body });
        this.reload();
      }, Math.max(0, 1400 - (Date.now() - started)));
    };
    xhr.open('POST', '/api/backend/knowledge/upload');
    xhr.setRequestHeader('X-Requested-With', 'deepwork');
    xhr.send(fd);
  }

  // ---- questions Fin could not answer
  saveGap(id, text) {
    const answer = String(text || '').trim();
    if (answer.length < 5) { toast(this, 'Write the answer first, the way you would say it on the phone.', true); return; }
    this.setState((st) => ({ gaps: Object.assign({}, st.gaps, { [id]: 'saving' }) }));
    api('POST', '/knowledge/gaps/' + id + '/answer', { answer }).then(() => {
      this.setState((st) => ({ gaps: Object.assign({}, st.gaps, { [id]: 'done' }) }));
      toast(this, 'Saved. Fin uses this answer from the next question on.');
      this.reload();
    }).catch((e) => {
      this.setState((st) => ({ gaps: Object.assign({}, st.gaps, { [id]: 'open' }) }));
      toast(this, e.message, true);
    });
  }

  // ---- the hand-over threshold: saved a moment after the slider stops
  setThr(v) {
    this.setState({ thr: v });
    clearTimeout(this.thrT);
    this.thrT = setTimeout(() => {
      api('PUT', '/knowledge/threshold', { value: v / 100 }).then(() => {
        toast(this, 'Saved. Fin now hands over below a match of ' + (v / 100).toFixed(2) + '.');
        return this.reload();
      }).then(() => this.setState({ thr: null })).catch((e) => {
        this.setState({ thr: null });
        toast(this, e.message, true);
      });
    }, 700);
  }

  renderVals() {
    const s = this.state;
    const data = this.data();
    const owner = this.owner();
    const me = ((data.nav || {}).user || {}).name || '';
    const T = { Live: ['#EEF3E8', '#3F4B30'], 'Needs approval': ['#FBF3DF', '#7A5C0E'], Indexing: ['#E4EEF7', '#38668F'], Archived: ['#EFEDE6', '#5E5D59'], Rejected: ['#FBEDE6', '#9E2F1F'] };
    // [title, kind, parts, when, status, id, uploaded by]
    const D = (data.D || []).map((r) => r.slice());
    if (s.up === 1) D.unshift([s.upName, guessKind(s.upName), '…', 'Just now', 'Indexing', 0, me]);
    const liveCount = D.filter((x) => x[4] === 'Live').length;
    const thrInt = s.thr != null ? s.thr : Math.round((data.threshold != null ? data.threshold : 0.35) * 100);
    const thr = thrInt / 100;

    // the test panel
    const res = s.res;
    const hitsRaw = (res && res.hits) || [];
    const top = hitsRaw.length ? hitsRaw[0][1] : 0;
    const failed = s.phase === 'error';
    const hand = !failed && !!res && ((res.kb && top < thr) || res.unknown);
    const text = failed ? s.testErr : hand ? (res.handover || HANDOVER) : ((res && res.answer) || '');
    this.textLen = text.length;
    const src = res && res.source && res.source !== 'none' ? res.source : '';
    const ansLabel = failed ? 'The test did not run'
      : !res ? ''
      : res.unknown ? 'Fin does not know this: it hands over (E5)'
      : hand ? 'Below your threshold: Fin hands over (E5)'
      : res.kb ? 'Fin would answer, match ' + top.toFixed(2)
      : src ? 'Fin would answer from the ' + (src === 'Price list' ? 'price list' : src)
      : 'Fin would answer';
    const warn = failed || hand;
    const qbase = 'min-height:34px;padding:0 12px;border-radius:999px;font-size:13px;font-weight:500;cursor:pointer;';

    // questions Fin could not answer: [question, times asked, note, suggestion, id, status]
    const gs = s.gaps || {};
    const GAPS = (data.GAPS || []).map(([q, n, sub, suggest, id, status]) => ({ q, n, sub, suggest, id, st: status === 'answered' ? 'done' : gs[id] }));
    const left = GAPS.filter((g) => g.st !== 'done').length;

    // how well recent questions match, by topic: [topic, % matched or null, questions]
    const TOP = data.TOP || [];
    const DIST = data.DIST || [];
    const most = Math.max(1, ...DIST);
    const below = DIST.reduce((a, v, i) => a + (20 + i * 4 < thrInt ? v : 0), 0);
    const asked = data.questions || 0;
    const cov = data.coverage;

    const pend = data.pending;
    const d = s.decided;
    const showPending = !!pend && !(d && d.id === pend.id);
    const by = pend ? (pend.by === me ? 'you' : firstName(pend.by)) : '';
    const upDoc = s.upDoc || {};
    const upTitle = upDoc.title || s.upName;
    return {
      covAll: cov == null ? '—' : cov + '%', gapsLeft: left ? left + ' left to answer' : 'Nothing waiting',
      topics: TOP.map(([l, pct, n], i) => {
        const none = pct == null;
        const good = none ? '#8B897F' : pct >= 85 ? '#3F4B30' : pct >= 60 ? '#7A5C0E' : '#9E2F1F';
        const low = !none && pct < 60;
        return { l, pct: none ? '—' : pct + '%', sub: n ? plural(n, 'question', 'questions') : 'No questions yet',
          pctStyle: 'font-size:12px;font-weight:700;font-variant-numeric:tabular-nums;color:' + good,
          box: 'display:flex;flex-direction:column;gap:6px;padding:12px;border-radius:12px;background:' + (low ? '#FDF6F2' : '#FAF9F5') + ';border:1px solid ' + (low ? '#F0D6CC' : '#EFEDE6'),
          bar: 'display:block;height:100%;border-radius:3px;transform-origin:left;transition:width .6s cubic-bezier(.2,.8,.2,1);animation:kbFill .9s cubic-bezier(.2,.8,.2,1) ' + (0.2 + i * 0.07) + 's both;width:' + (none ? 0 : pct) + '%;background:' + (none ? '#D1CFC5' : pct >= 85 ? '#788C5D' : pct >= 60 ? '#C99A2E' : '#C2412D') };
      }),
      gaps: GAPS.map(({ q, n, sub, suggest, id, st }) => {
        const open = st === 'open' || st === 'saving';
        const done = st === 'done';
        const value = s.gapText[id] != null ? s.gapText[id] : (suggest || '');
        return { q, n: String(n), sub, suggest, text: value, todo: !done, done, open, openStr: String(open), btn: open ? 'Close' : 'Write answer',
          hint: suggest ? 'Fin suggested a starting point. Edit it, then save.' : 'Write the answer, then save.',
          saving: st === 'saving', saveLabel: st === 'saving' ? 'Saving…' : 'Save answer',
          edit: () => this.setState((x) => ({ gaps: Object.assign({}, x.gaps, { [id]: open ? null : 'open' }) })),
          type: (e) => { const v = e.target.value; this.setState((x) => ({ gapText: Object.assign({}, x.gapText, { [id]: v }) })); },
          save: () => this.saveGap(id, value),
          wrap: 'padding:14px 20px;border-bottom:1px solid #EFEDE6;transition:background-color .3s;background:' + (done ? '#F6F9F2' : open ? '#FCFBF8' : '#FFFFFF'),
          count: 'min-width:34px;height:28px;padding:0 6px;box-sizing:border-box;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;font-variant-numeric:tabular-nums;background:' + (done ? '#EEF3E8' : '#FBEDE9') + ';color:' + (done ? '#3F4B30' : '#9E2F1F') };
      }),
      dist: DIST.map((v, i) => 'flex:1;border-radius:2px 2px 0 0;transition:background-color .2s;height:' + (v / most * 100).toFixed(0) + '%;background:' + (20 + i * 4 < thrInt ? '#E0634F' : '#5E5D59')),
      thrLine: 'position:absolute;top:-4px;bottom:0;width:2px;border-radius:2px;background:#F1B49C;transition:left .15s;left:' + ((thrInt - 20) / 80 * 100).toFixed(1) + '%',
      distNote: asked ? 'Of the last ' + plural(asked, 'question', 'questions') + ', Fin would hand over ' + below + '.' : 'No website questions yet. The chart fills in as visitors ask Fin.',
      pending: showPending, decided: !!d, canDecide: owner,
      pendName: pend ? pend.title : '',
      pendText: ' was uploaded by ' + by + (owner ? ' and needs your approval before Fin can use it.' : ' and needs the owner’s approval before Fin can use it.'),
      decidedText: d ? (d.ok ? 'Approved. Fin can now use ' + d.title + ' in answers.' : 'Rejected. ' + d.title + ' will not be used.') : '',
      approve: () => this.decide(pend, true), reject: () => this.decide(pend, false),
      docs: D.map(([name, type, n, when, status], i) => ({ name, type, n, when, status, indexing: status === 'Indexing',
        row: 'display:grid;grid-template-columns:1.8fr .8fr .6fr 1fr;gap:12px;align-items:center;padding:13px 18px;border-top:1px solid #EFEDE6;' + (i === 0 && s.up ? 'animation:dwSlide .5s cubic-bezier(.2,.8,.2,1) both' : ''),
        chip: 'display:inline-flex;align-self:flex-start;align-items:center;gap:6px;height:24px;padding:0 9px;border-radius:999px;font-size:12px;font-weight:500;background:' + (T[status] || T.Archived)[0] + ';color:' + (T[status] || T.Archived)[1],
        dot: 'width:6px;height:6px;border-radius:50%;background:' + (T[status] || T.Archived)[1],
        prog: 'display:block;height:100%;background:#38668F;transition:width .2s;width:' + s.upPct + '%' })),
      fileRef: this.fileRef,
      upload: () => this.pick(),
      picked: (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; this.send(f); },
      dragOver: (e) => { e.preventDefault(); },
      drop: (e) => { e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; this.send(f); },
      busyUp: s.up === 1,
      uploadLabel: s.up === 0 ? 'Add a document, or drop a file here'
        : s.up === 1 ? 'Reading and splitting into parts, ' + s.upPct + '%'
        : upDoc.status === 'Live' ? upTitle + ' is live' : upTitle + ' is waiting for approval',
      liveCount: String(liveCount),
      qs: this.Q.map((label, i) => ({ label, ask: () => this.run(i), style: qbase + (!s.custom && i === s.cur ? 'background:#FAF9F5;color:#141413;border:1px solid #FAF9F5' : 'background:transparent;color:#C9C7BE;border:1px solid #5E5D59') })),
      draft: s.draft, setDraft: (e) => this.setState({ draft: e.target.value }),
      askOwn: (e) => { e.preventDefault(); const t = s.draft.trim(); if (t.length < 2) return; this.run(-1, t); this.setState({ draft: '' }); },
      searching: s.phase === 'search', showHits: s.phase === 'hits' || s.phase === 'answer', showAnswer: s.phase === 'answer' || failed,
      hitsHead: hitsRaw.length ? 'Closest passages' + (res.asked ? ' for "' + res.asked + '"' : '') : 'No passage in the live documents matches this',
      hits: hitsRaw.map(([hsrc, sc, tx], i) => ({ src: hsrc, text: tx, score: sc.toFixed(2),
        wrap: 'display:flex;flex-direction:column;gap:6px;padding:12px;border-radius:14px;background:#2A2925;animation:dwSlide .45s cubic-bezier(.2,.8,.2,1) ' + (i * 150) + 'ms both',
        bar: 'display:block;height:100%;border-radius:4px;transform-origin:left;animation:dwGrowX .7s cubic-bezier(.2,.8,.2,1) ' + (200 + i * 150) + 'ms both;width:' + (sc * 100) + '%;background:' + (sc < thr ? '#D9A63A' : '#9AB07D') })),
      typed: text.slice(0, s.ch), typing: s.ch < text.length,
      ansLabel,
      ansTone: 'font-size:12px;font-weight:600;color:' + (warn ? '#E8C26A' : '#9AB07D'),
      ansBox: 'display:flex;flex-direction:column;gap:6px;padding:16px;border-radius:16px;animation:dwUp .4s ease both;' + (warn ? 'background:#3A2F18;border:1px solid #6B5320' : 'background:#24301C;border:1px solid #3F4B30'),
      thr: String(thrInt), thrText: thr.toFixed(2), thrLocked: !owner, setThr: (e) => this.setThr(Number(e.target.value))
    };
  }
}

const CSS = "body{margin:0;background:#F6F4EE}\n.dw a{color:#B5532F}.dw a:hover{color:#9A4426}\n.dw button,.dw input{font:inherit}\n.dw :focus-visible{outline:3px solid #B5532F;outline-offset:2px;border-radius:6px}\n.dw input:focus{outline:none;border-color:#141413!important;box-shadow:0 0 0 4px rgba(217,119,87,.22)}\n@keyframes dwUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}\n@keyframes dwSlide{from{opacity:0;transform:translateX(16px)}to{opacity:1;transform:none}}\n@keyframes dwGrowX{from{transform:scaleX(0)}to{transform:scaleX(1)}}\n@keyframes dwSpin{to{transform:rotate(360deg)}}\n@keyframes dwBlink{50%{opacity:0}}\n@keyframes dwMarch{to{background-position:40px 0}}\n@keyframes dwPulse{0%{box-shadow:0 0 0 0 rgba(217,166,58,.5)}100%{box-shadow:0 0 0 10px rgba(217,166,58,0)}}\n.dw main>section{animation:dwUp .55s cubic-bezier(.2,.8,.2,1) both}\n.dw .tr{transition:background-color .15s}.dw .tr:hover{background:#FBF8F3}\n.dw .qb{transition:background-color .2s,color .2s,transform .2s}.dw .qb:hover{transform:translateY(-2px)}\n.dw .drop{background-image:linear-gradient(90deg,#D1CFC5 50%,transparent 50%),linear-gradient(90deg,#D1CFC5 50%,transparent 50%),linear-gradient(0deg,#D1CFC5 50%,transparent 50%),linear-gradient(0deg,#D1CFC5 50%,transparent 50%);background-repeat:repeat-x,repeat-x,repeat-y,repeat-y;background-size:20px 2px,20px 2px,2px 20px,2px 20px;background-position:0 0,0 100%,0 0,100% 0}\n.dw .drop:hover{animation:dwMarch 1s linear infinite;background-color:#FBF8F3}\n.dw input[type=range]{accent-color:#B5532F;width:100%}\n@keyframes kbPop{0%{transform:scale(.6);opacity:0}70%{transform:scale(1.08);opacity:1}100%{transform:none}}\n@keyframes kbOpen{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}\n@keyframes kbFill{from{transform:scaleX(0)}to{transform:scaleX(1)}}\n@media (prefers-reduced-motion: reduce){.dw *{animation:none!important;transition:none!important}}";

export default class DashKnowledge extends Component {
  render() {
    const __dc = this.renderVals() || {};
    return (<>
      <DcStyle css={CSS} />
      <div className="dw" style={{ display: "flex", flexWrap: "wrap", alignItems: "stretch", background: "#F6F4EE", color: "#141413", fontFamily: "Inter, Arial, sans-serif", minHeight: "100vh" }}><div style={{ flex: "0 0 240px", background: "#1C1B19" }}><DashNav active="knowledge" /></div><div style={{ flex: "999 1 560px", minWidth: "0" }}><DashTop crumb="Knowledge base" /><main style={{ padding: "28px", maxWidth: "1240px", display: "flex", flexWrap: "wrap", gap: "18px", alignItems: "flex-start" }}><section style={{ flex: "1 1 100%", display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "12px" }}><div style={{ marginRight: "auto" }}><h1 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "34px", lineHeight: "40px" }}>Knowledge base</h1><p style={{ margin: "4px 0 0", fontSize: "14px", color: "#5E5D59" }}>What Fin is allowed to say. Answers come only from documents marked Live.</p></div></section><section style={{ flex: "1 1 520px", display: "flex", flexDirection: "column", gap: "14px" }}><div style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "20px", padding: "18px 20px", display: "flex", flexDirection: "column", gap: "14px" }}><div style={{ display: "flex", alignItems: "baseline", gap: "10px" }}><h2 style={{ margin: "0 auto 0 0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "20px" }}>How much Fin can answer</h2><span style={{ fontSize: "13px", color: "#5E5D59" }}><b style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "22px", fontWeight: "500", color: "#141413" }}>{dcInterp(__dc.covAll)}</b>{" of questions this week"}</span></div><div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "8px" }}>{dcList(__dc.topics).map((tp, $index) => (<React.Fragment key={$index}><div style={dcStyle(tp?.box)}><span style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "6px" }}><span style={{ fontSize: "13px", fontWeight: "600" }}>{dcInterp(tp?.l)}</span><span style={dcStyle(tp?.pctStyle)}>{dcInterp(tp?.pct)}</span></span><span style={{ height: "6px", borderRadius: "3px", background: "#EFEDE6", overflow: "hidden" }}><span style={dcStyle(tp?.bar)} /></span><span style={{ fontSize: "11px", color: "#8B897F" }}>{dcInterp(tp?.sub)}</span></div></React.Fragment>))}</div></div><div style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "20px", overflow: "hidden" }}><div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "16px 20px", borderBottom: "1px solid #EFEDE6" }}><span style={{ width: "28px", height: "28px", borderRadius: "9px", background: "#FBF3DF", color: "#7A5C0E", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "800" }}>?</span><h2 style={{ margin: "0 auto 0 0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "20px" }}>Questions Fin could not answer</h2><span style={{ fontSize: "12px", color: "#6F6E68" }}>{dcInterp(__dc.gapsLeft)}</span></div>{dcList(__dc.gaps).map((g, $index) => (<React.Fragment key={$index}><div style={dcStyle(g?.wrap)}><div style={{ display: "flex", alignItems: "center", gap: "12px" }}><span style={dcStyle(g?.count)}>{dcInterp(g?.n)}{"×"}</span><span style={{ flex: "1", display: "flex", flexDirection: "column", gap: "2px" }}><span style={{ fontSize: "14px", fontWeight: "600" }}>{dcInterp(g?.q)}</span><span style={{ fontSize: "12px", color: "#6F6E68" }}>{dcInterp(g?.sub)}</span></span>{(g?.todo) ? (<><button type="button" onClick={g?.edit} aria-expanded={g?.openStr} style={{ height: "34px", padding: "0 12px", border: "1px solid #DEDBD0", borderRadius: "10px", background: "#FFFFFF", fontSize: "13px", fontWeight: "600", color: "#141413", cursor: "pointer" }}>{dcInterp(g?.btn)}</button></>) : null}{(g?.done) ? (<><span style={{ display: "inline-flex", alignItems: "center", gap: "6px", height: "28px", padding: "0 10px", borderRadius: "999px", background: "#EEF3E8", color: "#3F4B30", fontSize: "12px", fontWeight: "600", animation: "kbPop .4s cubic-bezier(.2,.8,.2,1) both" }}>Fin knows this now</span></>) : null}</div>{(g?.open) ? (<><div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px", animation: "kbOpen .3s ease-out both" }}><label><span style={{ position: "absolute", left: "-9999px" }}>Answer for Fin</span><textarea rows="2" dir="auto" value={g?.text ?? ""} onChange={g?.type} placeholder="Write the answer the way you would say it on the phone" style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", border: "1px solid #DEDBD0", borderRadius: "10px", fontFamily: "Inter, Arial, sans-serif", fontSize: "14px", lineHeight: "21px", resize: "vertical" }} /></label><div style={{ display: "flex", alignItems: "center", gap: "8px" }}><span style={{ fontSize: "12px", color: "#6F6E68", marginRight: "auto" }}>{dcInterp(g?.hint)}</span><button type="button" onClick={g?.save} disabled={g?.saving} style={{ height: "34px", padding: "0 14px", border: "0", borderRadius: "10px", background: "#141413", color: "#FAF9F5", fontSize: "13px", fontWeight: "600", cursor: "pointer" }}>{dcInterp(g?.saveLabel)}</button></div></div></>) : null}</div></React.Fragment>))}</div>{(__dc.pending) ? (<><div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px", padding: "16px 18px", borderRadius: "18px", background: "#FBF3DF", border: "1px solid #EBD9A8" }}><span style={{ width: "10px", height: "10px", borderRadius: "50%", background: "#D9A63A", animation: "dwPulse 1.6s ease-out infinite" }} aria-hidden="true" /><span style={{ flex: "1 1 240px", fontSize: "14px", lineHeight: "21px", color: "#5C450A" }}><strong>{dcInterp(__dc.pendName)}</strong>{dcText(__dc.pendText)}</span>{(__dc.canDecide) ? (<><button type="button" onClick={__dc.approve} style={{ minHeight: "38px", padding: "0 14px", border: "0", borderRadius: "10px", background: "#141413", color: "#FAF9F5", fontWeight: "600", cursor: "pointer" }}>Approve</button><button type="button" onClick={__dc.reject} style={{ minHeight: "38px", padding: "0 14px", borderRadius: "10px", border: "1px solid #D1CFC5", background: "#FFFFFF", cursor: "pointer" }}>Reject</button></>) : null}</div></>) : null}{(__dc.decided) ? (<><div role="status" style={{ padding: "14px 18px", borderRadius: "18px", background: "#EEF3E8", color: "#3F4B30", fontSize: "14px", animation: "dwUp .4s ease both" }}>{dcInterp(__dc.decidedText)}</div></>) : null}<div style={{ background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "20px", overflow: "hidden" }}><div style={{ display: "grid", gridTemplateColumns: "1.8fr .8fr .6fr 1fr", gap: "12px", padding: "12px 18px", fontSize: "12px", fontWeight: "600", color: "#5E5D59", background: "#FAF9F5" }}><span>Document</span><span>Type</span><span>Parts</span><span>Status</span></div>{dcList(__dc.docs).map((d, $index) => (<React.Fragment key={$index}><div className="tr" style={dcStyle(d?.row)}><span style={{ display: "flex", flexDirection: "column", gap: "2px" }}><span style={{ fontSize: "14px", fontWeight: "500" }}>{dcInterp(d?.name)}</span><span style={{ fontSize: "12px", color: "#5E5D59" }}>{dcInterp(d?.when)}</span></span><span style={{ fontSize: "13px", color: "#3D3C38" }}>{dcInterp(d?.type)}</span><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "13px" }}>{dcInterp(d?.n)}</span><span style={{ display: "flex", flexDirection: "column", gap: "5px" }}><span style={dcStyle(d?.chip)}><span style={dcStyle(d?.dot)} />{dcInterp(d?.status)}</span>{(d?.indexing) ? (<><span style={{ height: "4px", borderRadius: "4px", background: "#E4EEF7", overflow: "hidden" }}><span style={dcStyle(d?.prog)} /></span></>) : null}</span></div></React.Fragment>))}</div><input ref={__dc.fileRef} type="file" accept=".pdf,.docx,.txt,.md,.csv" onChange={__dc.picked} hidden /><button type="button" className="drop" onClick={__dc.upload} onDragOver={__dc.dragOver} onDrop={__dc.drop} disabled={__dc.busyUp} style={{ minHeight: "92px", border: "0", borderRadius: "18px", backgroundColor: "#FFFFFF", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: "12px", color: "#3D3C38", fontSize: "15px" }}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#B5532F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4M6 10l6-6 6 6" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>{"\n"}{dcInterp(__dc.uploadLabel)}{"\n"}</button></section><section style={{ flex: "1 1 440px", position: "sticky", top: "20px", background: "#1C1B19", color: "#FAF9F5", borderRadius: "24px", padding: "24px", display: "flex", flexDirection: "column", gap: "16px" }}><div style={{ display: "flex", alignItems: "center", gap: "10px" }}><Logo size="22" variant="mark" tone="dark" /><h2 style={{ margin: "0", fontFamily: "'Source Serif 4', Georgia, serif", fontWeight: "500", fontSize: "22px" }}>Test what Fin would say</h2></div><div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>{dcList(__dc.qs).map((q, $index) => (<React.Fragment key={$index}><button type="button" className="qb" onClick={q?.ask} style={dcStyle(q?.style)}>{dcInterp(q?.label)}</button></React.Fragment>))}</div><form onSubmit={__dc.askOwn} style={{ display: "flex", gap: "8px" }}><label style={{ flex: "1" }}><span style={{ position: "absolute", left: "-9999px" }}>Ask your own question</span><input type="text" dir="auto" value={__dc.draft} onChange={__dc.setDraft} placeholder="Ask anything a caller might" style={{ width: "100%", boxSizing: "border-box", height: "44px", padding: "0 12px", border: "1px solid #3A3934", borderRadius: "12px", background: "#2A2925", color: "#FAF9F5", fontSize: "14px" }} /></label><button type="submit" style={{ minHeight: "44px", padding: "0 16px", border: "0", borderRadius: "12px", background: "#D97757", color: "#1C1B19", fontWeight: "600", cursor: "pointer" }}>Ask</button></form><div style={{ minHeight: "330px", display: "flex", flexDirection: "column", gap: "12px" }}>{(__dc.searching) ? (<><div style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "14px", color: "#C9C7BE" }}><svg width="18" height="18" viewBox="0 0 100 100" aria-hidden="true" style={{ animation: "dwSpin 1s cubic-bezier(.5,.1,.5,.9) infinite" }}><circle cx="50" cy="50" r="38" fill="none" stroke="#D97757" strokeWidth="15" strokeLinecap="round" strokeDasharray="191.01 238.76" transform="rotate(-90 50 50)" /><circle cx="27.7" cy="19.3" r="7.5" fill="#F1B49C" /></svg>{"Searching " + dcText(__dc.liveCount) + " live documents"}</div></>) : null}{(__dc.showHits) ? (<><div style={{ fontSize: "12px", color: "#A8A69D" }}>{dcInterp(__dc.hitsHead)}</div>{dcList(__dc.hits).map((h, $index) => (<React.Fragment key={$index}><div style={dcStyle(h?.wrap)}><div style={{ display: "flex", justifyContent: "space-between", gap: "10px", fontSize: "12px" }}><span style={{ fontFamily: "'JetBrains Mono', monospace", color: "#F1B49C" }}>{dcInterp(h?.src)}</span><span style={{ fontFamily: "'JetBrains Mono', monospace" }}>{dcInterp(h?.score)}</span></div><div style={{ height: "4px", borderRadius: "4px", background: "#3A3934", overflow: "hidden" }}><span style={dcStyle(h?.bar)} /></div><div style={{ fontSize: "13px", lineHeight: "20px", color: "#C9C7BE" }} dir={dcDir(h?.text)}>{dcInterp(h?.text)}</div></div></React.Fragment>))}</>) : null}{(__dc.showAnswer) ? (<><div style={dcStyle(__dc.ansBox)}><div style={dcStyle(__dc.ansTone)}>{dcInterp(__dc.ansLabel)}</div><div style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "17px", lineHeight: "26px" }} dir={dcDir(__dc.typed)}>{dcInterp(__dc.typed)}{(__dc.typing) ? (<><span style={{ display: "inline-block", width: "2px", height: "17px", marginLeft: "2px", verticalAlign: "-2px", background: "#F1B49C", animation: "dwBlink .8s steps(1) infinite" }} /></>) : null}</div></div></>) : null}</div><label style={{ display: "flex", flexDirection: "column", gap: "8px", borderTop: "1px solid #3A3934", paddingTop: "14px" }}><span style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", color: "#C9C7BE" }}><span>Hand over below this match score</span><span style={{ fontFamily: "'JetBrains Mono', monospace", color: "#FAF9F5" }}>{dcInterp(__dc.thrText)}</span></span><input type="range" min="20" max="60" step="1" value={__dc.thr} onChange={__dc.setThr} disabled={__dc.thrLocked} /><span aria-hidden="true" style={{ position: "relative", display: "flex", alignItems: "flex-end", gap: "2px", height: "36px", marginTop: "2px" }}>{dcList(__dc.dist).map((ds, $index) => (<React.Fragment key={$index}><span style={dcStyle(ds)} /></React.Fragment>))}<span style={dcStyle(__dc.thrLine)} /></span><span style={{ fontSize: "12px", color: "#F1B49C" }}>{dcInterp(__dc.distNote)}</span><span style={{ fontSize: "12px", color: "#A8A69D" }}>Higher is safer: Fin answers less and hands over more often.</span></label></section></main></div></div>
    </>);
  }
}
DashKnowledge.displayName = "DashKnowledge";
DashKnowledge.designTitle = "Dashboard: Knowledge base";
DashKnowledge.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600&family=JetBrains+Mono:wght@500&display=swap"];
