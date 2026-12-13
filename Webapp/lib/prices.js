/*
 * The prices the owner keeps on the dashboard's Catalogue screen, in the wording each website page uses.
 * The API publishes them with the site settings (GET /api/public/site, "services"). Until it answers, or when a
 * service is missing from that list, every page keeps the design's own price, so nothing is ever left blank.
 *
 * A price is written the way the page writes it: "$450", " · $450", "$40 / min". Only the amount changes.
 * A service the owner priced as "Quote" reads "Quote"; a paused service reads "Paused" (its price is hidden).
 */
import { SERVICES } from './routes.js';

/** Catalogue codes, in the order of the 28 service pages (lib/routes.js SERVICES). */
export const CODES = [
  'WEB-001', 'WEB-002', 'WEB-003', 'WEB-004',
  'AI-001', 'AI-002', 'AI-003', 'AI-004',
  'DS-001', 'DS-002', 'DS-003', 'DS-004',
  'VID-001', 'VID-002', 'VID-003', 'VID-004',
  'ANI-001', 'ANI-002', 'ANI-003', 'ANI-004',
  'GFX-001', 'GFX-002', 'GFX-003', 'GFX-004',
  'MOR-001', 'MOR-002', 'MOR-003', 'MOR-004',
];

/** The services in each area of the design ("Starts at" prices are the lowest of these). */
export const AREAS = {
  Development: CODES.slice(0, 4),
  AI: CODES.slice(4, 8),
  Data: CODES.slice(8, 12),
  Video: CODES.slice(12, 16),
  Animation: CODES.slice(16, 20),
  Design: CODES.slice(20, 24),
  More: CODES.slice(24, 28),
};

const AV = ['available', 'limited', 'paused'];
const AMOUNT = /\$\s?[\d,]+(?:\.\d+)?/;
// an amount with the unit the page writes after it: "$40 / min"
const PRICE = /\$\s?[\d,]+(?:\.\d+)?(?:\s*\/\s*[a-z]+)?/i;

/** The API's list as { code: { amount, label, days, av } }, or null when there is none (the design's prices show). */
export function cleanServices(list) {
  if (!Array.isArray(list) || !list.length) return null;
  const out = {};
  for (const s of list) {
    if (!s || typeof s.code !== 'string' || !CODES.includes(s.code)) continue;
    const av = AV.includes(s.av) ? s.av : 'available';
    const cents = Number.isFinite(s.cents) && s.cents > 0 ? s.cents : null;
    out[s.code] = {
      amount: av === 'paused' || cents == null ? null : cents / 100,
      label: av === 'paused' || typeof s.price !== 'string' ? null : s.price,
      days: Number.isInteger(s.days) && s.days > 0 ? s.days : null,
      av,
    };
  }
  return Object.keys(out).length ? out : null;
}

/** 2400 -> "$2,400"; 40.5 -> "$40.50". */
export function money(n) {
  const v = Number(n) || 0;
  const whole = Math.round(v * 100) % 100 === 0;
  const [i, f] = (whole ? String(Math.round(v)) : v.toFixed(2)).split('.');
  return '$' + i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f ? '.' + f : '');
}

function svc(site, code) {
  return (site && site.services && site.services[code]) || null;
}

/** The price of one service, written like `shown` (the design's text in that place). */
export function priceText(site, code, shown) {
  const s = svc(site, code);
  if (!s) return shown;
  const text = String(shown);
  const word = s.av === 'paused' ? 'Paused' : s.amount == null ? 'Quote' : null;
  if (word) {
    if (PRICE.test(text)) return text.replace(PRICE, word);
    return text.includes('Quote') ? text.replace('Quote', word) : word;
  }
  if (AMOUNT.test(text)) return text.replace(AMOUNT, money(s.amount));
  // the design asked for a quote here, and the owner has since set a price
  const priced = s.label || money(s.amount);
  return text.includes('Quote') ? text.replace('Quote', priced) : priced;
}

/** The amount as a number for price lists and sums: 0 for "Quote" or a paused service, `fallback` before the API answers. */
export function priceAmount(site, code, fallback) {
  const s = svc(site, code);
  if (!s) return fallback;
  return s.amount == null ? 0 : s.amount;
}

/**
 * For the design's examples (sample calls, estimators): the owner's amount when the service has one, otherwise the
 * example keeps its own number rather than reading "Quote" mid-sentence.
 */
export function exampleAmount(site, code, fallback) {
  const s = svc(site, code);
  return s && s.amount != null ? s.amount : fallback;
}

