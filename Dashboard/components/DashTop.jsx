'use client';
/* eslint-disable */
// Generated from the DeepWork design file DashTop.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcLink, DcStyle, dcInterp, dcList, dcStyle } from '../lib/dc';
import { callInApp } from '../lib/calls';
import { NavContext } from '../lib/nav';
import { api, screen, shareNav, toast } from '../lib/client';

export const DESIGN_PROPS = {"banner":{"editor":"boolean","default":false},"crumb":{"editor":"text","default":"Overview"},"$preview":{"width":1200,"height":160}};

// ---- logic (from the design) ----
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { taken: null, ringing: null, bell: false, read: {}, tab: 0, pal: false, newOpen: false, q: '', scope: 0, hi: 0, now: 0 }; }
  componentDidMount() {
    this.t = setInterval(() => this.setState({ now: this.state.now + 1 }), 1000);
    // fresh counts, notifications and banner every 30 seconds while the tab is open
    this.navT = setInterval(() => {
      if (document.visibilityState === 'visible') screen('nav').then(shareNav).catch(() => {});
    }, 30000);
    // ⌘K / Ctrl+K opens search; the letters in the New menu pick an item while it is open
    this.onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && String(e.key).toLowerCase() === 'k') {
        e.preventDefault();
        this.setState({ pal: true, bell: false, newOpen: false, q: '', hi: 0 });
      } else if (this.state.newOpen && !e.metaKey && !e.ctrlKey && !e.altKey && /^[a-z]$/i.test(e.key)) {
        const el = document.querySelector('.dwt [data-new-key="' + e.key.toUpperCase() + '"]');
        if (el) { e.preventDefault(); el.click(); }
      } else if (e.key === 'Escape' && (this.state.newOpen || this.state.bell)) {
        this.setState({ newOpen: false, bell: false });
      }
    };
    window.addEventListener('keydown', this.onKey);
    this.savePulse();
  }
  componentDidUpdate() { this.savePulse(); }
  componentWillUnmount() { clearInterval(this.t); clearInterval(this.navT); window.removeEventListener('keydown', this.onKey); }
  // the sign-in screen shows these three numbers next time (kept in this browser only)
  savePulse() {
    const N = this.context;
    if (!N || !N.pulse || this._pulse === N.pulse) return;
    this._pulse = N.pulse;
    try { localStorage.setItem('dw_pulse', JSON.stringify(N.pulse)); } catch (e) {}
  }
  renderVals() {
    const S = this.state;
    // live data shared by every screen (lib/nav.jsx)
    const N = this.context || {};
    const T = N.top || {};
    const CK = N.clock || { sec: 0, abbr: '' };
    if (this._nav !== N) { this._nav = N; this._navNow = S.now; }
    const since = S.now - (this._navNow || 0);
    const P = {
      page: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
      order: 'M9 2h6v4H9zM16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 12h6M9 16h6',
      call: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z',
      act: 'M13 2 3 14h9l-1 8 10-12h-9z',
      esc: 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7',
      mail: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
      book: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z',
      pause: 'M6 4h4v16H6zM14 4h4v16h-4z'
    };
    const TN = { page: ['#F2EFE8', '#5E5D59'], order: ['#FBEDE6', '#8A3E22'], call: ['#E4EEF7', '#38668F'], act: ['#EEF3E8', '#5A6B44'], esc: ['#FBEDE9', '#9E2F1F'], mail: ['#FBF3DF', '#7A5C0E'], book: ['#EEF3E8', '#5A6B44'], pause: ['#FBF3DF', '#7A5C0E'] };
    const tile = (k, sz) => 'width:' + sz + 'px;height:' + sz + 'px;flex:none;border-radius:' + Math.round(sz / 3.4) + 'px;display:inline-flex;align-items:center;justify-content:center;background:' + TN[k][0] + ';color:' + TN[k][1];

    // clock: the business's local time, from the server, ticking every second
    const t = ((CK.sec || 0) + since) % 86400;
    const h = Math.floor(t / 3600) % 24, m = Math.floor(t / 60) % 60, sc = t % 60;
    const hand = (deg, len) => { const r = (deg - 90) * Math.PI / 180; return [(18 + Math.cos(r) * len).toFixed(2), (18 + Math.sin(r) * len).toFixed(2)]; };
    const [hx, hy] = hand((h % 12) * 30 + m * 0.5, 7), [mx, my] = hand(m * 6, 10.5), [sx, sy] = hand(sc * 6, 12);

    // rotating search hint
    const ALL = T.palette || [];
    const exOrder = ((ALL.find((r) => r[0] === 'Orders') || [])[2] || '').split(' · ')[0].split('-').pop() || '0057';
    const exCaller = ((ALL.find((r) => r[0] === 'Callers' && !/^\+?\d/.test(r[2])) || [])[2] || 'Sana').split(' ')[0];
    const HINTS = ['Search or jump to…', 'Try "' + exOrder + '" for an order', 'Try "' + exCaller + '" for a caller', 'Try "pause" to pause Fin'];
    const hi = Math.floor(S.now / 4) % HINTS.length;

    // ticker
    const TICK = T.ticker && T.ticker.length ? T.ticker : ['No calls yet today'];
    const ti = Math.floor(S.now / 5) % TICK.length;

    const spark = (v) => { const mx2 = Math.max(...v), mn = Math.min(...v); return v.map((y, i) => (i * 34 / (v.length - 1)).toFixed(1) + ',' + (11 - (y - mn) / ((mx2 - mn) || 1) * 10).toFixed(1)).join(' '); };
    const stats = (T.stats || []).map(([label, value, v, color]) => ({ label, value, color, pts: spark(v) }));

    // notifications
    const NOTES = T.notes || [];
    const isRead = (i) => S.read.all || S.read[i] || (NOTES[i] && NOTES[i].read);
    const unread = NOTES.filter((_, i) => !isRead(i)).length;
    const TABS = [['All', () => true], ['Needs action', (n) => n.type === 1], ['Unread', (n, i) => !isRead(i)]];
    const filt = NOTES.map((n, i) => [n, i]).filter(([n, i]) => TABS[S.tab][1](n, i));
    const noteGroups = [['Today', 0], ['Yesterday', 1], ['Earlier', 2]].map(([label, d]) => ({ label, items: filt.filter(([n]) => n.day === d).map(([n, i]) => ({
      text: n.text, when: n.when, href: n.href, cta: n.cta, icon: P[n.k], tile: tile(n.k, 32),
      dot: 'width:8px;height:8px;margin-top:6px;border-radius:50%;flex:none;background:' + (isRead(i) ? 'transparent' : '#C2412D')
    })) })).filter((g) => g.items.length);
    const tabs = TABS.map(([label, f], i) => { const c = NOTES.filter((n, j) => f(n, j)).length; const on = S.tab === i;
      return { label, count: String(c), sel: String(on), pick: () => this.setState({ tab: i }),
        style: 'display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 10px;border:0;background:none;cursor:pointer;font-size:13px;font-weight:' + (on ? 600 : 500) + ';color:' + (on ? '#141413' : '#6F6E68'),
        countStyle: 'min-width:18px;height:18px;padding:0 5px;box-sizing:border-box;border-radius:999px;font-size:11px;font-weight:700;line-height:18px;text-align:center;background:' + (on ? '#141413' : '#F2EFE8') + ';color:' + (on ? '#FAF9F5' : '#6F6E68') }; });
    const tabX = [12, 64, 176], tabW = [44, 104, 76];

    // palette
    const pauseFin = async (e) => {
      if (e && e.preventDefault) e.preventDefault();
      this.setState({ pal: false, newOpen: false });
      try {
        await api('POST', '/agent/pause', { minutes: 30 });
        shareNav(await screen('nav'));
        toast(this, 'Fin is paused for 30 minutes. New calls go to voicemail');
      } catch (err) {
        toast(this, err.message || 'That did not work.', true);
      }
    };
    const SC = ['All', 'Pages', 'Orders', 'Callers', 'Actions'];
    const q = S.q.toLowerCase().trim();
    const found = ALL.filter((r) => (S.scope === 0 || r[0] === SC[S.scope]) && (!q || (r[2] + ' ' + r[3] + ' ' + r[0]).toLowerCase().includes(q)));
    const hiIdx = Math.min(S.hi, Math.max(0, found.length - 1));
    const resGroups = SC.slice(1).map((g) => ({ label: g, items: found.map((r, i) => [r, i]).filter(([r]) => r[0] === g).map(([r, i]) => { const on = i === hiIdx;
      return { label: r[2], sub: r[3], href: r[4] === 'pause' ? 'DashAgent.dc.html' : r[4], icon: P[r[1]], tile: tile(r[1], 30), hover: () => this.setState({ hi: i }),
        onStr: String(on), click: r[4] === 'pause' ? pauseFin : () => this.setState({ pal: false }),
        style: 'display:flex;align-items:center;gap:12px;min-height:48px;padding:6px 10px;border-radius:12px;text-decoration:none;color:#141413;transition:background-color .12s;background:' + (on ? '#F6F1EA' : 'transparent') + ';box-shadow:' + (on ? 'inset 3px 0 0 #B5532F' : 'none'),
        enter: 'font-size:11px;font-weight:600;color:#8B897F;border:1px solid #DEDBD0;border-radius:5px;padding:1px 6px;background:#FFFFFF;opacity:' + (on ? 1 : 0) }; }) })).filter((g) => g.items.length);
    const scopes = SC.map((label, i) => { const on = S.scope === i; return { label, sel: String(on), pick: () => this.setState({ scope: i, hi: 0 }),
      style: 'height:28px;padding:0 12px;border-radius:999px;cursor:pointer;font-size:12px;font-weight:600;border:1px solid ' + (on ? '#141413' : '#E8E6DC') + ';background:' + (on ? '#141413' : '#FFFFFF') + ';color:' + (on ? '#FAF9F5' : '#5E5D59') }; });

    const crumb = this.props.crumb ?? 'Overview';
    const B = T.banner;
    const bannerHere = this.props.banner ?? false;
    const on = bannerHere && !!B;
    const ws = B ? Math.max(0, B.wait + since) : 0;
    const sla = (B && B.sla) || 300;
    const fmt = (x) => { const h = Math.floor(x / 3600), m = Math.floor((x % 3600) / 60), sec = x % 60;
      return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(sec).padStart(2, '0'); };
    const tk = S.taken;
    return {
      crumb,
      hint: HINTS[hi], hintStyle: 'position:absolute;inset:0;display:flex;align-items:center;white-space:nowrap;animation:dwtTick 4s ease-in-out both',
      hx, hy, mx, my, sx, sy, clockText: String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'),
      stats,
      tickText: TICK[ti], tickStyle: 'position:absolute;inset:0;display:flex;align-items:center;gap:8px;justify-content:flex-end;white-space:nowrap;animation:dwtTick 5s ease-in-out both',
      showBanner: on && !tk, taken: bannerHere && !!tk,
      clock: fmt(ws), banTitle: B ? B.name + ' needs a person' : '', banSub: B ? B.sub : '', banAim: 'waiting, aim under ' + fmt(sla),
      banHref: 'DashEscalations.dc.html' + (B ? '?ref=' + encodeURIComponent(B.ref) : ''),
      tzAbbr: CK.abbr ? ' ' + CK.abbr : '',
      tzTitle: CK.tz ? CK.tz.split('/').pop().replace(/_/g, ' ') + ' time' : 'Local time',
      liveText: '\n' + ((N.counts || {}).live || 0) + ' live', liveAria: ((N.counts || {}).live || 0) + ' live calls',
      hasWaiting: !!T.waiting, waitText: T.waiting + ' waiting', waitAria: T.waiting + (T.waiting === 1 ? ' caller waiting' : ' callers waiting'),
      takenText: !tk ? '' : S.ringing === false
        ? "\nYou have it. The team can see you're handling " + tk.name + '. Call them back from Escalations.\n'
        : "\nRinging your phone now. The team can see you're handling " + tk.name + '.\n',
      slaDash: Math.min(100, ws / sla * 100).toFixed(1) + ' 100',
      take: async () => {
        if (!B) return;
        const mine = { ref: B.ref, name: B.name };
        if (B.app) {      // a customer in the app: you talk right here (lib/calls.js)
          await callInApp(B.name, () => api('POST', '/escalations/' + encodeURIComponent(mine.ref) + '/take'));
          screen('nav').then(shareNav).catch(() => {});
          return;
        }
        this.setState({ taken: mine, ringing: null });
        try {
          const r = await api('POST', '/escalations/' + encodeURIComponent(mine.ref) + '/take');
          this.setState({ ringing: !!r.ringing });
        } catch (e) {
          this.setState({ taken: null });
          toast(this, e.message || 'That did not work.', true);
        }
      },
      undo: async () => {
        if (!tk) return;
        this.setState({ taken: null, ringing: null });
        try {
          await api('POST', '/escalations/' + encodeURIComponent(tk.ref) + '/release');
          shareNav(await screen('nav'));
        } catch (e) {
          toast(this, e.message || 'That did not work.', true);
        }
      },
      noResText: 'Nothing matches. Try an order number like ' + exOrder + ' or a name like ' + exCaller + '.',
      newOpen: S.newOpen, newOpenStr: String(S.newOpen), toggleNew: () => this.setState({ newOpen: !S.newOpen, bell: false, pal: false }),
      newItems: [
        ['order', 'Order', 'Log a walk-in or email order', 'O', 'DashOrders.dc.html?new=1'],
        ['book', 'Knowledge answer', 'Teach Fin a new reply', 'K', 'DashKnowledge.dc.html'],
        ['act', 'Service or price', 'Add to the catalogue', 'S', 'DashCatalogue.dc.html'],
        ['pause', 'Pause Fin', 'Send calls to voicemail', 'P', 'DashAgent.dc.html']
      ].map(([k, label, sub, key, href]) => ({ label, sub, key, href, icon: P[k], tile: tile(k, 32),
        click: k === 'pause' ? pauseFin : () => this.setState({ newOpen: false }) })),
      bellOpen: S.bell, bellOpenStr: String(S.bell), unread: String(unread), hasUnread: unread > 0,
      bellLabel: 'Notifications, ' + unread + ' unread',
      toggleBell: () => this.setState({ bell: !S.bell, pal: false, newOpen: false }), markRead: async () => {
        this.setState({ read: { all: true } });
        try {
          await api('POST', '/me/notifications/read');
          shareNav(await screen('nav'));
          this.setState({ read: {} });
        } catch (e) {
          toast(this, e.message || 'That did not work.', true);
        }
      },
      tabs, tabInk: 'position:absolute;bottom:-1px;height:2px;border-radius:2px;background:#B5532F;transition:left .3s cubic-bezier(.2,.8,.2,1),width .3s;left:' + tabX[S.tab] + 'px;width:' + tabW[S.tab] + 'px',
      noteGroups, noNotes: noteGroups.length === 0,
      palOpen: S.pal, palOpenStr: String(S.pal), openPal: () => this.setState({ pal: true, bell: false, newOpen: false, q: '', hi: 0 }), closePal: () => this.setState({ pal: false }),
      q: S.q, setQ: (e) => this.setState({ q: e.target.value, hi: 0 }),
      palKey: (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); this.setState({ hi: Math.min(found.length - 1, hiIdx + 1) }); } else if (e.key === 'ArrowUp') { e.preventDefault(); this.setState({ hi: Math.max(0, hiIdx - 1) }); } else if (e.key === 'Escape') this.setState({ pal: false });
        else if (e.key === 'Enter') { const r = found[hiIdx]; if (!r) return; e.preventDefault();
          if (r[4] === 'pause') pauseFin(); else { const el = document.querySelector('.dwt [data-pal-on="true"]'); if (el) el.click(); } } },
      scopes, resGroups, noResults: found.length === 0, resCount: found.length + (found.length === 1 ? ' result' : ' results')
    };
  }
}

