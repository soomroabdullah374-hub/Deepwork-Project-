'use client';
/* eslint-disable */
// Generated from the DeepWork design file AskDee.dc.html.
// The logic class below is the design's own component logic; render() is the design's template.
import React from 'react';
import { DCLogic, DcLink, DcStyle, dcInterp, dcList, dcStyle } from '../lib/dc';
import { pricer, CODES } from '../lib/prices';
import { bookingDays, chatSlots } from '../lib/slots';
import { pageUrl } from '../lib/routes';
import { DEFAULT_SITE } from '../lib/site';
import { api } from '../lib/api';
import { useRouter } from 'next/navigation';
import { siteVals } from '../lib/site';
import { SiteContext } from './site/SiteProvider';

export const DESIGN_PROPS = {"open":{"editor":"boolean","default":true},"$preview":{"width":440,"height":760}};

// ---- logic (from the design) ----
const TOP = ['A new project', 'Prices', 'My order', 'Something else'];
const FORM = 'Open the project form';

class Component extends DCLogic {
  constructor(p) {
    super(p);
    const o = this.props.open === true || this.props.open === 'true';
    this.state = { open: o, bubble: false, unread: false, tab: 0, msgs: [], typing: false, typingLabel: '', draft: '', focus: false, rate: {}, stream: null, gen: 0,
      day: 0, slot: -1, topic: 0, cbPhone: '', cbTry: false, cbDone: false, ord: '', found: null, bad: false, searching: false,
      av: null, now: Date.now(), cbBusy: false, cbMsg: '', cbRef: '', cbWhenText: '', order: null, ordMsg: '', samples: null };
    // mid: this page's message ids; conv: bumped by "Start a new chat"; sid: the conversation on the server
    this.tm = []; this.mid = 0; this.conv = 0; this.tseq = 0; this.sid = null; this.booked = null; this.teased = false;
  }
  // (gone is reset on mount: React mounts twice in development, with an unmount in between)
  componentDidMount() {
    this.gone = false;
    const r = this.restore() || {};
    const open = r.open !== undefined ? r.open : this.state.open;
    // the greeting bubble shows once a visit, not on every page
    if (!open && !this.teased) this.tm.push(setTimeout(() => { if (!this.state.open && !this.gone) { this.teased = true; this.setState({ bubble: true, unread: true }); } }, 3500));
    if (r.tab) this.openTab(r.tab);
  }
  componentWillUnmount() { this.gone = true; this.tm.forEach(clearTimeout); clearInterval(this.st); }
  componentDidUpdate(_, b) {
    const s = this.state;
    if (s.msgs !== b.msgs || s.rate !== b.rate || s.open !== b.open || s.tab !== b.tab || s.cbDone !== b.cbDone || s.bubble !== b.bubble) this.save();
  }
  // The conversation lives in this browser tab (sessionStorage), so it carries on across the site's pages.
  save() {
    const s = this.state;
    try {
      window.sessionStorage.setItem('dw-chat', JSON.stringify({ v: 1, sid: this.sid, msgs: s.msgs.slice(-60), rate: s.rate, open: s.open, tab: s.tab, teased: this.teased || s.open,
        cb: s.cbDone && this.booked ? { id: this.booked.id, key: this.booked.key, ref: s.cbRef, when: s.cbWhenText, phone: s.cbPhone, topic: s.topic } : null }));
    } catch (e) { /* private mode: the chat still works on this page */ }
  }
  restore() {
    let d = null;
    try { d = JSON.parse(window.sessionStorage.getItem('dw-chat') || 'null'); } catch (e) { d = null; }
    if (!d || d.v !== 1) return;
    this.sid = typeof d.sid === 'string' ? d.sid : null;
    this.teased = !!d.teased;
    const msgs = Array.isArray(d.msgs) ? d.msgs.filter((m) => m && typeof m.text === 'string' && (m.who === 'me' || m.who === 'fin')) : [];
    this.mid = msgs.reduce((a, m) => Math.max(a, Number(m.id) || 0), 0);
    const next = { msgs, rate: d.rate && typeof d.rate === 'object' ? d.rate : {}, tab: [0, 1, 2].includes(d.tab) ? d.tab : 0 };
    if (this.props.open === undefined) next.open = !!d.open;
    if (d.cb && d.cb.id) {
      this.booked = { id: d.cb.id, key: d.cb.key };
      Object.assign(next, { cbDone: true, cbRef: String(d.cb.ref || ''), cbWhenText: String(d.cb.when || ''), cbPhone: String(d.cb.phone || ''), topic: Number(d.cb.topic) || 0 });
    }
    this.setState(next);
    return next;
  }
  now() { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  openTab(i) {
    this.setState({ tab: i, now: Date.now() });
    if (i === 1 && (!this.avAt || Date.now() - this.avAt > 60000)) this.loadAv();
    if (i === 2 && !this.state.samples) this.loadSamples();
  }
  // Times the team already has booked, so they show as taken.
  async loadAv() {
    this.avAt = Date.now();
    try {
      const av = await api('GET', '/callbacks/availability?days=21');
      if (!this.gone) this.setState({ av, now: Date.now() });
    } catch (e) { this.avAt = 0; /* the times still show from the opening hours; booking checks again */ }
  }
  // The "Try" row: sample orders from the dashboard's demo data (none once the owner clears it).
  async loadSamples() {
    try {
      const list = await api('GET', '/track-samples');
      if (!this.gone) this.setState({ samples: Array.isArray(list) ? list.map((o) => o.number).filter(Boolean).slice(0, 2) : [] });
    } catch (e) { /* no samples row */ }
  }
  norm(v) { const x = String(v || '').trim().toUpperCase().replace(/\s+/g, ''); const m = /^DW-?(\d{4})-?(\d{4})$/.exec(x); return m ? 'DW-' + m[1] + '-' + m[2] : x; }
  async track(v) {
    const id = this.norm(v);
    const seq = ++this.tseq;
    const t0 = Date.now();
    this.setState({ ord: id, searching: true, found: null, order: null, bad: false, ordMsg: '' });
    let o = null, err = null;
    try {
      if (!/^DW-\d{4}-\d{4}$/.test(id)) throw Object.assign(new Error(''), { status: 404 });
      o = await api('GET', '/orders/' + encodeURIComponent(id));
    } catch (e) { err = e; }
    await new Promise((r) => setTimeout(r, Math.max(0, 700 - (Date.now() - t0))));
    if (this.gone || seq !== this.tseq) return;
    if (o) this.setState({ found: id, order: o, searching: false });
    else this.setState({ searching: false, bad: true, ordMsg: err && err.status !== 404 ? err.message : '' });
  }
  async bookCb(cd, t, when) {
    const s = this.state;
    this.setState({ cbBusy: true, cbMsg: '' });
    try {
      // after "Change the time", the earlier booking moves rather than a second one being made
      const was = this.booked || {};
      const out = await api('POST', '/callbacks', { name: '', phone: s.cbPhone.trim(), date: cd.date, time: t, topic: TOP[s.topic], source: 'assistant',
        replaces: was.id || null, key: was.key || '' });
      this.booked = { id: out.id, key: out.key };
      if (!this.gone) this.setState({ cbBusy: false, cbDone: true, cbTry: false, cbRef: 'CB-' + String(out.id).padStart(4, '0'), cbWhenText: when });
    } catch (e) {
      if (this.gone) return;
      this.setState({ cbBusy: false, cbMsg: e.message, cbTry: true });
      if (e.status === 409) { this.setState({ slot: -1 }); this.loadAv(); }
    }
  }
  // Only the fields the widget shows, in the shapes it expects.
  clean(o) {
    const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
    const a = { text: str(o && o.text, 2000).trim() || 'Sorry, I have no answer to that. A person from the team can help.' };
    const c = o && o.card;
    if (c && typeof c === 'object' && str(c.name, 80)) {
      a.card = { area: str(c.area, 40), name: str(c.name, 80), price: str(c.price, 24), unit: str(c.unit, 60), days: str(c.days, 24),
        incl: Array.isArray(c.incl) ? c.incl.filter((x) => typeof x === 'string').map((x) => x.slice(0, 120)).slice(0, 4) : [],
        color: /^#[0-9A-Fa-f]{6}$/.test(c.color) ? c.color : '#B5532F', href: /^[A-Za-z0-9_]+\.dc\.html$/.test(c.href) ? c.href : 'Services.dc.html' };
    }
    if (str(o.src, 80)) a.src = str(o.src, 80);
    let chips = Array.isArray(o.chips) ? o.chips.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 60)).slice(0, 4) : [];
    if (o.start) chips = [FORM].concat(chips.filter((x) => !/start this project/i.test(x))).slice(0, 3);
    if (chips.length) a.chips = chips;
    if (o.person) a.person = true;
    if (o.tab === 1 || o.tab === 2) a.tab = o.tab;
    if (typeof o.message_id === 'number') a.mid = o.message_id;
    return a;
  }
  reply(a, then) {
    const fid = ++this.mid;
    const n = a.text.split(' ').length;
    this.setState({ typing: false, msgs: this.state.msgs.concat([Object.assign({ id: fid, who: 'fin', time: this.now() }, a)]), stream: { id: fid, n: 0 } });
    clearInterval(this.st);
    this.st = setInterval(() => { const s = this.state.stream; if (!s) { clearInterval(this.st); return; } if (s.n >= n) { clearInterval(this.st); this.setState({ stream: null }); } else this.setState({ stream: { id: s.id, n: s.n + 1 } }); }, 45);
    if (a.tab) this.tm.push(setTimeout(() => { this.openTab(a.tab); if (then) then(); }, 1500 + n * 45));
  }
  rateMsg(m, v) {
    this.setState({ rate: Object.assign({}, this.state.rate, { [m.id]: v }) });
    if (m.mid && this.sid) api('POST', '/assistant/rate', { message_id: m.mid, session_id: this.sid, value: v === 'up' ? 1 : -1 }).catch(() => {});
  }
  chip(n) {
    const last = this.state.msgs[this.state.msgs.length - 1];
    if (n === 'Track my order') this.openTab(2);
    else if (n === FORM) this.go(pageUrl('Request'));
    else if (n === 'Try again' && last && last.retry) { this.setState({ msgs: this.state.msgs.slice(0, -2) }, () => this.ask(last.retry)); }
    else this.ask(n);
  }
  go(url) {
    this.setState({ open: false });
    if (this.props.router) this.props.router.push(url); else window.location.assign(url);
  }
  answer(q) {
    const t = q.toLowerCase();
    const C = {
      web: { area: 'Development', name: 'Business Website', price: '$900', unit: 'up to 5 pages', days: '10 days', incl: ['Contact form and basic SEO', 'Works on phones', '2 rounds of changes'], color: '#B5532F', href: 'SvcBusinessWebsite.dc.html' },
      bot: { area: 'AI', name: 'Website AI Chatbot', price: '$1,200', unit: 'answers from your documents', days: '14 days', incl: ['Trained on your own documents', 'Chat widget for your site', 'Monthly report'], color: '#5E4A7A', href: 'SvcWebsiteAIChatbot.dc.html' },
      logo: { area: 'Design', name: 'Logo and Brand Kit', price: '$300', unit: '3 logo ideas', days: '7 days', incl: ['Colours and fonts', 'Short brand guide', '2 rounds of changes'], color: '#38668F', href: 'SvcLogoandBrandKit.dc.html' },
      reel: { area: 'Video', name: 'Short-form Reel Pack', price: '$200', unit: 'for 5 reels', days: '4 days', incl: ['Captions and music', 'Vertical for Reels and Shorts', 'Ready to post'], color: '#5A6B44', href: 'SvcShortformReelPack.dc.html' }
    };
    if (/person|human|someone|agent|manager|talk to/.test(t)) return { text: 'Of course. Amina from the team can call you, or you can ring the studio now.', person: true, chips: ['How much is a website?', 'Track my order'] };
    if (/call me|call back|callback/.test(t)) return { text: 'Sure. I\'ve opened the call-back booking for you. Pick a time that suits you.', tab: 1 };
    if (/order|track|status|dw-/.test(t)) return { text: 'You can check any order with its number. I\'ve opened order tracking for you.', tab: 2 };
    if (/chat ?bot|ai|voice|agent like/.test(t)) return { text: 'A website chatbot that answers from your own documents is $1,200 and takes about two weeks.', card: C.bot, src: 'Price list', chips: ['What about a phone agent?', 'Do I need to give you documents?', 'Start this project'] };
    if (/phone agent/.test(t)) return { text: 'An AI phone agent like me is $2,800 and takes about three weeks, including your phone number setup and a dashboard.', src: 'Price list', chips: ['Talk to a person', 'How long does it take?'] };
    if (/video|edit|reel/.test(t)) return { text: 'For social media, a pack of five short reels is $200. Longer YouTube edits are $40 per finished minute.', card: C.reel, src: 'Price list', chips: ['What about podcasts?', 'How long does it take?'] };
    if (/podcast/.test(t)) return { text: 'A podcast episode edit is $90 and usually takes three days, including noise cleanup and an intro.', src: 'Price list', chips: ['Start this project', 'Talk to a person'] };
    if (/logo|brand|design/.test(t)) return { text: 'The Logo and Brand Kit is $300 and takes about a week. You get three logo ideas to choose from.', card: C.logo, src: 'Price list', chips: ['Social media templates?', 'Start this project'] };
    if (/how long|time|when|fast|deliver|rush/.test(t)) return { text: 'Most projects take 5 to 21 working days after the 50% advance. A landing page is about 5 days, an online store about 14. Rush delivery is about 40% faster for 25% more.', src: 'Services FAQ', chips: ['How do I pay?', 'Talk to a person'] };
    if (/pay|advance|bank|deposit/.test(t)) return { text: 'We take bank transfer. Half is paid to start, and the rest on delivery.', src: 'Payment policy', chips: ['Do you give refunds?', 'Start this project'] };
    if (/refund|money back/.test(t)) return { text: 'The advance is refunded in full if work hasn\'t started. After that, Amina decides case by case. Want me to connect you?', src: 'Payment policy', chips: ['Talk to a person'] };
    if (/document/.test(t)) return { text: 'Yes. You send us your FAQs, price lists or policies as PDFs or Word files, and the chatbot answers only from those.', src: 'Services FAQ', chips: ['Start this project'] };
    if (/start this project|start a project/.test(t)) return { text: 'Great. The project form takes about two minutes, and Amina replies within one working day. You can open it below.', chips: ['Talk to a person'] };
    if (/shop|store|e-?commerce|sell online/.test(t)) return { text: 'Yes. An online store with products, cart, checkout and order emails is $2,400 and takes about 14 working days.', card: { area: 'Development', name: 'E-commerce Store', price: '$2,400', unit: 'up to 50 products', days: '14 days', incl: ['Cart, checkout and payments', 'Order emails', 'Training call'], color: '#B5532F', href: 'SvcEcommerceStore.dc.html' }, src: 'Price list', chips: ['How do I pay?', 'Start this project'] };
    if (/web|site|landing/.test(t)) return { text: 'A Business Website is $900 for up to five pages and takes about ten working days. A one-page landing page is $450.', card: C.web, src: 'Price list', chips: ['Can I add an online shop?', 'How do I pay?', 'Start this project'] };
    if (/price|cost|how much|cheap|\$/.test(t)) return { text: 'It depends on what you need. A landing page is $450, a brand kit $300 and a reel pack $200. What are you planning?', src: 'Price list', chips: ['A website', 'A logo', 'An AI chatbot', 'Videos'] };
    if (/hi|hello|salam|hey/.test(t)) return { text: 'Hello! I can give you prices, delivery times and order updates, or book a call with the team.', chips: ['How much is a website?', 'Track my order', 'Talk to a person'] };
    return { text: 'I\'m not sure about that one. I can give prices and timings, track an order, or pass you to a person who can help.', chips: ['Talk to a person', 'See all prices'] };
  }
  async ask(q) {
    const text = (q || '').trim();
    if (!text || this.state.typing) return;
    const guess = this.answer(text);
    const id = ++this.mid;
    const conv = this.conv;
    this.setState({ msgs: this.state.msgs.concat([{ id: id, who: 'me', text: text, time: this.now() }]), typing: true, typingLabel: guess.card || guess.src === 'Price list' ? 'Checking the price list' : guess.src ? 'Looking it up' : 'Writing', draft: '', gen: this.state.gen + 1 });
    const wait = new Promise((r) => this.tm.push(setTimeout(r, 900 + Math.min(900, text.length * 12))));
    let a;
    try {
      const out = await api('POST', '/assistant', { message: text, session_id: this.sid, page: window.location.pathname });
      if (conv !== this.conv) return;
      if (out && typeof out.session_id === 'string') this.sid = out.session_id;
      a = this.clean(out || {});
    } catch (e) {
      a = { text: 'Sorry, I could not answer just now. ' + e.message, person: true, chips: ['Try again'], retry: text };
    }
    await wait;
    if (this.gone || conv !== this.conv) return;
    // "Where is DW-2026-0042?": open order tracking and look it up
    const num = /\bDW[-\s]?\d{4}[-\s]?\d{4}\b/i.exec(text);
    this.reply(a, a.tab === 2 && num ? () => this.track(num[0]) : null);
  }
  renderVals() {
    const PX = pricer(this.context);
    const s = this.state;
    const P = {
      chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
      phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7',
      box: 'M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
      tag: 'M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8zM7 7h.01',
      spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8',
      user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z'
    };
    const tabX = ['0%', '33.333%', '66.666%'];
    const inChat = s.msgs.length > 0;
    const last = s.msgs.length ? s.msgs[s.msgs.length - 1] : null;
    const chipsList = !inChat ? [] : last && last.who === 'fin' && !s.stream && last.chips ? last.chips : [];
    const anim = s.gen % 2 ? 'afInB' : 'afIn';
    const msgs = s.msgs.map((m, i) => {
      const fin = m.who === 'fin';
      const prev = s.msgs[i - 1];
      const firstOfGroup = !prev || prev.who !== m.who;
      const streaming = s.stream && s.stream.id === m.id;
      const words = m.text.split(' ');
      const done = !streaming;
      const r = s.rate[m.id];
      return {
        fin, mine: !fin,
        words: words.map((w, k) => ({ t: w + (k < words.length - 1 ? ' ' : ''), s: streaming ? (k < s.stream.n ? 'animation:afWord .25s ease-out both' : 'display:none') : '' })),
        wrap: 'display:flex;align-items:flex-end;gap:8px;margin-top:' + (firstOfGroup ? 10 : 2) + 'px;' + (fin ? '' : 'justify-content:flex-end;') + 'animation:' + anim + ' .35s cubic-bezier(.2,.8,.2,1) both',
        av: 'width:28px;height:28px;flex:none;border-radius:10px;background:#1C1B19;display:flex;align-items:center;justify-content:center;margin-bottom:22px;visibility:' + (firstOfGroup ? 'visible' : 'hidden'),
        col: 'display:flex;flex-direction:column;gap:6px;max-width:' + (fin ? '86%' : '80%') + ';align-items:' + (fin ? 'flex-start' : 'flex-end') + ';' + (fin && (m.card || m.person) ? 'width:86%' : ''),
        bubble: 'padding:11px 14px;font-size:14px;line-height:21px;white-space:pre-wrap;' + (fin ? 'background:#FFFFFF;color:#141413;border:1px solid #E8E6DC;border-radius:18px 18px 18px 6px' : 'background:#1C1B19;color:#FAF9F5;border-radius:18px 18px 6px 18px'),
        hasCard: !!m.card && done, hasPerson: !!m.person && done,
        cardTop: m.card ? 'display:flex;flex-direction:column;gap:2px;padding:12px 14px;color:#FFFFFF;background:linear-gradient(120deg,' + m.card.color + ',' + m.card.color + 'CC)' : '',
        cardArea: m.card ? m.card.area : '', cardName: m.card ? m.card.name : '', cardPrice: m.card ? m.card.price : '', cardUnit: m.card ? m.card.unit : '',
        cardDays: m.card ? m.card.days : '', cardIncl: m.card ? m.card.incl : [], cardHref: m.card ? m.card.href : '#',
        time: (fin ? 'Fin · ' : '') + m.time, hasSrc: fin && !!m.src && done, src: m.src ? 'From our ' + m.src.toLowerCase() : '',
        meta: 'display:flex;align-items:center;gap:8px;width:100%;font-size:11px;color:#8B897F;padding:0 4px;' + (fin ? '' : 'justify-content:flex-end'),
        canRate: fin && done && !r && !!m.mid, rated: fin && !!r, ratedText: r === 'up' ? 'Thanks for the feedback' : 'Thanks, we\'ll improve this',
        upOn: String(r === 'up'), downOn: String(r === 'down'),
        up: () => this.rateMsg(m, 'up'), down: () => this.rateMsg(m, 'down'),
        upStyle: 'width:24px;height:24px;padding:0;border:0;border-radius:7px;background:transparent;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;color:#5E5D59',
        downStyle: 'width:24px;height:24px;padding:0;border:0;border-radius:7px;background:transparent;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;color:#5E5D59'
      };
    });
    const hr = new Date().getHours();
    const site = this.context || DEFAULT_SITE;
    // the next three open days from the opening hours in Settings; earlier and booked times show as taken
    const DD = bookingDays(site, s.av, { count: 3, slots: chatSlots, fromToday: true, pastTaken: true, ms: s.now });
    const WL = { Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday' };
    const DAYS = DD.map((d) => [d.k === 0 ? 'Today' : d.k === 1 ? 'Tomorrow' : WL[d.w], d.k <= 1 ? d.w + ' ' + d.n + ' ' + d.mon : d.n + ' ' + d.mon]);
    const di = Math.min(s.day, Math.max(0, DD.length - 1));
    const cd = DD[di] || null;
    const SLOTS = cd ? cd.slots.map((x) => x.t) : [];
    const pick = cd && s.slot >= 0 && cd.slots[s.slot] && !cd.slots[s.slot].taken ? cd.slots[s.slot].t : '';
    const dayWord = cd ? (cd.k <= 1 ? DAYS[di][0].toLowerCase() : DAYS[di][0]) : '';
    const okPhone = s.cbPhone.replace(/\D/g, '').length >= 10;
    // the order from the dashboard; the step names and colours are the order tracker's
    const PILL = [['New', '#E4EEF7', '#38668F'], ['Confirmed', '#EEF3E8', '#3F4B30'], ['In progress', '#FBEDE6', '#8A3E22'], ['In review', '#F3EEF8', '#5E4A7A'], ['Delivered', '#5A6B44', '#FFFFFF']];
    const od = s.found && s.order ? s.order : null;
    const ost = od ? Math.max(0, Math.min(4, Number(od.stage) || 0)) : 0;
    const onote = od ? String(od.note || '').trim() : '';
    const f = od ? { step: ost, status: PILL[ost][0], bg: PILL[ost][1], fg: PILL[ost][2], name: od.service || 'Your project', who: od.coord || 'The DeepWork team', ini: od.ini || 'DW',
      note: !onote || /[.!?]$/.test(onote) ? onote : onote + '.', eta: od.eta || 'To be confirmed' } : null;
    const STEPS = ['New', 'Confirmed', 'Making', 'Review', 'Done'];
    const canSend = s.draft.trim().length > 0 && !s.typing;
    return {
      open: s.open, openStr: String(s.open), bubble: s.bubble && !s.open, unread: s.unread && !s.open,
      hideBubble: () => this.setState({ bubble: false }),
      bubblePrice: () => { this.setState({ open: true, bubble: false, unread: false, tab: 0 }); this.ask('How much is a website?'); },
      bubbleCall: () => { this.setState({ open: true, bubble: false, unread: false }); this.openTab(1); },
      toggle: () => this.setState({ open: !s.open, bubble: false, unread: false }), close: () => this.setState({ open: false }),
      restart: () => { clearInterval(this.st); this.tm.forEach(clearTimeout); this.conv += 1; this.sid = null; this.setState({ msgs: [], typing: false, stream: null, rate: {}, tab: 0, draft: '' }); },
      onKey: (e) => { if (e.key === 'Escape' && s.open) this.setState({ open: false }); },
      statusLine: s.typing ? 'Writing a reply…' : 'Online · usually replies in about a second',
      fabLabel: s.open ? 'Close the chat' : 'Ask Fin, our AI assistant', fabText: s.open ? 'Close' : 'Ask Fin',
      fabDot: 'width:40px;height:40px;border-radius:50%;background:#D97757;display:inline-flex;align-items:center;justify-content:center;gap:2.5px;' + (s.open ? '' : 'animation:afRing 2s ease-out infinite'),
      fabBars: Array.from({ length: 4 }, (_, k) => 'width:3px;height:16px;border-radius:2px;background:#1C1B19;transform-origin:center;animation:afWave ' + (0.7 + k * 0.15) + 's ease-in-out ' + (k * 0.1) + 's infinite'),
      tabs: [['Chat', P.chat], ['Call me back', P.phone], ['Track order', P.box]].map(([n, icon], i) => ({ n, icon, on: String(i === s.tab), pick: () => this.openTab(i),
        style: 'position:relative;z-index:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;border:0;background:transparent;cursor:pointer;font-size:13px;font-weight:600;transition:color .2s;color:' + (i === s.tab ? '#141413' : '#A8A69D') })),
      tabInk: 'position:absolute;top:0;bottom:0;width:33.333%;border-radius:14px 14px 0 0;background:#FAF9F5;transition:left .35s cubic-bezier(.2,.8,.2,1);left:' + tabX[s.tab],
      tChat: s.tab === 0, tCall: s.tab === 1, tTrack: s.tab === 2,
      home: !inChat, inChat,
      hello: hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening',
      actions: [
        ['Get a price', 'From ' + PX.money(PX.low(CODES, 40) || 40) + ', in seconds', P.tag, '#FBEDE6', '#8A3E22', () => this.ask('What are your prices?')],
        ['Start a project', 'Tell us what you need', P.spark, '#EEF3E8', '#3F4B30', () => this.ask('I want to start a project')],
        ['Track an order', 'With your order number', P.box, '#E4EEF7', '#38668F', () => this.openTab(2)],
        ['Talk to a person', 'Call or book a time', P.user, '#F3EEF8', '#5E4A7A', () => this.ask('I want to talk to a person')]
      ].map(([n, sub, icon, bg, fg, go]) => ({ n, sub, icon, go, tile: 'width:32px;height:32px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;background:' + bg + ';color:' + fg })),
      popular: ['How much is a website?', 'How long does a project take?', 'Can you build an AI chatbot?', 'How do I pay?'].map((n) => ({ n, ask: () => this.ask(n) })),
      msgs, typing: s.typing, typingLabel: s.typingLabel + '…',
      hasChips: chipsList.length > 0,
      chips: (inChat ? chipsList : ['How much is a website?', 'Track my order', 'Talk to a person']).map((n) => ({ n, ask: () => this.chip(n) })),
      draft: s.draft, setDraft: (e) => this.setState({ draft: e.target.value }),
      draftKey: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.ask(s.draft); } },
      focusOn: () => this.setState({ focus: true }), focusOff: () => this.setState({ focus: false }),
      send: (e) => { e.preventDefault(); this.ask(s.draft); },
      composer: 'display:flex;align-items:flex-end;gap:8px;padding:10px 8px 8px 14px;border-radius:18px;background:#FFFFFF;transition:border-color .2s,box-shadow .2s;border:1.5px solid ' + (s.focus ? '#141413' : '#E8E6DC') + ';box-shadow:' + (s.focus ? '0 0 0 4px rgba(217,119,87,.18)' : '0 1px 2px rgba(20,20,19,.04)'),
      sendBtn: 'width:36px;height:36px;flex:none;border:0;border-radius:12px;display:inline-flex;align-items:center;justify-content:center;transition:background-color .2s,transform .2s;cursor:' + (canSend ? 'pointer' : 'default') + ';background:' + (canSend ? '#B5532F' : '#EDEAE2') + ';color:' + (canSend ? '#FFFFFF' : '#A8A69D') + ';transform:scale(' + (canSend ? 1 : 0.94) + ')',
      goCall: () => this.openTab(1),
      days: DAYS.map(([n, sub], i) => ({ n, sub, on: String(i === di), pick: () => this.setState({ day: i, slot: -1, cbMsg: '' }),
        style: 'display:flex;flex-direction:column;align-items:center;gap:1px;min-height:50px;justify-content:center;border-radius:12px;cursor:pointer;transition:all .15s;' + (i === s.day ? 'background:#141413;color:#FAF9F5;border:1.5px solid #141413' : 'background:#FFFFFF;color:#141413;border:1.5px solid #E8E6DC') })),
      slots: SLOTS.map((n, i) => { const off = cd.slots[i].taken; const on = i === s.slot && !off;
        return { n, on: String(on), offStr: String(off), pick: () => { if (!off) this.setState({ slot: i, cbMsg: '' }); },
          style: 'min-height:42px;border-radius:12px;font-size:13px;font-weight:600;font-family:JetBrains Mono,monospace;transition:all .15s;cursor:' + (off ? 'not-allowed' : 'pointer') + ';' + (off ? 'background:#F2EFE8;color:#B5B2A7;border:1.5px solid #F2EFE8;text-decoration:line-through' : on ? 'background:#D97757;color:#1C1B19;border:1.5px solid #D97757' : 'background:#FFFFFF;color:#141413;border:1.5px solid #E8E6DC') }; }),
      topics: TOP.map((n, i) => ({ n, on: String(i === s.topic), pick: () => this.setState({ topic: i }),
        style: 'height:32px;padding:0 12px;border-radius:999px;font-size:12px;font-weight:600;cursor:pointer;transition:all .15s;' + (i === s.topic ? 'background:#FBEDE6;color:#8A3E22;border:1px solid #E8A88E' : 'background:#FFFFFF;color:#5E5D59;border:1px solid #E8E6DC') })),
      cbPhoneIn: s.cbPhone, setCbPhone: (e) => this.setState({ cbPhone: e.target.value, cbMsg: '' }),
      cbStyle: 'height:46px;padding:0 14px;border-radius:12px;background:#FFFFFF;font-size:14px;font-family:JetBrains Mono,monospace;border:1.5px solid ' + (s.cbTry && !okPhone ? '#9E2F1F' : '#D1CFC5'),
      cbErr: !cd || !!s.cbMsg || (s.cbTry && (!pick || !okPhone)),
      cbErrText: !cd ? 'No call-back times are open right now. Call us instead.' : s.cbMsg || (!pick ? 'Pick a time first.' : 'Enter a phone number with at least 10 digits.'),
      bookLabel: s.cbBusy ? 'Booking…' : pick ? 'Book ' + dayWord + ' at ' + pick : 'Book the call back',
      book: () => { if (s.cbBusy || !cd) return; if (pick && okPhone) this.bookCb(cd, pick, dayWord + ', ' + pick); else this.setState({ cbTry: true }); },
      cbAgain: () => { this.setState({ cbDone: false, cbTry: false, cbMsg: '', slot: -1 }); this.openTab(1); },
      cbDone: s.cbDone, cbForm: !s.cbDone, cbWhen: s.cbWhenText, cbPhone: s.cbPhone, cbRef: s.cbRef,
      cbTopicText: TOP[s.topic], cbDoneText: 'A person from the team will ring you. We\'ll send a text 15 minutes before.',
      ord: s.ord, setOrd: (e) => this.setState({ ord: e.target.value, bad: false, ordMsg: '' }),
      ordStyle: 'width:100%;box-sizing:border-box;height:46px;padding:0 14px;border-radius:12px;background:#FFFFFF;font-family:JetBrains Mono,monospace;font-size:14px;letter-spacing:.02em;border:1.5px solid ' + (s.bad ? '#9E2F1F' : '#D1CFC5'),
      track: (e) => { e.preventDefault(); if (!s.searching) this.track(s.ord); },
      showRecent: !f && !s.searching && !!(s.samples && s.samples.length), recent: (s.samples || []).map((n) => ({ n, pick: () => this.track(n) })),
      searching: s.searching, hasOrd: !!f, ordBad: s.bad,
      ordBadText: s.ordMsg || 'No order with that number. Check your confirmation email, or ask Fin in the chat.',
      oHref: 'TrackOrder.dc.html' + (s.found ? '?id=' + encodeURIComponent(s.found) : ''),
      oId: s.found || '', oStatus: f ? f.status : '', oName: f ? f.name : '', oNote: f ? f.note : '', oWho: f ? f.who : '', oWhoIni: f ? f.ini : '', oEta: f ? f.eta : '',
      oPill: f ? 'display:inline-flex;align-items:center;height:24px;padding:0 9px;border-radius:999px;font-size:12px;font-weight:600;background:' + f.bg + ';color:' + f.fg : '',
      oFill: 'position:absolute;left:8px;top:8px;height:2px;background:#D97757;transform-origin:left;animation:afBar .7s cubic-bezier(.2,.8,.2,1) .2s both;width:calc((100% - 16px) * ' + (f ? f.step / 4 : 0) + ')',
      oSteps: STEPS.map((n, i) => { const done = f && i < f.step, cur = f && i === f.step;
        return { n, dot: 'position:relative;z-index:1;width:18px;height:18px;box-sizing:border-box;border-radius:50%;border:2px solid ' + (done || cur ? '#D97757' : '#E8E6DC') + ';background:' + (done ? '#D97757' : '#FFFFFF') + ';' + (cur ? 'box-shadow:0 0 0 4px rgba(217,119,87,.2)' : ''),
          lab: 'font-size:11px;text-align:center;font-weight:' + (cur ? 700 : 500) + ';color:' + (cur ? '#141413' : '#8B897F') }; })
    };
  }
}

