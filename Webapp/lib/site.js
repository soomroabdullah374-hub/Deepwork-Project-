/*
 * What the owner publishes from the dashboard's Website screen (GET /api/public/site), and the wording the
 * website builds from it. Plain module: used by server components (the layout) and client components alike.
 */
import { cleanServices, pricer } from './prices.js';

/** The supporting line the dashboard starts with. While it is unchanged, each home page keeps its design wording. */
export const SEED_SUB =
  'We build software, AI, data tools, films, animation and brands. Our phone assistant, Fin, takes your order while you talk.';

/** Monday..Sunday: [open?, opens, closes]. The design's own hours, shown until the API answers. */
export const DESIGN_HOURS = [
  [1, '09:00', '18:00'], [1, '09:00', '18:00'], [1, '09:00', '18:00'], [1, '09:00', '18:00'],
  [1, '09:00', '18:00'], [1, '09:00', '18:00'], [0, '09:00', '18:00'],
];
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Used until the API answers (or when it cannot be reached): the design's own texts, no live line. */
export const DEFAULT_SITE = {
  hl: 'Ring once. Your project is on our desk before you hang up.',
  sub: SEED_SUB,
  tg: { live: true, work: true, est: true, banner: false },
  bannerText: '',
  live_calls: 0,
  answering: false,
  hours: DESIGN_HOURS,
  tz: 'Asia/Karachi',
  tzLabel: 'PKT',
  owner: 'Amina',
  ownerName: 'Amina Khan',
  email: 'hello@deepwork.example.com',
  // the studio's phone number, once it has one; calls happen in the app
  phone: '',
  // the dashboard's catalogue (lib/prices.js); null keeps the design's prices
  services: null,
  // the DeepWork app: its store pages (empty until it is in that store) and the address that opens it
  app: { ios: '', android: '', scheme: 'deepwork' },
};

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

/** The green line above the headline, or null when it should not show. Dashboard/lib/site.js says the same. */
export function liveLine(live, answering) {
  const n = Math.max(0, Math.floor(Number(live) || 0));
  if (n === 1) return 'One caller is talking to Fin right now';
  if (n > 1) return (n < 10 ? WORDS[n] : String(n)) + ' callers are talking to Fin right now';
  return answering ? 'Fin is answering calls now' : null;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Seven well-formed days, or the design's hours. */
export function cleanHours(h) {
  if (!Array.isArray(h) || h.length !== 7) return DESIGN_HOURS;
  return h.map((d, i) => (Array.isArray(d) && HHMM.test(d[1]) && HHMM.test(d[2]) ? [d[0] ? 1 : 0, d[1], d[2]] : DESIGN_HOURS[i]));
}

/** "09:00" -> "9:00" (the design writes hours this way). */
export const clock = (t) => String(t).replace(/^0(\d)/, '$1');

/** "09:00" -> "9", "18:00" -> "6", "09:30" -> "9:30": the contact page's short week view. */
export function shortClock(t) {
  const [h, m] = String(t).split(':');
  const h12 = Number(h) % 12 || 12;
  return m === '00' ? String(h12) : h12 + ':' + m;
}

const listAnd = (parts) =>
  parts.length <= 1 ? parts[0] || '' : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];

/** Day numbers (0 = Monday) -> "Monday to Friday", "Monday, Wednesday and Friday", "Saturday and Sunday". */
export function dayList(days) {
  if (days.length === 7) return 'every day';
  const runs = [];
  days.forEach((i) => {
    const last = runs[runs.length - 1];
    if (last && last[1] === i - 1) last[1] = i;
    else runs.push([i, i]);
  });
  const parts = [];
  runs.forEach(([a, b]) => {
    if (b - a >= 2) parts.push(DAY_NAMES[a] + ' to ' + DAY_NAMES[b]);
    else for (let i = a; i <= b; i++) parts.push(DAY_NAMES[i]);
  });
  return listAnd(parts);
}

/** The open days, grouped by their hours: [{ o: '09:00', c: '18:00', days: [0, 1, 2] }]. */
function hourGroups(hours) {
  const groups = [];
  cleanHours(hours).forEach(([on, o, c], i) => {
    if (!on) return;
    let g = groups.find((x) => x.o === o && x.c === c);
    if (!g) groups.push((g = { o, c, days: [] }));
    g.days.push(i);
  });
  return groups;
}