const CSS = "body{margin:0}\n.dwt button,.dwt input{font-family:Inter,Arial,sans-serif}\n.dwt button:focus-visible,.dwt a:focus-visible{outline:3px solid #B5532F;outline-offset:1px}\n.dwt .hov{transition:background-color .15s,border-color .15s}\n.dwt .hov:hover{background:#F2EFE8}\n.dwt .chip{transition:transform .2s cubic-bezier(.2,.8,.2,1),box-shadow .2s}\n.dwt .chip:hover{transform:translateY(-1px);box-shadow:0 6px 14px rgba(20,20,19,.08)}\n.dwt .srch{transition:border-color .2s,box-shadow .2s}\n.dwt .srch:hover{border-color:#C9C6BA;box-shadow:0 0 0 4px rgba(181,83,47,.06)}\n@keyframes dwtWave{0%,100%{transform:scaleY(.35)}50%{transform:scaleY(1)}}\n@keyframes dwtDrop{from{opacity:0;transform:translateY(-6px) scale(.98)}to{opacity:1;transform:none}}\n@keyframes dwtBanner{from{opacity:0;max-height:0}to{opacity:1;max-height:140px}}\n@keyframes dwtTick{0%{transform:translateY(100%);opacity:0}12%,88%{transform:none;opacity:1}100%{transform:translateY(-100%);opacity:0}}\n@keyframes dwtRing{0%{box-shadow:0 0 0 0 rgba(194,65,45,.45)}100%{box-shadow:0 0 0 8px rgba(194,65,45,0)}}\n@keyframes dwtSweep{from{stroke-dashoffset:0}to{stroke-dashoffset:100}}\n@media (prefers-reduced-motion: reduce){.dwt *{animation:none!important;transition:none!important}}";