const CSS = "body{margin:0}\n@keyframes afPop{0%{opacity:0;transform:translateY(14px) scale(.92)}100%{opacity:1;transform:none}}\n@keyframes afPanel{from{opacity:0;transform:translateY(22px) scale(.96)}to{opacity:1;transform:none}}\n@keyframes afWave{0%,100%{transform:scaleY(.25)}50%{transform:scaleY(1)}}\n@keyframes afIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}\n@keyframes afInB{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}\n@keyframes afWord{from{opacity:0;filter:blur(2px)}to{opacity:1;filter:none}}\n@keyframes afDot{0%,60%,100%{transform:translateY(0);opacity:.35}30%{transform:translateY(-4px);opacity:1}}\n@keyframes afRing{0%{box-shadow:0 0 0 0 rgba(217,119,87,.5)}100%{box-shadow:0 0 0 14px rgba(217,119,87,0)}}\n@keyframes afOrb{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}\n@keyframes afSpin{to{transform:rotate(360deg)}}\n@keyframes afCheck{from{stroke-dashoffset:30}to{stroke-dashoffset:0}}\n@keyframes afBar{from{transform:scaleX(0)}to{transform:scaleX(1)}}\n@keyframes afShine{from{background-position:200% 0}to{background-position:-200% 0}}\n.af button,.af input,.af textarea{font:inherit;color:inherit}\n.af :focus-visible{outline:3px solid #D97757;outline-offset:2px;border-radius:10px}\n.af input:focus,.af textarea:focus{outline:none}\n.af .fab{transition:transform .25s cubic-bezier(.2,.8,.2,1),box-shadow .25s}\n.af .fab:hover{transform:translateY(-3px);box-shadow:0 24px 48px rgba(20,20,19,.34)}\n.af .hb{transition:background-color .15s,color .15s}.af .hb:hover{background:#2F2E2A;color:#FAF9F5}\n.af .chip{transition:background-color .15s,border-color .15s,transform .15s}.af .chip:hover{background:#FBEDE6;border-color:#E8A88E;transform:translateY(-1px)}\n.af .act{transition:transform .2s cubic-bezier(.2,.8,.2,1),box-shadow .2s,border-color .2s}.af .act:hover{transform:translateY(-2px);box-shadow:0 10px 22px rgba(20,20,19,.08);border-color:#DEDBD0}\n.af .row{transition:background-color .15s}.af .row:hover{background:#F6F4EE}\n.af .thumb{opacity:.55;transition:opacity .15s,background-color .15s}.af .thumb:hover{opacity:1;background:#F2EFE8}\n.af .log::-webkit-scrollbar{width:6px}.af .log::-webkit-scrollbar-thumb{background:#DEDBD0;border-radius:6px}\n@media (prefers-reduced-motion: reduce){.af *{animation:none!important;transition:none!important}}";

