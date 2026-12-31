/** Dates, times and money in the app's words. */
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Urdu reads from right to left, also when it starts with a service's English name; an English sentence with Urdu after it doesn't. */
export const urdu = (t: string) => /[\u0600-\u06FF]/.test(t) && !/^[^\u0600-\u06FF]*[a-z][.:!?]\s/i.test(t);
/** Between Urdu words a phone would put a price's dollar sign behind it; two invisible characters keep "$900" together. */
export const prices = (t: string) => t.replace(/\$\d(?:[\d,.]*\d)?/g, '\u2066$&\u2069');

/** 240000 -> "$2,400", 1250 -> "$12.50" */
export function money(cents: number): string {
  const whole = Math.trunc(Math.abs(cents) / 100), rest = Math.round(Math.abs(cents) % 100);
  return (cents < 0 ? '-' : '') + '$' + String(whole).replace(/\B(?=(\d{3})+$)/g, ',') + (rest ? '.' + String(rest).padStart(2, '0') : '');
}

/** "6:03 pm" */
export function clock(d: Date): string {
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** Whole days from today: 0 today, -1 yesterday. */
export const daysAway = (d: Date, now = new Date()) => Math.round((midnight(d) - midnight(now)) / 86_400_000);

/** "today", "yesterday", "tomorrow", "Monday" within a week, else "10 Dec" */
export function day(d: Date, now = new Date()): string {
  const n = daysAway(d, now);
  if (n === 0) return 'today';
  if (n === -1) return 'yesterday';
  if (n === 1) return 'tomorrow';
  if (n > -7 && n < 7) return DAYS[d.getDay()]!;
  return shortDate(d, now);
}

/** "10 Dec", and the year when it is another one */
export function shortDate(d: Date, now = new Date()): string {
  return `${d.getDate()} ${MONTHS[d.getMonth()]!.slice(0, 3)}${d.getFullYear() === now.getFullYear() || Math.abs(daysAway(d, now)) < 180 ? '' : ' ' + d.getFullYear()}`;
}

/** "10 December", and the year when it is another one */
export const longDate = (d: Date, now = new Date()) => shortDate(d, now).replace(/ [A-Z][a-z]{2}/, ` ${MONTHS[d.getMonth()]}`);

/** A date without a time ("2027-01-10") as that day here. */
export function plainDate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y!, m! - 1, d);
}

/** "just now", "12 minutes ago", "2 hours ago", "yesterday", "Monday", "10 Dec" */
export function ago(iso: string, now = new Date()): string {
  const d = new Date(iso), min = Math.floor((now.getTime() - d.getTime()) / 60_000);
  if (min < 2) return 'just now';
  if (min < 60) return `${min} minutes ago`;
  if (min < 60 * 12) { const h = Math.floor(min / 60); return h === 1 ? '1 hour ago' : `${h} hours ago`; }
  return day(d, now);
}

/** 130 -> "2 min", 40 -> "40 s" */
export const length = (secs: number) => (secs < 60 ? `${Math.max(1, Math.round(secs))} s` : `${Math.round(secs / 60)} min`);

/** 192 -> "3 min 12 s" */
export const exactly = (secs: number) => [secs >= 60 ? `${Math.floor(secs / 60)} min` : '', secs % 60 || secs < 60 ? `${Math.round(secs % 60)} s` : ''].filter(Boolean).join(' ');

/** 94000 ms -> "1:34" */
export const timer = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';
export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0] ?? '').join('').toUpperCase();
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