const joinGroups = (parts) => (parts.length === 1 ? parts[0]
  : parts.length === 2 ? parts[0] + ', and ' + parts[1]
  : parts.slice(0, -1).join('; ') + '; and ' + parts[parts.length - 1]);

/** "Monday to Saturday, 9:00 to 18:00 PKT", or "Monday to Friday, 9:00 to 18:00, and Saturday, 10:00 to 15:00 PKT".
 *  Empty when no day is open. */
export function hoursText(hours, tzLabel) {
  const groups = hourGroups(hours);
  if (!groups.length) return '';
  return joinGroups(groups.map((g) => dayList(g.days) + ', ' + clock(g.o) + ' to ' + clock(g.c))) + (tzLabel ? ' ' + tzLabel : '');
}

/** The app's wording: "The team works Monday to Saturday, 9 am to 6 pm Karachi time." */
export function hoursLine(site) {
  const groups = hourGroups(site.hours);
  if (!groups.length) return 'The team is away right now.';
  const h12 = (t) => shortClock(t) + (Number(t.slice(0, 2)) < 12 ? ' am' : ' pm');
  return 'The team works ' + joinGroups(groups.map((g) => dayList(g.days) + ', ' + h12(g.o) + ' to ' + h12(g.c))) + ' ' + zoneCity(site.tz) + ' time.';
}

/** The studio's date ("YYYY-MM-DD"), weekday (0 = Monday) and "HH:MM" right now, in its own time zone. */
export function studioNow(tz, ms = Date.now()) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz || 'Asia/Karachi', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(ms));
    const get = (t) => (parts.find((p) => p.type === t) || {}).value;
    const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday'));
    if (wd < 0) throw new Error('weekday');
    return { date: get('year') + '-' + get('month') + '-' + get('day'), wd, hhmm: get('hour') + ':' + get('minute') };
  } catch {
    const d = new Date(ms + 5 * 3600 * 1000); // Pakistan time, if the browser cannot do time zones
    const iso = d.toISOString();
    return { date: iso.slice(0, 10), wd: (d.getUTCDay() + 6) % 7, hhmm: iso.slice(11, 16) };
  }
}

/** "Asia/Karachi" -> "Karachi", "America/New_York" -> "New York": the city the About page's clock names. */
export function zoneCity(tz) {
  return String(tz || '').split('/').pop().replace(/_/g, ' ') || 'Karachi';
}

/** The studio's clock for the About page: hour, minute, second, weekday (0 = Monday) and city, in its own time zone. */
export function studioClock(tz, ms = Date.now()) {
  const zone = tz || 'Asia/Karachi';
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone, weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(ms));
    const get = (t) => (parts.find((p) => p.type === t) || {}).value;
    const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday'));
    if (wd < 0) throw new Error('weekday');
    return { h: Number(get('hour')), mi: Number(get('minute')), se: Number(get('second')), wd, city: zoneCity(zone) };
  } catch {
    const d = new Date(ms + 5 * 3600 * 1000); // Pakistan time, if the browser cannot do time zones
    return { h: d.getUTCHours(), mi: d.getUTCMinutes(), se: d.getUTCSeconds(), wd: (d.getUTCDay() + 6) % 7, city: 'Karachi' };
  }
}

/** The About page's line under the clock: "Team in until 18:00", or when people are next in: "Team back at 9:00"
 * (later today or tomorrow) or "Team back Monday at 9:00". */
export function teamLine(site, ms = Date.now()) {
  const s = site || DEFAULT_SITE;
  const { wd, hhmm } = studioNow(s.tz, ms);
  const hours = cleanHours(s.hours);
  const [on, o, c] = hours[wd];
  if (on && o <= hhmm && hhmm < c) return 'Team in until ' + clock(c);
  for (let k = 0; k <= 7; k++) {
    const day = (wd + k) % 7;
    const [open, opens] = hours[day];
    if (!open || (k === 0 && hhmm >= opens)) continue;
    return 'Team back ' + (k <= 1 ? '' : DAY_NAMES[day] + ' ') + 'at ' + clock(opens);
  }
  return 'Fin answers calls at any hour';
}

/** Is the studio open now, and until when? */
export function studioOpen(site, ms = Date.now()) {
  const s = site || DEFAULT_SITE;
  const { wd, hhmm } = studioNow(s.tz, ms);
  const [on, o, c] = cleanHours(s.hours)[wd];
  return { wd, open: !!on && o <= hhmm && hhmm < c, closes: clock(c) };
}