class AskDeeView extends Component {
  render() {
    const __dc = Object.assign(this.renderVals() || {}, siteVals(this.context));
    return (<>
      <DcStyle css={CSS} />
      <div className="af" onKeyDown={__dc.onKey} style={{ position: "fixed", right: "24px", bottom: "24px", zIndex: "60", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "14px", fontFamily: "Inter, Arial, sans-serif", color: "#141413" }}>{(__dc.bubble) ? (<><div role="status" style={{ position: "relative", width: "290px", padding: "14px", borderRadius: "20px 20px 6px 20px", background: "#FFFFFF", border: "1px solid #E8E6DC", boxShadow: "0 18px 44px rgba(20,20,19,.16)", display: "flex", flexDirection: "column", gap: "10px", animation: "afPop .5s cubic-bezier(.2,.8,.2,1) both" }}><div style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}><span style={{ width: "32px", height: "32px", flex: "none", borderRadius: "11px", background: "#1C1B19", display: "flex", alignItems: "center", justifyContent: "center" }} aria-hidden="true"><svg width="18" height="18" viewBox="0 0 100 100"><circle cx="50" cy="50" r="36" fill="none" stroke="#D97757" strokeWidth="16" strokeLinecap="round" strokeDasharray="180 226" transform="rotate(-90 50 50)" /><circle cx="29" cy="21" r="8" fill="#F1B49C" /></svg></span><span style={{ flex: "1", fontSize: "14px", lineHeight: "21px", paddingRight: "22px" }}><b style={{ fontWeight: "600" }}>Fin</b><br />Hi there. I can price anything on this page in a few seconds, or book you a call with the team.</span></div><div style={{ display: "flex", gap: "6px", paddingLeft: "42px" }}><button type="button" className="chip" onClick={__dc.bubblePrice} style={{ height: "30px", padding: "0 11px", borderRadius: "999px", border: "1px solid #F1B49C", background: "#FFFFFF", fontSize: "12px", fontWeight: "600", color: "#8A3E22", cursor: "pointer" }}>Get a price</button><button type="button" className="chip" onClick={__dc.bubbleCall} style={{ height: "30px", padding: "0 11px", borderRadius: "999px", border: "1px solid #E8E6DC", background: "#FFFFFF", fontSize: "12px", fontWeight: "600", color: "#3D3D3A", cursor: "pointer" }}>Call me back</button></div><button type="button" onClick={__dc.hideBubble} aria-label="Dismiss message" style={{ position: "absolute", right: "8px", top: "8px", width: "28px", height: "28px", border: "0", borderRadius: "9px", background: "transparent", cursor: "pointer", color: "#8B897F", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button></div></>) : null}{(__dc.open) ? (<><div role="dialog" aria-label="Chat with Fin" style={{ width: "400px", maxWidth: "calc(100vw - 32px)", height: "640px", maxHeight: "calc(100vh - 110px)", display: "flex", flexDirection: "column", borderRadius: "28px", overflow: "hidden", background: "#FAF9F5", border: "1px solid #E8E6DC", boxShadow: "0 34px 90px rgba(20,20,19,.28), 0 2px 6px rgba(20,20,19,.06)", animation: "afPanel .45s cubic-bezier(.2,.8,.2,1) both", transformOrigin: "bottom right" }}><div style={{ position: "relative", background: "#1C1B19", color: "#FAF9F5", padding: "16px 16px 0", overflow: "hidden" }}><span aria-hidden="true" style={{ position: "absolute", right: "-60px", top: "-80px", width: "220px", height: "220px", borderRadius: "50%", background: "radial-gradient(circle, rgba(217,119,87,.28), rgba(217,119,87,0) 70%)" }} /><div style={{ position: "relative", display: "flex", alignItems: "center", gap: "12px" }}><span style={{ position: "relative", width: "46px", height: "46px", flex: "none" }} aria-hidden="true"><span style={{ position: "absolute", inset: "0", borderRadius: "16px", background: "#2A2925", animation: "afOrb 3.2s ease-in-out infinite" }} /><svg width="46" height="46" viewBox="0 0 46 46" style={{ position: "absolute", inset: "0", animation: "afSpin 9s linear infinite" }}><circle cx="23" cy="23" r="20" fill="none" stroke="#D97757" strokeWidth="1.5" strokeDasharray="3 6" opacity=".6" /></svg><span style={{ position: "absolute", inset: "0", display: "flex", alignItems: "center", justifyContent: "center" }}><svg width="24" height="24" viewBox="0 0 100 100"><circle cx="50" cy="50" r="36" fill="none" stroke="#D97757" strokeWidth="15" strokeLinecap="round" strokeDasharray="180 226" transform="rotate(-90 50 50)" /><circle cx="29" cy="21" r="8" fill="#F1B49C" /></svg></span><span style={{ position: "absolute", right: "-2px", bottom: "-2px", width: "13px", height: "13px", borderRadius: "50%", background: "#9AB07D", border: "3px solid #1C1B19" }} /></span><span style={{ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "2px" }}><span style={{ display: "flex", alignItems: "baseline", gap: "8px" }}><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "20px", lineHeight: "24px" }}>Fin</span><span style={{ fontSize: "11px", fontWeight: "600", color: "#F1B49C" }}>AI assistant</span></span><span style={{ fontSize: "12px", color: "#A8A69D" }}>{dcInterp(__dc.statusLine)}</span></span><DcLink href={__dc.siteTel} className="hb" aria-label={'Call DeepWork on ' + __dc.sitePhone} style={{ width: "38px", height: "38px", borderRadius: "12px", background: "#262522", color: "#C9C7BE", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" /></svg></DcLink><button type="button" className="hb" onClick={__dc.restart} aria-label="Start a new chat" style={{ width: "38px", height: "38px", border: "0", borderRadius: "12px", background: "#262522", color: "#C9C7BE", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" /></svg></button><button type="button" className="hb" onClick={__dc.close} aria-label="Close chat" style={{ width: "38px", height: "38px", border: "0", borderRadius: "12px", background: "#262522", color: "#C9C7BE", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14" /></svg></button></div><div role="tablist" aria-label="What do you need" style={{ position: "relative", display: "grid", gridTemplateColumns: "repeat(3, 1fr)", marginTop: "14px" }}>{dcList(__dc.tabs).map((t, $index) => (<React.Fragment key={$index}><button type="button" role="tab" aria-selected={t?.on} onClick={t?.pick} style={dcStyle(t?.style)}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={t?.icon} /></svg>{dcInterp(t?.n)}</button></React.Fragment>))}<span aria-hidden="true" style={dcStyle(__dc.tabInk)} /></div></div>{(__dc.tChat) ? (<>{(__dc.home) ? (<><div className="log" style={{ flex: "1", overflowY: "auto", padding: "20px 16px 12px", display: "flex", flexDirection: "column", gap: "16px", animation: "afIn .35s ease both" }}><div style={{ display: "flex", flexDirection: "column", gap: "4px" }}><span style={{ fontSize: "13px", color: "#6F6E68" }}>{dcInterp(__dc.hello)}</span><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "28px", lineHeight: "32px", letterSpacing: "-0.01em" }}>What can I help you with?</span></div><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>{dcList(__dc.actions).map((a, $index) => (<React.Fragment key={$index}><button type="button" className="act" onClick={a?.go} style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "10px", minHeight: "96px", padding: "12px", borderRadius: "16px", border: "1px solid #E8E6DC", background: "#FFFFFF", cursor: "pointer", textAlign: "left" }}><span style={dcStyle(a?.tile)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={a?.icon} /></svg></span><span style={{ display: "flex", flexDirection: "column", gap: "1px" }}><span style={{ fontSize: "14px", fontWeight: "600" }}>{dcInterp(a?.n)}</span><span style={{ fontSize: "12px", color: "#6F6E68" }}>{dcInterp(a?.sub)}</span></span></button></React.Fragment>))}</div><div style={{ display: "flex", flexDirection: "column", borderRadius: "16px", background: "#FFFFFF", border: "1px solid #E8E6DC", overflow: "hidden" }}><span style={{ padding: "12px 14px 6px", fontSize: "12px", fontWeight: "700", color: "#8B897F" }}>People often ask</span>{dcList(__dc.popular).map((p, $index) => (<React.Fragment key={$index}><button type="button" className="row" onClick={p?.ask} style={{ display: "flex", alignItems: "center", gap: "10px", minHeight: "44px", padding: "0 14px", border: "0", borderTop: "1px solid #F0EEE7", background: "transparent", cursor: "pointer", textAlign: "left", fontSize: "14px" }}><span style={{ flex: "1" }}>{dcInterp(p?.n)}</span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#B5B2A7" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg></button></React.Fragment>))}</div></div></>) : null}{(__dc.inChat) ? (<><div className="log" aria-live="polite" style={{ flex: "1", overflowY: "auto", display: "flex", flexDirection: "column-reverse", padding: "12px 16px" }}><div style={{ display: "flex", flexDirection: "column", gap: "4px" }}><div style={{ display: "flex", alignItems: "center", gap: "10px", margin: "4px 0 10px", fontSize: "11px", fontWeight: "600", color: "#8B897F" }}><span style={{ flex: "1", height: "1px", background: "#E8E6DC" }} />Today<span style={{ flex: "1", height: "1px", background: "#E8E6DC" }} /></div>{dcList(__dc.msgs).map((m, $index) => (<React.Fragment key={$index}><div style={dcStyle(m?.wrap)}>{(m?.fin) ? (<><span style={dcStyle(m?.av)} aria-hidden="true"><svg width="14" height="14" viewBox="0 0 100 100"><circle cx="50" cy="50" r="36" fill="none" stroke="#D97757" strokeWidth="16" strokeLinecap="round" strokeDasharray="180 226" transform="rotate(-90 50 50)" /><circle cx="29" cy="21" r="8" fill="#F1B49C" /></svg></span></>) : null}<div style={dcStyle(m?.col)}><div style={dcStyle(m?.bubble)}>{dcList(m?.words).map((w, $index) => (<React.Fragment key={$index}><span style={dcStyle(w?.s)}>{dcInterp(w?.t)}</span></React.Fragment>))}</div>{(m?.hasCard) ? (<><div style={{ width: "100%", borderRadius: "16px", overflow: "hidden", background: "#FFFFFF", border: "1px solid #E8E6DC", animation: "afIn .4s cubic-bezier(.2,.8,.2,1) .15s both" }}><div style={dcStyle(m?.cardTop)}><span style={{ fontSize: "11px", fontWeight: "700", opacity: ".85" }}>{dcInterp(m?.cardArea)}</span><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "19px", lineHeight: "24px" }}>{dcInterp(m?.cardName)}</span></div><div style={{ display: "flex", alignItems: "flex-end", gap: "12px", padding: "12px 14px 4px" }}><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "30px", lineHeight: "30px", fontVariantNumeric: "tabular-nums" }}>{dcInterp(m?.cardPrice)}</span><span style={{ fontSize: "12px", color: "#6F6E68", paddingBottom: "3px" }}>{dcInterp(m?.cardUnit)}</span><span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: "5px", height: "24px", padding: "0 8px", borderRadius: "999px", background: "#F2EFE8", fontSize: "12px", fontWeight: "600", color: "#3D3D3A" }}><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>{dcInterp(m?.cardDays)}</span></div><div style={{ display: "flex", flexDirection: "column", gap: "5px", padding: "8px 14px 12px" }}>{dcList(m?.cardIncl).map((ci, $index) => (<React.Fragment key={$index}><span style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", color: "#3D3D3A" }}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#5A6B44" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>{dcInterp(ci)}</span></React.Fragment>))}</div><div style={{ display: "flex", gap: "6px", padding: "10px 12px 12px", borderTop: "1px dashed #E8E6DC" }}><DcLink href="Request.dc.html" style={{ flex: "1", display: "inline-flex", alignItems: "center", justifyContent: "center", height: "38px", borderRadius: "11px", background: "#B5532F", color: "#FFFFFF", fontSize: "13px", fontWeight: "600", textDecoration: "none" }}>Start this project</DcLink><DcLink href={m?.cardHref} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", height: "38px", padding: "0 12px", borderRadius: "11px", border: "1px solid #E8E6DC", background: "#FFFFFF", color: "#141413", fontSize: "13px", fontWeight: "600", textDecoration: "none" }}>Details</DcLink></div></div></>) : null}{(m?.hasPerson) ? (<><div style={{ width: "100%", display: "flex", flexDirection: "column", gap: "10px", padding: "14px", borderRadius: "16px", background: "#FFFFFF", border: "1px solid #E8E6DC", animation: "afIn .4s cubic-bezier(.2,.8,.2,1) .15s both" }}><div style={{ display: "flex", alignItems: "center", gap: "10px" }}><span style={{ position: "relative", width: "38px", height: "38px", borderRadius: "13px", background: "#F1B49C", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "13px", fontWeight: "700" }}>{__dc.siteOwnerIni}<span style={{ position: "absolute", right: "-2px", bottom: "-2px", width: "11px", height: "11px", borderRadius: "50%", background: "#C99A2E", border: "2px solid #FFFFFF" }} /></span><span style={{ flex: "1", display: "flex", flexDirection: "column", gap: "1px" }}><b style={{ fontSize: "14px", fontWeight: "600" }}>{__dc.siteOwnerName}</b><span style={{ fontSize: "12px", color: "#6F6E68" }}>Studio lead · usually replies within 1 working day</span></span></div><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}><button type="button" onClick={__dc.goCall} style={{ height: "38px", border: "0", borderRadius: "11px", background: "#141413", color: "#FAF9F5", fontSize: "13px", fontWeight: "600", cursor: "pointer" }}>Book a call back</button><DcLink href={__dc.siteTel} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", height: "38px", borderRadius: "11px", border: "1px solid #E8E6DC", color: "#141413", fontSize: "13px", fontWeight: "600", textDecoration: "none" }}>Call us now</DcLink></div></div></>) : null}<div style={dcStyle(m?.meta)}><span>{dcInterp(m?.time)}</span>{(m?.hasSrc) ? (<><span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15zM20 17v5H6.5A2.5 2.5 0 0 1 4 19.5" /></svg>{dcInterp(m?.src)}</span></>) : null}{(m?.mine) ? (<><span style={{ display: "inline-flex", alignItems: "center", gap: "3px", color: "#5A6B44" }}><svg width="14" height="10" viewBox="0 0 28 16" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 8l4.5 4.5L15 4M12 12.5l1 1L22 4" /></svg>Read</span></>) : null}{(m?.canRate) ? (<><span style={{ marginLeft: "auto", display: "inline-flex", gap: "2px" }}><button type="button" className="thumb" onClick={m?.up} aria-label="Helpful answer" aria-pressed={m?.upOn} style={dcStyle(m?.upStyle)}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 10v12M15 5.9 14 10h5.8a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18.4 22H7V10l4.3-8a2.6 2.6 0 0 1 3.7 3.9z" /></svg></button><button type="button" className="thumb" onClick={m?.down} aria-label="Not helpful" aria-pressed={m?.downOn} style={dcStyle(m?.downStyle)}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 14V2M9 18.1 10 14H4.2a2 2 0 0 1-2-2.3l1.4-8A2 2 0 0 1 5.6 2H17v12l-4.3 8a2.6 2.6 0 0 1-3.7-3.9z" /></svg></button></span></>) : null}{(m?.rated) ? (<><span style={{ marginLeft: "auto", color: "#5A6B44", fontWeight: "600" }}>{dcInterp(m?.ratedText)}</span></>) : null}</div></div></div></React.Fragment>))}{(__dc.typing) ? (<><div style={{ display: "flex", alignItems: "flex-end", gap: "8px", marginTop: "6px", animation: "afIn .25s ease both" }}><span style={{ width: "28px", height: "28px", flex: "none", borderRadius: "10px", background: "#1C1B19", display: "flex", alignItems: "center", justifyContent: "center" }} aria-hidden="true"><svg width="14" height="14" viewBox="0 0 100 100" style={{ animation: "afSpin 1.4s linear infinite" }}><circle cx="50" cy="50" r="36" fill="none" stroke="#D97757" strokeWidth="16" strokeLinecap="round" strokeDasharray="180 226" /></svg></span><div style={{ display: "flex", flexDirection: "column", gap: "4px" }}><div role="status" aria-label="Fin is writing" style={{ display: "inline-flex", gap: "4px", padding: "12px 14px", borderRadius: "18px 18px 18px 6px", background: "#FFFFFF", border: "1px solid #E8E6DC", alignSelf: "flex-start" }}><span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "#8B897F", animation: "afDot 1s ease-in-out infinite" }} /><span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "#8B897F", animation: "afDot 1s ease-in-out .15s infinite" }} /><span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "#8B897F", animation: "afDot 1s ease-in-out .3s infinite" }} /></div><span style={{ fontSize: "11px", color: "#8B897F", background: "linear-gradient(90deg, #8B897F 0%, #D97757 50%, #8B897F 100%)", backgroundSize: "200% 100%", WebkitBackgroundClip: "text", backgroundClip: "text", WebkitTextFillColor: "transparent", animation: "afShine 1.6s linear infinite" }}>{dcInterp(__dc.typingLabel)}</span></div></div></>) : null}</div></div></>) : null}<div style={{ padding: "0 12px 12px", display: "flex", flexDirection: "column", gap: "8px" }}>{(__dc.hasChips) ? (<><div style={{ display: "flex", gap: "6px", overflowX: "auto", padding: "2px 0" }}>{dcList(__dc.chips).map((q, $index) => (<React.Fragment key={$index}><button type="button" className="chip" onClick={q?.ask} style={{ flex: "none", height: "32px", padding: "0 12px", borderRadius: "999px", border: "1px solid #F1B49C", background: "#FFFFFF", color: "#8A3E22", fontSize: "12px", fontWeight: "600", cursor: "pointer", whiteSpace: "nowrap" }}>{dcInterp(q?.n)}</button></React.Fragment>))}</div></>) : null}<form onSubmit={__dc.send} style={dcStyle(__dc.composer)}><label style={{ flex: "1", display: "flex" }}><span style={{ position: "absolute", left: "-9999px" }}>Message Fin</span><textarea rows="1" value={__dc.draft} onChange={__dc.setDraft} onKeyDown={__dc.draftKey} onFocus={__dc.focusOn} onBlur={__dc.focusOff} placeholder="Ask about prices, timing or your order" style={{ flex: "1", resize: "none", height: "22px", maxHeight: "88px", padding: "0", border: "0", background: "transparent", fontSize: "14px", lineHeight: "22px" }} /></label><button type="submit" aria-label="Send message" style={dcStyle(__dc.sendBtn)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg></button></form><span style={{ textAlign: "center", fontSize: "11px", color: "#8B897F" }}>Fin is an AI assistant. A person checks every order before work starts.</span></div></>) : null}{(__dc.tCall) ? (<><div className="log" style={{ flex: "1", overflowY: "auto", padding: "18px 16px", display: "flex", flexDirection: "column", gap: "14px", animation: "afIn .3s ease both" }}>{(__dc.cbDone) ? (<><div style={{ flex: "1", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "14px", textAlign: "center", padding: "0 10px" }}><svg width="72" height="72" viewBox="0 0 24 24" fill="none" stroke="#5A6B44" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#EEF3E8" stroke="none" /><path d="M7 12.5l3.2 3.2L17 9" strokeDasharray="30" style={{ animation: "afCheck .5s ease .15s both" }} /></svg><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "24px", lineHeight: "30px" }}>{"Booked for "}{dcInterp(__dc.cbWhen)}</span><span style={{ fontSize: "14px", lineHeight: "22px", color: "#5E5D59" }}>{dcInterp(__dc.cbDoneText)}</span><div style={{ width: "100%", display: "flex", flexDirection: "column", gap: "6px", padding: "12px 14px", borderRadius: "14px", background: "#FFFFFF", border: "1px solid #E8E6DC", textAlign: "left", fontSize: "13px" }}><span style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "#6F6E68" }}>About</span><b style={{ fontWeight: "600" }}>{dcInterp(__dc.cbTopicText)}</b></span><span style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "#6F6E68" }}>Number</span><b style={{ fontWeight: "600", fontFamily: "'JetBrains Mono', monospace", fontSize: "12px" }}>{dcInterp(__dc.cbPhone)}</b></span><span style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "#6F6E68" }}>Reference</span><b style={{ fontWeight: "600", fontFamily: "'JetBrains Mono', monospace", fontSize: "12px" }}>{__dc.cbRef}</b></span></div><button type="button" onClick={__dc.cbAgain} style={{ height: "38px", padding: "0 14px", border: "1px solid #DEDBD0", borderRadius: "11px", background: "#FFFFFF", fontSize: "13px", fontWeight: "600", cursor: "pointer" }}>Change the time</button></div></>) : null}{(__dc.cbForm) ? (<><div style={{ display: "flex", flexDirection: "column", gap: "2px" }}><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "22px" }}>Get a call from the team</span><span style={{ fontSize: "13px", color: "#6F6E68" }}>Pick a time. A person from DeepWork rings you.</span></div><div role="group" aria-label="Day" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "6px" }}>{dcList(__dc.days).map((d, $index) => (<React.Fragment key={$index}><button type="button" aria-pressed={d?.on} onClick={d?.pick} style={dcStyle(d?.style)}><span style={{ fontSize: "12px", fontWeight: "600" }}>{dcInterp(d?.n)}</span><span style={{ fontSize: "11px", opacity: ".75" }}>{dcInterp(d?.sub)}</span></button></React.Fragment>))}</div><div role="group" aria-label="Time" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "6px" }}>{dcList(__dc.slots).map((t, $index) => (<React.Fragment key={$index}><button type="button" aria-pressed={t?.on} aria-disabled={t?.offStr} onClick={t?.pick} style={dcStyle(t?.style)}>{dcInterp(t?.n)}</button></React.Fragment>))}</div><div role="group" aria-label="What it's about" style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>{dcList(__dc.topics).map((tp, $index) => (<React.Fragment key={$index}><button type="button" aria-pressed={tp?.on} onClick={tp?.pick} style={dcStyle(tp?.style)}>{dcInterp(tp?.n)}</button></React.Fragment>))}</div><label style={{ display: "flex", flexDirection: "column", gap: "6px" }}><span style={{ fontSize: "13px", fontWeight: "600" }}>Your phone number</span><input type="tel" value={__dc.cbPhoneIn} onChange={__dc.setCbPhone} placeholder="+92 300 1234567" style={dcStyle(__dc.cbStyle)} /></label>{(__dc.cbErr) ? (<><span role="alert" style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", color: "#9E2F1F" }}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" /></svg>{dcInterp(__dc.cbErrText)}</span></>) : null}<button type="button" onClick={__dc.book} style={{ marginTop: "auto", minHeight: "48px", border: "0", borderRadius: "14px", background: "#B5532F", color: "#FFFFFF", fontSize: "15px", fontWeight: "600", cursor: "pointer" }}>{dcInterp(__dc.bookLabel)}</button><span style={{ textAlign: "center", fontSize: "12px", color: "#6F6E68" }}>{"Or call us now on "}<DcLink href={__dc.siteTel} style={{ color: "#B5532F", fontWeight: "600", textDecoration: "none" }}>{__dc.sitePhone}</DcLink></span></>) : null}</div></>) : null}{(__dc.tTrack) ? (<><div className="log" style={{ flex: "1", overflowY: "auto", padding: "18px 16px", display: "flex", flexDirection: "column", gap: "14px", animation: "afIn .3s ease both" }}><div style={{ display: "flex", flexDirection: "column", gap: "2px" }}><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "22px" }}>Where's my order?</span><span style={{ fontSize: "13px", color: "#6F6E68" }}>Type the number from your confirmation email.</span></div><form onSubmit={__dc.track} style={{ display: "flex", gap: "8px" }}><label style={{ flex: "1" }}><span style={{ position: "absolute", left: "-9999px" }}>Order number</span><input type="text" value={__dc.ord} onChange={__dc.setOrd} placeholder="DW-2026-0042" style={dcStyle(__dc.ordStyle)} /></label><button type="submit" style={{ height: "46px", padding: "0 16px", border: "0", borderRadius: "12px", background: "#141413", color: "#FAF9F5", fontSize: "14px", fontWeight: "600", cursor: "pointer" }}>Find</button></form>{(__dc.showRecent) ? (<><div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", fontSize: "12px", color: "#6F6E68" }}>{"Try\n"}{dcList(__dc.recent).map((r, $index) => (<React.Fragment key={$index}><button type="button" onClick={r?.pick} style={{ height: "26px", padding: "0 9px", border: "1px solid #E8E6DC", borderRadius: "8px", background: "#FFFFFF", fontFamily: "'JetBrains Mono', monospace", fontSize: "11px", cursor: "pointer" }}>{dcInterp(r?.n)}</button></React.Fragment>))}</div></>) : null}{(__dc.searching) ? (<><div style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "16px", borderRadius: "18px", background: "#FFFFFF", border: "1px solid #E8E6DC" }}><span style={{ height: "12px", width: "50%", borderRadius: "6px", background: "linear-gradient(90deg, #F0EEE7, #F8F6F1, #F0EEE7)", backgroundSize: "200% 100%", animation: "afShine 1.2s linear infinite" }} /><span style={{ height: "10px", width: "100%", borderRadius: "6px", background: "linear-gradient(90deg, #F0EEE7, #F8F6F1, #F0EEE7)", backgroundSize: "200% 100%", animation: "afShine 1.2s linear infinite" }} /><span style={{ height: "10px", width: "80%", borderRadius: "6px", background: "linear-gradient(90deg, #F0EEE7, #F8F6F1, #F0EEE7)", backgroundSize: "200% 100%", animation: "afShine 1.2s linear infinite" }} /></div></>) : null}{(__dc.hasOrd) ? (<><div style={{ borderRadius: "18px", background: "#FFFFFF", border: "1px solid #E8E6DC", overflow: "hidden", animation: "afIn .4s cubic-bezier(.2,.8,.2,1) both" }}><div style={{ display: "flex", flexDirection: "column", gap: "6px", padding: "14px 16px", borderBottom: "1px solid #F0EEE7" }}><div style={{ display: "flex", alignItems: "center", gap: "8px" }}><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "13px" }}>{dcInterp(__dc.oId)}</span><span style={dcStyle(__dc.oPill)}>{dcInterp(__dc.oStatus)}</span></div><span style={{ fontFamily: "'Source Serif 4', Georgia, serif", fontSize: "19px", lineHeight: "24px" }}>{dcInterp(__dc.oName)}</span></div><div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: "12px" }}><div style={{ position: "relative", display: "flex", justifyContent: "space-between" }}><span aria-hidden="true" style={{ position: "absolute", left: "8px", right: "8px", top: "8px", height: "2px", background: "#E8E6DC" }} /><span aria-hidden="true" style={dcStyle(__dc.oFill)} />{dcList(__dc.oSteps).map((s, $index) => (<React.Fragment key={$index}><span style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", width: "52px" }}><span style={dcStyle(s?.dot)} /><span style={dcStyle(s?.lab)}>{dcInterp(s?.n)}</span></span></React.Fragment>))}</div><div style={{ display: "flex", gap: "10px", padding: "12px", borderRadius: "12px", background: "#FAF9F5" }}><span style={{ width: "30px", height: "30px", flex: "none", borderRadius: "10px", background: "#F1B49C", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "11px", fontWeight: "700" }}>{dcInterp(__dc.oWhoIni)}</span><span style={{ display: "flex", flexDirection: "column", gap: "2px", fontSize: "13px", lineHeight: "19px" }}><b style={{ fontWeight: "600" }}>{dcInterp(__dc.oWho)}</b><span style={{ color: "#3D3D3A" }}>{dcInterp(__dc.oNote)}</span></span></div><div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "13px" }}><span style={{ color: "#6F6E68" }}>Expected</span><b style={{ fontWeight: "600" }}>{dcInterp(__dc.oEta)}</b></div><DcLink href={__dc.oHref} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", height: "40px", borderRadius: "11px", border: "1px solid #E8E6DC", color: "#141413", fontSize: "13px", fontWeight: "600", textDecoration: "none" }}>See the full timeline</DcLink></div></div></>) : null}{(__dc.ordBad) ? (<><div role="alert" style={{ display: "flex", gap: "10px", padding: "12px 14px", borderRadius: "14px", background: "#FBEDE9", color: "#5E2416", fontSize: "13px", lineHeight: "20px", animation: "afIn .3s ease both" }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" style={{ flex: "none", marginTop: "2px" }} aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" /></svg><span>{__dc.ordBadText}</span></div></>) : null}</div></>) : null}</div></>) : null}<button type="button" className="fab" onClick={__dc.toggle} aria-expanded={__dc.openStr} aria-label={__dc.fabLabel} style={{ position: "relative", display: "inline-flex", alignItems: "center", gap: "12px", height: "60px", padding: "0 22px 0 10px", border: "0", borderRadius: "999px", background: "#1C1B19", color: "#FAF9F5", cursor: "pointer", boxShadow: "0 18px 40px rgba(20,20,19,.3)" }}><span style={dcStyle(__dc.fabDot)} aria-hidden="true">{dcList(__dc.fabBars).map((b, $index) => (<React.Fragment key={$index}><span style={dcStyle(b)} /></React.Fragment>))}</span><span style={{ fontWeight: "600", fontSize: "15px" }}>{dcInterp(__dc.fabText)}</span>{(__dc.unread) ? (<><span style={{ position: "absolute", top: "-4px", right: "-2px", minWidth: "20px", height: "20px", padding: "0 5px", boxSizing: "border-box", borderRadius: "999px", background: "#C2412D", color: "#FFFFFF", fontSize: "11px", fontWeight: "700", lineHeight: "20px", textAlign: "center", boxShadow: "0 0 0 3px #FAF9F5" }}>1</span></>) : null}</button></div>
    </>);
  }
}
AskDeeView.contextType = SiteContext;
AskDeeView.displayName = "AskDee";

export default function AskDee(props) {
  const router = useRouter();
  return <AskDeeView {...props} router={router} />;
}
AskDee.displayName = "AskDee";
AskDee.designTitle = "Ask Fin assistant";
AskDee.fontLinks = ["https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600&family=JetBrains+Mono:wght@500&display=swap"];
