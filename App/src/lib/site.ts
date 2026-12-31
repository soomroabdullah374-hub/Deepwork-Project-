/** What the studio publishes for everyone: prices, opening hours, addresses. The wording matches the website (Webapp/lib/site.js). */
import { useMemo } from 'react';
import { useData } from './data';
import { DAYS } from './words';

export type Day = [open: 0 | 1, opens: string, closes: string];
export type Price = { code: string; price: string; cents: number | null; days: number | null; av: 'available' | 'limited' | 'paused' };
export type Site = { hours: Day[]; tz: string; tzLabel: string; owner: string; ownerName: string; email: string; answering: boolean; services: Price[]; /** the website's address, or '' */ web: string };

const WEEK: Day = [1, '09:00', '18:00'];
const HOURS: Day[] = [WEEK, WEEK, WEEK, WEEK, WEEK, WEEK, [0, '09:00', '18:00']];
const START: Site = { hours: HOURS, tz: 'Asia/Karachi', tzLabel: 'PKT', owner: 'Amina', ownerName: 'Amina Khan', email: 'hello@deepwork.example.com', answering: true, services: [], web: '' };
/** 0 = Monday, as the studio's hours are saved */
const NAMES = [...DAYS.slice(1), DAYS[0]!];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function cleanSite(d: unknown): Site {
  const s = (d && typeof d === 'object' ? d : {}) as Partial<Record<keyof Site, unknown>>;
  const str = (v: unknown, or: string) => (typeof v === 'string' && v.trim() ? v.trim() : or);
  const h = Array.isArray(s.hours) && s.hours.length === 7 ? (s.hours as unknown[]) : HOURS;
  return {
    hours: h.map((x, i): Day => (Array.isArray(x) && HHMM.test(String(x[1])) && HHMM.test(String(x[2])) ? [x[0] ? 1 : 0, String(x[1]), String(x[2])] : HOURS[i]!)),
    tz: str(s.tz, START.tz), tzLabel: str(s.tzLabel, START.tzLabel), owner: str(s.owner, START.owner), ownerName: str(s.ownerName, str(s.owner, START.ownerName)),
    email: str(s.email, START.email), answering: s.answering !== false,
    services: Array.isArray(s.services) ? (s.services as Price[]).filter((x) => x && typeof x.code === 'string') : [],
    web: /^https?:\/\/[^\s/]+$/.test(String(s.web)) ? String(s.web) : '',
  };
}

export function useSite(): Site {
  const { data } = useData<unknown>('/public/site', { fresh: 60_000 });
  return useMemo(() => cleanSite(data), [data]);
}

/** "09:00" -> "9:00" */
export const plainClock = (t: string) => t.replace(/^0(\d)/, '$1');
/** "09:00" -> "9 am", "18:30" -> "6:30 pm"; `full`: "9:00 am" */
export function clock12(t: string, full = false): string {
  const [h, m] = t.split(':').map(Number);
  return `${h! % 12 || 12}${m || full ? ':' + String(m).padStart(2, '0') : ''} ${h! < 12 ? 'am' : 'pm'}`;
}
/** "Asia/Karachi" -> "Karachi" */
export const zoneCity = (tz: string) => tz.split('/').pop()!.replace(/_/g, ' ') || 'Karachi';

const and = (p: string[]) => (p.length <= 1 ? p[0] ?? '' : p.slice(0, -1).join(', ') + ' and ' + p[p.length - 1]);

/** [0, 1, 2, 3, 4, 5] -> "Monday to Saturday" */
export function dayList(days: number[]): string {
  if (days.length === 7) return 'every day';
  const runs: [number, number][] = [];
  days.forEach((i) => { const last = runs[runs.length - 1]; if (last && last[1] === i - 1) last[1] = i; else runs.push([i, i]); });
  return and(runs.flatMap(([a, b]) => (b - a >= 2 ? [NAMES[a]! + ' to ' + NAMES[b]!] : NAMES.slice(a, b + 1))));
}

/** The open days grouped by their hours, for "Monday to Friday, 9 am to 6 pm". */
export function hourGroups(hours: Day[]): { opens: string; closes: string; days: number[] }[] {
  const out: { opens: string; closes: string; days: number[] }[] = [];
  hours.forEach(([on, opens, closes], i) => {
    if (!on) return;
    const g = out.find((x) => x.opens === opens && x.closes === closes);
    if (g) g.days.push(i); else out.push({ opens, closes, days: [i] });
  });
  return out;
}

const joinGroups = (p: string[]) => (p.length <= 1 ? p[0] ?? '' : p.length === 2 ? p.join(', and ') : p.slice(0, -1).join('; ') + '; and ' + p[p.length - 1]);

/** "The team works Monday to Saturday, 9 am to 6 pm Karachi time." */
export function hoursLine(site: Site): string {
  const g = hourGroups(site.hours);
  if (!g.length) return 'The team is away right now.';
  return `The team works ${joinGroups(g.map((x) => `${dayList(x.days)}, ${clock12(x.opens)} to ${clock12(x.closes)}`))} ${zoneCity(site.tz)} time.`;
}

/** The studio's own clock right now: date, weekday (0 = Monday), hours, minutes and seconds. */
export function studioNow(tz: string, ms = Date.now()) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(ms));
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday'));
    if (wd < 0 || !/^\d\d$/.test(get('hour'))) throw new Error('clock');
    return { date: `${get('year')}-${get('month')}-${get('day')}`, wd, h: Number(get('hour')), m: Number(get('minute')), s: Number(get('second')) };
  } catch { // a phone that cannot do time zones: Pakistan time
    const d = new Date(ms + 5 * 3_600_000);
    return { date: d.toISOString().slice(0, 10), wd: (d.getUTCDay() + 6) % 7, h: d.getUTCHours(), m: d.getUTCMinutes(), s: d.getUTCSeconds() };
  }
}

const asUtc = (tz: string, ms: number) => { const n = studioNow(tz, ms); return Date.parse(`${n.date}T00:00:00Z`) + (n.h * 60 + n.m) * 60_000; };
/** The moment it is `date` ("2027-01-05") and `time` ("14:00") at the studio. */
export function studioMoment(tz: string, date: string, time: string): number {
  const want = Date.parse(`${date}T${time}:00Z`);
  let at = want;
  for (let k = 0; k < 2; k++) at += want - asUtc(tz, at);     // twice, for a day on which the clocks change
  return at;
}
/** Does this phone's clock show another time than the studio's? */
export const elsewhere = (tz: string, ms = Date.now()) => { const n = studioNow(tz, ms), d = new Date(ms); return n.h !== d.getHours() || n.m !== d.getMinutes(); };

/** Is the team in, until when, and otherwise when are they back? */
export function studioOpen(site: Site, ms = Date.now()) {
  const { wd, h, m } = studioNow(site.tz, ms);
  const at = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const [on, opens, closes] = site.hours[wd]!;
  if (on && opens <= at && at < closes) return { open: true, wd, closes, back: '' };
  for (let k = 0; k <= 7; k++) {
    const i = (wd + k) % 7, [open, from] = site.hours[i]!;
    if (!open || (k === 0 && at >= from)) continue;
    return { open: false, wd, closes, back: `${k === 0 ? '' : k === 1 ? 'tomorrow ' : NAMES[i] + ' '}at ${clock12(from)}` };
  }
  return { open: false, wd, closes, back: '' };
}