/** Merge what the API sent over the defaults, ignoring anything missing or of the wrong type. */
/** "Amina Khan" -> "AK" */
export function initials(name) {
  return String(name || '').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase();
}

export function normalizeSite(data) {
  const d = data && typeof data === 'object' ? data : {};
  const str = (v, fallback) => (typeof v === 'string' && v.trim() ? v.trim() : fallback);
  const tg = d.tg && typeof d.tg === 'object' ? d.tg : {};
  return {
    hl: str(d.hl, DEFAULT_SITE.hl),
    sub: str(d.sub, DEFAULT_SITE.sub),
    tg: {
      live: tg.live !== false,
      work: tg.work !== false,
      est: tg.est !== false,
      banner: tg.banner === true,
    },
    bannerText: typeof d.bannerText === 'string' ? d.bannerText.trim() : '',
    live_calls: Number(d.live_calls) || 0,
    answering: d.answering === true,
    hours: cleanHours(d.hours),
    tz: str(d.tz, DEFAULT_SITE.tz),
    tzLabel: str(d.tzLabel, DEFAULT_SITE.tzLabel),
    owner: str(d.owner, DEFAULT_SITE.owner),
    ownerName: str(d.ownerName, str(d.owner, DEFAULT_SITE.ownerName)),
    email: str(d.email, DEFAULT_SITE.email),
    phone: /\d{6}/.test(String(d.phone || '').replace(/\D/g, '')) ? String(d.phone).trim() : '',
    services: cleanServices(d.services),
    app: cleanApp(d.app),
  };
}

/** Only https store pages and a well-formed app address are used. */
function cleanApp(a) {
  const link = (v) => (typeof v === 'string' && /^https:\/\/[^\s"'<>]+$/.test(v) ? v : '');
  const scheme = a && typeof a.scheme === 'string' && /^[a-z][a-z0-9+.-]*$/.test(a.scheme) ? a.scheme : DEFAULT_SITE.app.scheme;
  return { ios: link(a && a.ios), android: link(a && a.android), scheme };
}

/**
 * The values every design component can use in its template. Kept apart from the design's own renderVals()
 * by the "site" prefix.
 */
export function siteVals(site) {
  const s = site || DEFAULT_SITE;
  const line = liveLine(s.live_calls, s.answering);
  const calls = Math.max(0, Math.floor(Number(s.live_calls) || 0));
  const hours = hoursText(s.hours, s.tzLabel);
  const openDays = cleanHours(s.hours).map((d, i) => (d[0] ? i : -1)).filter((i) => i >= 0);
  return {
    // the store buttons: the store's own page, or the dialog that says the app is not in that store yet
    siteIos: s.app.ios || '/get-app?store=ios',
    siteAndroid: s.app.android || '/get-app?store=android',
    siteHl: s.hl,
    // null while the owner keeps the starting line: the page then shows its own design wording
    siteSub: s.sub && s.sub !== SEED_SUB ? s.sub : null,
    siteLive: !!(s.tg.live && line),
    siteLiveLine: line || '',
    // the phone design's shorter chip when nobody is on the line
    siteLiveShort: calls > 0 ? line || '' : 'Fin is answering now',
    siteWork: s.tg.work,
    siteEst: s.tg.est,
    // opening hours from the dashboard's Settings
    siteReplyLine: hours ? 'People reply ' + hours + '.' : 'Fin answers calls at any hour.',
    siteReplyDays: openDays.length ? 'Replies ' + dayList(openDays) : 'Replies by email',
    // who the forms say will reply or call (the studio owner's first name)
    siteOwner: s.owner || 'Amina',
    siteOwnerName: s.ownerName || s.owner || 'Amina Khan',
    siteOwnerIni: initials(s.ownerName || s.owner || 'Amina Khan'),
    siteEmail: s.email || DEFAULT_SITE.email,
    sitePhone: s.phone || '',
    siteTel: 'tel:' + String(s.phone || '').replace(/[^\d+]/g, ''),
    siteMailto: 'mailto:' + (s.email || DEFAULT_SITE.email),
    // prices and days from the dashboard's Catalogue, written the way each page writes them (lib/prices.js)
    sitePx: pricer(s),
  };
}