export default class DashTop extends Component {
  render() {
    const __dc = this.renderVals() || {};
    return (<>
      <DcStyle css={CSS} />
      <div className="dwt" style={{ position: "relative", fontFamily: "Inter, Arial, sans-serif", color: "#141413" }}><div style={{ display: "flex", alignItems: "center", gap: "12px", minHeight: "64px", padding: "12px 28px", boxSizing: "border-box", background: "rgba(250,249,245,.94)", borderBottom: "1px solid #E8E6DC" }}><nav aria-label="Breadcrumb" style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", whiteSpace: "nowrap" }}><DcLink href="DashOverview.dc.html" style={{ color: "#6F6E68", textDecoration: "none" }}>Operations</DcLink><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#B5B2A7" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg><span aria-current="page" style={{ fontWeight: "600", color: "#141413" }}>{dcInterp(__dc.crumb)}</span></nav><button type="button" className="srch" onClick={__dc.openPal} aria-expanded={__dc.palOpenStr} aria-haspopup="dialog" style={{ flex: "1 1 260px", maxWidth: "420px", marginLeft: "8px", display: "flex", alignItems: "center", gap: "10px", height: "40px", padding: "0 8px 0 12px", border: "1px solid #DEDBD0", borderRadius: "12px", background: "#FFFFFF", color: "#6F6E68", fontSize: "14px", cursor: "pointer", textAlign: "left" }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg><span style={{ flex: "1", position: "relative", height: "20px", overflow: "hidden" }}><span style={dcStyle(__dc.hintStyle)}>{dcInterp(__dc.hint)}</span></span><kbd style={{ fontFamily: "Inter, Arial, sans-serif", fontSize: "11px", fontWeight: "600", border: "1px solid #DEDBD0", borderBottomWidth: "2px", borderRadius: "6px", padding: "1px 6px", color: "#6F6E68", background: "#FAF9F5" }}>⌘K</kbd></button><span style={{ flex: "1 1 0" }} /><DcLink href="DashLive.dc.html" className="chip" aria-label={__dc.liveAria} style={{ display: "inline-flex", alignItems: "center", gap: "8px", height: "36px", padding: "0 12px 0 10px", borderRadius: "999px", border: "1px solid #E8E6DC", background: "#FFFFFF", color: "#141413", textDecoration: "none", fontSize: "13px", fontWeight: "600" }}><span aria-hidden="true" style={{ display: "inline-flex", alignItems: "center", gap: "2px", height: "14px" }}><span style={{ width: "3px", height: "14px", borderRadius: "2px", background: "#D97757", animation: "dwtWave .9s ease-in-out infinite" }} /><span style={{ width: "3px", height: "14px", borderRadius: "2px", background: "#D97757", animation: "dwtWave .9s ease-in-out .15s infinite" }} /><span style={{ width: "3px", height: "14px", borderRadius: "2px", background: "#D97757", animation: "dwtWave .9s ease-in-out .3s infinite" }} /></span>{__dc.liveText}</DcLink>{(__dc.hasWaiting) ? (<><DcLink href="DashEscalations.dc.html" className="chip" aria-label={__dc.waitAria} style={{ display: "inline-flex", alignItems: "center", gap: "8px", height: "36px", padding: "0 12px 0 10px", borderRadius: "999px", border: "1px solid #EBC3B9", background: "#FBEDE9", color: "#9E2F1F", textDecoration: "none", fontSize: "13px", fontWeight: "600" }}><span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#C2412D", animation: "dwtRing 1.8s ease-out infinite" }} aria-hidden="true" />{__dc.waitText}</DcLink></>) : null}<span title={__dc.tzTitle} style={{ display: "inline-flex", alignItems: "center", gap: "8px", height: "36px", padding: "0 12px", borderRadius: "999px", background: "#F2EFE8", fontSize: "13px", color: "#5E5D59", whiteSpace: "nowrap" }}><svg width="18" height="18" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15" fill="#FFFFFF" stroke="#DEDBD0" strokeWidth="2" /><line x1="18" y1="18" x2={__dc.hx} y2={__dc.hy} stroke="#141413" strokeWidth="3" strokeLinecap="round" /><line x1="18" y1="18" x2={__dc.mx} y2={__dc.my} stroke="#141413" strokeWidth="2" strokeLinecap="round" /><line x1="18" y1="18" x2={__dc.sx} y2={__dc.sy} stroke="#D97757" strokeWidth="1.4" strokeLinecap="round" /><circle cx="18" cy="18" r="2" fill="#D97757" /></svg><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "12px", color: "#141413" }}>{dcInterp(__dc.clockText)}</span>{__dc.tzAbbr}</span><div style={{ position: "relative" }}><button type="button" className="hov" onClick={__dc.toggleNew} aria-expanded={__dc.newOpenStr} aria-haspopup="menu" style={{ display: "inline-flex", alignItems: "center", gap: "6px", height: "38px", padding: "0 12px", border: "0", borderRadius: "10px", background: "#141413", color: "#FAF9F5", fontSize: "13px", fontWeight: "600", cursor: "pointer" }}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>New</button>{(__dc.newOpen) ? (<><div role="menu" style={{ position: "absolute", right: "0", top: "46px", zIndex: "30", width: "270px", padding: "6px", background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "14px", boxShadow: "0 18px 40px rgba(20,20,19,.14)", animation: "dwtDrop .18s ease-out both", transformOrigin: "top right" }}>{dcList(__dc.newItems).map((m, $index) => (<React.Fragment key={$index}><DcLink href={m?.href} onClick={m?.click} data-new-key={m?.key} role="menuitem" className="hov" style={{ display: "flex", alignItems: "center", gap: "12px", padding: "9px 10px", borderRadius: "10px", textDecoration: "none", color: "#141413" }}><span style={dcStyle(m?.tile)}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={m?.icon} /></svg></span><span style={{ flex: "1", display: "flex", flexDirection: "column", gap: "1px" }}><span style={{ fontSize: "13px", fontWeight: "600" }}>{dcInterp(m?.label)}</span><span style={{ fontSize: "12px", color: "#6F6E68" }}>{dcInterp(m?.sub)}</span></span><kbd style={{ fontFamily: "Inter, Arial, sans-serif", fontSize: "11px", color: "#8B897F" }}>{dcInterp(m?.key)}</kbd></DcLink></React.Fragment>))}</div></>) : null}</div><div style={{ position: "relative" }}><button type="button" onClick={__dc.toggleBell} aria-expanded={__dc.bellOpenStr} aria-label={__dc.bellLabel} className="hov" style={{ position: "relative", width: "40px", height: "40px", border: "0", borderRadius: "10px", background: "none", color: "#5E5D59", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0" /></svg>{(__dc.hasUnread) ? (<><span style={{ position: "absolute", top: "5px", right: "4px", minWidth: "16px", height: "16px", padding: "0 4px", boxSizing: "border-box", borderRadius: "999px", background: "#C2412D", color: "#FFFFFF", fontSize: "10px", fontWeight: "700", lineHeight: "16px", textAlign: "center", boxShadow: "0 0 0 2px #FAF9F5" }}>{dcInterp(__dc.unread)}</span></>) : null}</button>{(__dc.bellOpen) ? (<><div role="region" aria-label="Notifications" style={{ position: "absolute", right: "0", top: "48px", zIndex: "30", width: "380px", background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "16px", boxShadow: "0 24px 50px rgba(20,20,19,.16)", overflow: "hidden", animation: "dwtDrop .2s ease-out both", transformOrigin: "top right" }}><div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "14px 16px 10px" }}><b style={{ flex: "1", fontSize: "15px" }}>Notifications</b><button type="button" onClick={__dc.markRead} style={{ border: "0", background: "none", color: "#B5532F", fontSize: "13px", fontWeight: "600", cursor: "pointer" }}>Mark all read</button></div><div role="tablist" style={{ position: "relative", display: "flex", gap: "4px", padding: "0 12px", borderBottom: "1px solid #EFEDE6" }}>{dcList(__dc.tabs).map((t, $index) => (<React.Fragment key={$index}><button type="button" role="tab" aria-selected={t?.sel} onClick={t?.pick} style={dcStyle(t?.style)}>{dcInterp(t?.label)}<span style={dcStyle(t?.countStyle)}>{dcInterp(t?.count)}</span></button></React.Fragment>))}<span style={dcStyle(__dc.tabInk)} aria-hidden="true" /></div><div style={{ maxHeight: "360px", overflow: "auto", padding: "6px" }}>{dcList(__dc.noteGroups).map((g, $index) => (<React.Fragment key={$index}><div style={{ padding: "10px 10px 4px", fontSize: "11px", fontWeight: "700", color: "#8B897F" }}>{dcInterp(g?.label)}</div>{dcList(g?.items).map((n, $index) => (<React.Fragment key={$index}><div className="hov" style={{ display: "flex", gap: "12px", padding: "10px", borderRadius: "12px" }}><span style={dcStyle(n?.tile)}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={n?.icon} /></svg></span><span style={{ flex: "1", display: "flex", flexDirection: "column", gap: "4px", minWidth: "0" }}><span style={{ fontSize: "13px", lineHeight: "19px", color: "#141413" }}>{dcInterp(n?.text)}</span><span style={{ display: "flex", alignItems: "center", gap: "10px" }}><span style={{ fontSize: "12px", color: "#8B897F" }}>{dcInterp(n?.when)}</span><DcLink href={n?.href} style={{ fontSize: "12px", fontWeight: "600", color: "#B5532F", textDecoration: "none" }}>{dcInterp(n?.cta)}</DcLink></span></span><span style={dcStyle(n?.dot)} aria-hidden="true" /></div></React.Fragment>))}</React.Fragment>))}{(__dc.noNotes) ? (<><p style={{ margin: "0", padding: "28px 16px", textAlign: "center", fontSize: "13px", color: "#6F6E68" }}>You're all caught up. New alerts land here.</p></>) : null}</div><DcLink href="DashSettings.dc.html" className="hov" style={{ display: "block", padding: "12px 16px", borderTop: "1px solid #EFEDE6", fontSize: "13px", color: "#5E5D59", textDecoration: "none" }}>Choose which alerts you get</DcLink></div></>) : null}</div></div><div style={{ display: "flex", alignItems: "center", gap: "0", height: "34px", padding: "0 28px", boxSizing: "border-box", background: "#FFFFFF", borderBottom: "1px solid #EFEDE6", fontSize: "12px", color: "#5E5D59", overflow: "hidden" }}><span style={{ display: "inline-flex", alignItems: "center", gap: "6px", paddingRight: "14px", marginRight: "14px", borderRight: "1px solid #E8E6DC", fontWeight: "600", color: "#141413", whiteSpace: "nowrap" }}><span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "#788C5D" }} aria-hidden="true" />Today so far</span>{dcList(__dc.stats).map((st, $index) => (<React.Fragment key={$index}><span style={{ display: "inline-flex", alignItems: "center", gap: "8px", paddingRight: "16px", marginRight: "16px", borderRight: "1px solid #F0EEE7", whiteSpace: "nowrap" }}><svg width="34" height="12" viewBox="0 0 34 12" aria-hidden="true"><polyline points={st?.pts} fill="none" stroke={st?.color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg><span>{dcInterp(st?.label)}</span><b style={{ fontWeight: "600", color: "#141413", fontVariantNumeric: "tabular-nums" }}>{dcInterp(st?.value)}</b></span></React.Fragment>))}<span style={{ marginLeft: "auto", position: "relative", flex: "0 0 280px", height: "34px", overflow: "hidden" }}><span style={dcStyle(__dc.tickStyle)}><span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "#D97757", flex: "none" }} aria-hidden="true" />{dcInterp(__dc.tickText)}</span></span></div>{(__dc.showBanner) ? (<><div role="alert" style={{ overflow: "hidden", animation: "dwtBanner .45s cubic-bezier(.2,.8,.2,1) both", background: "linear-gradient(90deg, #FBEDE9 0%, #FDF6F3 60%, #FAF9F5 100%)", borderBottom: "1px solid #EBC3B9" }}><div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px 16px", minHeight: "62px", padding: "10px 28px", boxSizing: "border-box" }}><span style={{ position: "relative", width: "40px", height: "40px", flex: "none" }}><svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true" style={{ position: "absolute", inset: "0", transform: "rotate(-90deg)" }}><circle cx="20" cy="20" r="17" fill="none" stroke="#F3D5CC" strokeWidth="3" /><circle cx="20" cy="20" r="17" fill="none" stroke="#C2412D" strokeWidth="3" strokeLinecap="round" pathLength="100" strokeDasharray={__dc.slaDash} /></svg><span style={{ position: "absolute", inset: "6px", borderRadius: "50%", background: "#C2412D", color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center" }}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7" /></svg></span></span><span style={{ flex: "1 1 300px", display: "flex", flexDirection: "column", gap: "2px" }}><b style={{ fontSize: "14px", fontWeight: "600" }}>{__dc.banTitle}</b><span style={{ fontSize: "13px", color: "#5E5D59" }}>{__dc.banSub}</span></span><span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "1px" }}><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "20px", fontWeight: "500", color: "#9E2F1F" }}>{dcInterp(__dc.clock)}</span><span style={{ fontSize: "11px", color: "#9E2F1F" }}>{__dc.banAim}</span></span><DcLink href={__dc.banHref} className="hov" style={{ display: "inline-flex", alignItems: "center", height: "36px", padding: "0 14px", borderRadius: "10px", border: "1px solid #DEDBD0", background: "#FFFFFF", color: "#141413", textDecoration: "none", fontSize: "13px", fontWeight: "600" }}>Open</DcLink><button type="button" onClick={__dc.take} style={{ height: "36px", padding: "0 16px", border: "0", borderRadius: "10px", background: "#B5532F", color: "#FFFFFF", fontSize: "13px", fontWeight: "600", cursor: "pointer" }}>I'll take it</button></div></div></>) : null}{(__dc.taken) ? (<><div role="status" style={{ display: "flex", alignItems: "center", gap: "10px", minHeight: "48px", padding: "8px 28px", boxSizing: "border-box", background: "#EEF3E8", borderBottom: "1px solid #C9D6BA", fontSize: "14px", animation: "dwtDrop .3s ease-out" }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5A6B44" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>{__dc.takenText}<button type="button" onClick={__dc.undo} style={{ marginLeft: "auto", border: "0", background: "none", color: "#5A6B44", fontSize: "13px", fontWeight: "600", cursor: "pointer", textDecoration: "underline" }}>Undo</button></div></>) : null}{(__dc.palOpen) ? (<><div role="dialog" aria-label="Search and jump" style={{ position: "absolute", left: "50%", top: "58px", zIndex: "40", width: "min(640px, calc(100% - 56px))", transform: "translateX(-50%)", background: "#FFFFFF", border: "1px solid #E8E6DC", borderRadius: "18px", boxShadow: "0 30px 80px rgba(20,20,19,.22)", overflow: "hidden", animation: "dwtDrop .2s ease-out both" }}><div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "14px 16px", borderBottom: "1px solid #E8E6DC" }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#5E5D59" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg><input type="search" aria-label="Search" autoFocus placeholder="Type a page, order number, caller or action" value={__dc.q} onChange={__dc.setQ} onKeyDown={__dc.palKey} style={{ flex: "1", border: "0", outline: "0", fontSize: "15px", color: "#141413", background: "none" }} /><button type="button" onClick={__dc.closePal} style={{ border: "1px solid #DEDBD0", borderRadius: "6px", background: "#FFFFFF", fontSize: "12px", color: "#5E5D59", padding: "2px 8px", cursor: "pointer" }}>Esc</button></div><div style={{ display: "flex", gap: "6px", padding: "10px 16px 0", flexWrap: "wrap" }}>{dcList(__dc.scopes).map((sc, $index) => (<React.Fragment key={$index}><button type="button" onClick={sc?.pick} aria-pressed={sc?.sel} style={dcStyle(sc?.style)}>{dcInterp(sc?.label)}</button></React.Fragment>))}</div><div style={{ maxHeight: "340px", overflow: "auto", padding: "8px" }}>{dcList(__dc.resGroups).map((rg, $index) => (<React.Fragment key={$index}><div style={{ padding: "8px 10px 4px", fontSize: "11px", fontWeight: "700", color: "#8B897F" }}>{dcInterp(rg?.label)}</div>{dcList(rg?.items).map((r, $index) => (<React.Fragment key={$index}><DcLink href={r?.href} onMouseEnter={r?.hover} onClick={r?.click} data-pal-on={r?.onStr} style={dcStyle(r?.style)}><span style={dcStyle(r?.tile)}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={r?.icon} /></svg></span><span style={{ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "1px" }}><span style={{ fontSize: "14px", fontWeight: "500" }}>{dcInterp(r?.label)}</span><span style={{ fontSize: "12px", color: "#6F6E68" }}>{dcInterp(r?.sub)}</span></span><span style={dcStyle(r?.enter)}>Enter</span></DcLink></React.Fragment>))}</React.Fragment>))}{(__dc.noResults) ? (<><p style={{ margin: "0", padding: "24px 12px", textAlign: "center", fontSize: "14px", color: "#5E5D59" }}>{__dc.noResText}</p></>) : null}</div><div style={{ display: "flex", gap: "16px", padding: "10px 16px", borderTop: "1px solid #EFEDE6", background: "#FAF9F5", fontSize: "12px", color: "#6F6E68" }}><span><kbd style={{ fontFamily: "Inter, Arial, sans-serif", border: "1px solid #DEDBD0", borderRadius: "4px", padding: "0 5px", background: "#FFFFFF" }}>↑</kbd>{" "}<kbd style={{ fontFamily: "Inter, Arial, sans-serif", border: "1px solid #DEDBD0", borderRadius: "4px", padding: "0 5px", background: "#FFFFFF" }}>↓</kbd>{" to move"}</span><span><kbd style={{ fontFamily: "Inter, Arial, sans-serif", border: "1px solid #DEDBD0", borderRadius: "4px", padding: "0 5px", background: "#FFFFFF" }}>Enter</kbd>{" to open"}</span><span style={{ marginLeft: "auto" }}>{dcInterp(__dc.resCount)}</span></div></div></>) : null}</div>
    </>);
  }
}
DashTop.contextType = NavContext;
DashTop.displayName = "DashTop";
DashTop.designTitle = "Dashboard top bar";
DashTop.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500&display=swap"];