/** `shown` with its amount replaced by the owner's, when the service has one (for sentences in examples). */
export function examplePrice(site, code, shown) {
  const s = svc(site, code);
  return s && s.amount != null ? String(shown).replace(AMOUNT, money(s.amount)) : shown;
}

/** The lowest amount among `codes` that can be ordered at a price: 0 when none can, `fallback` before the API answers. */
export function lowestAmount(site, codes, fallback) {
  if (!site || !site.services) return fallback;
  const live = codes.map((k) => site.services[k]).filter((s) => s && s.av !== 'paused' && s.amount != null);
  return live.length ? Math.min(...live.map((s) => s.amount)) : 0;
}

/** The catalogue code of a service page link ("SvcLandingPage.dc.html" -> "WEB-001"), or null. */
export function codeForPage(href) {
  const file = String(href || '').replace(/\.dc\.html.*$/, '');
  const i = SERVICES.findIndex((x) => x.file === file);
  return i >= 0 ? CODES[i] : null;
}

/** "5 days", "About 45 days", "Within 2 days": the number of days the owner set. Other wording stays. */
export function daysText(site, code, shown) {
  const s = svc(site, code);
  if (!s || !s.days) return shown;
  return String(shown).replace(/\b\d+(\s*)days?\b/, (m, sp) => s.days + sp + (s.days === 1 ? 'day' : 'days'));
}

/** Working days as a number, `fallback` before the API answers. */
export function daysAmount(site, code, fallback) {
  const s = svc(site, code);
  return s && s.days ? s.days : fallback;
}

/** "Open", "Few slots" or "Paused", from the availability the owner set. */
export function statusText(site, code, shown) {
  const s = svc(site, code);
  if (!s) return shown;
  return s.av === 'paused' ? 'Paused' : s.av === 'limited' ? 'Few slots' : 'Open';
}

/** True when the owner marked the service "Few slots" (`fallback` before the API answers). */
export function isLimited(site, code, fallback) {
  const s = svc(site, code);
  return s ? s.av === 'limited' : !!fallback;
}

export function isPaused(site, code) {
  const s = svc(site, code);
  return !!(s && s.av === 'paused');
}

// "$40 / minute" is written "$40 / min" in the area summaries, "$50 / hour" as "$50 / hr"; other units are left off.
function shortUnit(label) {
  if (/\/\s*minute/i.test(label || '')) return ' / min';
  if (/\/\s*hour/i.test(label || '')) return ' / hr';
  return '';
}

/** The lowest price among `codes` ("Starts at" prices). A flat price wins a tie with a per-minute one. */
export function fromText(site, codes, shown) {
  if (!site || !site.services) return shown;
  const live = codes.map((k) => site.services[k]).filter((s) => s && s.av !== 'paused' && s.amount != null);
  if (!live.length) return codes.some((k) => site.services[k]) ? 'Quote' : shown;
  live.sort((a, b) => a.amount - b.amount || (shortUnit(a.label) ? 1 : 0) - (shortUnit(b.label) ? 1 : 0));
  return money(live[0].amount) + shortUnit(live[0].label);
}

/** The "Starts at" price of one design area (Development, AI, Data, Video, Animation, Design, More). */
export function areaFrom(site, area, shown) {
  return fromText(site, AREAS[area] || [], shown);
}

/**
 * Helpers bound to one site, for the design components: P.p('WEB-001', '$450'), P.d('WEB-001', '5 days'),
 * P.st('WEB-003', 'Few slots'), P.from('Video', '$40 / min'), P.q('WEB-001', 450). pricer(null) gives the design's values.
 */
export function pricer(site) {
  return {
    loaded: !!(site && site.services),
    p: (code, shown) => priceText(site, code, shown),
    q: (code, fallback) => priceAmount(site, code, fallback),
    n: (code, fallback) => exampleAmount(site, code, fallback),
    pn: (code, shown) => examplePrice(site, code, shown),
    low: (codes, fallback) => lowestAmount(site, codes, fallback),
    code: (href) => codeForPage(href),
    d: (code, shown) => daysText(site, code, shown),
    dn: (code, fallback) => daysAmount(site, code, fallback),
    st: (code, shown) => statusText(site, code, shown),
    few: (code, fallback) => isLimited(site, code, fallback),
    paused: (code) => isPaused(site, code),
    from: (area, shown) => areaFrom(site, area, shown),
    fromCodes: (codes, shown) => fromText(site, codes, shown),
    money,
  };
}
