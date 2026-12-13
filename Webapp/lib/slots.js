/*
 * Call-back times: the next open days from the opening hours in the dashboard's Settings, with the times the
 * team already has booked (GET /api/public/callbacks/availability) marked as taken.
 */
import { cleanHours, studioNow } from './site.js';

const WK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hhmm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

/** Every whole hour a call can start at: from opening time until an hour before closing. */
function wholeHours(opens, closes) {
  const out = [];
  for (let m = Math.ceil(toMin(opens) / 60) * 60; m + 60 <= toMin(closes); m += 60) out.push(hhmm(m));
  return out;
}

/** The contact page's four times a day (11:00, 13:00, 15:00, 17:00 in the design), kept inside the opening hours. */
export function contactSlots(opens, closes) {
  const design = ['11:00', '13:00', '15:00', '17:00'].filter((t) => opens <= t && t < closes);
  if (design.length >= 3) return design;
  const all = wholeHours(opens, closes);
  if (all.length <= 4) return all;
  const step = (all.length - 1) / 3;
  return [0, 1, 2, 3].map((i) => all[Math.round(i * step)]);
}

/** The call-back page's hourly times (10:00 to 17:00 in the design): at most eight a day, the latest ones. */
export function hourlySlots(opens, closes) {
  return wholeHours(opens, closes).slice(-8);
}

/** The chat's six times a day (10:00 to 17:30 in the design), kept inside the opening hours. */
export function chatSlots(opens, closes) {
  const design = ['10:00', '11:30', '13:00', '14:30', '16:00', '17:30'].filter((t) => opens <= t && t < closes);
  return design.length >= 3 ? design : wholeHours(opens, closes).slice(0, 6);
}

/**
 * The next `count` open days that still have a time to offer:
 * [{ date: 'YYYY-MM-DD', k: 0, w: 'Mon', n: '14', mon: 'Dec', slots: [{ t: '11:00', taken: false }] }]
 * (k: days from today). `av` is the availability answer (null until it arrives: nothing is marked taken then,
 * and booking re-checks). With `pastTaken`, today's earlier times stay in the list, marked taken, and a day
 * with no free time is left out.
 */
export function bookingDays(site, av, { count, slots, fromToday = false, pastTaken = false, ms = Date.now() }) {
  const hours = cleanHours((av && av.days) || (site && site.hours));
  const taken = new Set((av && av.taken) || []);
  const now = studioNow(site && site.tz, ms);
  const [y, m, d] = now.date.split('-').map(Number);
  const soonest = toMin(now.hhmm) + 30; // the API takes bookings at least 30 minutes ahead
  const out = [];
  for (let k = fromToday ? 0 : 1; out.length < count && k <= 60; k++) {
    const x = new Date(Date.UTC(y, m - 1, d + k));
    const [on, opens, closes] = hours[(x.getUTCDay() + 6) % 7];
    if (!on) continue;
    const date = x.toISOString().slice(0, 10);
    const times = slots(opens, closes).filter((t) => k > 0 || pastTaken || toMin(t) >= soonest);
    const list = times.map((t) => ({ t, taken: taken.has(date + ' ' + t) || (k === 0 && toMin(t) < soonest) }));
    if (!list.length || (pastTaken && list.every((x) => x.taken))) continue;
    out.push({ date, k, w: WK[x.getUTCDay()], n: String(x.getUTCDate()), mon: MON[x.getUTCMonth()], slots: list });
  }
  return out;
}
