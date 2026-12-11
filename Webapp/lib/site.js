/*
 * What the owner publishes from the dashboard's Website screen (GET /api/public/site), and the wording the
 * website builds from it. Plain module: used by server components (the layout) and client components alike.
 */

/** The supporting line the dashboard starts with. While it is unchanged, each home page keeps its design wording. */
export const SEED_SUB =
  'We build software, AI, data tools, films, animation and brands. Our phone assistant, Fin, takes your order while you talk.';

/** Used until the API answers (or when it cannot be reached): the design's own texts, no live line. */
export const DEFAULT_SITE = {
  hl: 'Ring once. Your project is on our desk before you hang up.',
  sub: SEED_SUB,
  phone: '+92 21 0000 0000',
  tg: { live: true, work: true, est: true, banner: false },
  bannerText: '',
  live_calls: 0,
  answering: false,
};

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

/** The green line above the headline, or null when it should not show. Dashboard/lib/site.js says the same. */
export function liveLine(live, answering) {
  const n = Math.max(0, Math.floor(Number(live) || 0));
  if (n === 1) return 'One caller is talking to Fin right now';
  if (n > 1) return (n < 10 ? WORDS[n] : String(n)) + ' callers are talking to Fin right now';
  return answering ? 'Fin is answering calls now' : null;
}

/** "+92 21 0000 0000" -> "tel:+922100000000". */
export function telHref(phone) {
  const digits = String(phone || '').replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');
  return 'tel:' + (digits || '+922100000000');
}

/** Merge what the API sent over the defaults, ignoring anything missing or of the wrong type. */
export function normalizeSite(data) {
  const d = data && typeof data === 'object' ? data : {};
  const str = (v, fallback) => (typeof v === 'string' && v.trim() ? v.trim() : fallback);
  const tg = d.tg && typeof d.tg === 'object' ? d.tg : {};
  return {
    hl: str(d.hl, DEFAULT_SITE.hl),
    sub: str(d.sub, DEFAULT_SITE.sub),
    phone: str(d.phone, DEFAULT_SITE.phone),
    tg: {
      live: tg.live !== false,
      work: tg.work !== false,
      est: tg.est !== false,
      banner: tg.banner === true,
    },
    bannerText: typeof d.bannerText === 'string' ? d.bannerText.trim() : '',
    live_calls: Number(d.live_calls) || 0,
    answering: d.answering === true,
  };
}

/**
 * The values every design component can use in its template. Kept apart from the design's own renderVals()
 * by the "site" prefix.
 */
export function siteVals(site) {
  const s = site || DEFAULT_SITE;
  const line = liveLine(s.live_calls, s.answering);
  const calls = Math.max(0, Math.floor(Number(s.live_calls) || 0));
  return {
    sitePhone: s.phone,
    siteTel: telHref(s.phone),
    siteCallLabel: 'Call Fin, ' + s.phone,
    siteHl: s.hl,
    // null while the owner keeps the starting line: the page then shows its own design wording
    siteSub: s.sub && s.sub !== SEED_SUB ? s.sub : null,
    siteLive: !!(s.tg.live && line),
    siteLiveLine: line || '',
    // the phone design's shorter chip when nobody is on the line
    siteLiveShort: calls > 0 ? line || '' : 'Fin is answering now',
    siteWork: s.tg.work,
    siteEst: s.tg.est,
  };
}
