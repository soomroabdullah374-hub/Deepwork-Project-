import { cleanSite, clock12, elsewhere, hoursLine, studioMoment, studioNow, studioOpen, type Day } from '@/lib/site';

const on: Day = [1, '09:00', '18:00'];
const site = cleanSite({ hours: [on, on, on, on, on, [1, '10:00', '15:00'], [0, '09:00', '18:00']] });
/** A moment in Karachi, which is five hours ahead. */
const karachi = (iso: string) => Date.parse(iso + '+05:00');

test('the team is in, and away until it is back', () => {
  expect(studioOpen(site, karachi('2026-12-30T10:00:00'))).toMatchObject({ open: true, closes: '18:00' });
  expect(studioOpen(site, karachi('2026-12-30T08:59:00'))).toMatchObject({ open: false, back: 'at 9 am' });
  expect(studioOpen(site, karachi('2026-12-30T18:00:00'))).toMatchObject({ open: false, back: 'tomorrow at 9 am' });
  expect(studioOpen(site, karachi('2027-01-02T16:00:00'))).toMatchObject({ open: false, back: 'Monday at 9 am' });     // a Saturday afternoon
});

test('a studio that never opens has no time to come back', () => {
  const closed = cleanSite({ hours: Array.from({ length: 7 }, () => [0, '09:00', '18:00']) });
  expect(studioOpen(closed, karachi('2026-12-30T10:00:00'))).toMatchObject({ open: false, back: '' });
  expect(hoursLine(closed)).toBe('The team is away right now.');
});

test('the opening hours in words', () => {
  expect(hoursLine(site)).toBe('The team works Monday to Friday, 9 am to 6 pm, and Saturday, 10 am to 3 pm Karachi time.');
  expect([clock12('09:00', true), clock12('00:30'), clock12('12:00')]).toEqual(['9:00 am', '12:30 am', '12 pm']);
});

test('a time at the studio is the same moment everywhere', () => {
  expect(studioMoment('Asia/Karachi', '2027-01-05', '14:00')).toBe(karachi('2027-01-05T14:00:00'));
  expect(new Date(studioMoment('Europe/London', '2027-03-28', '12:00')).toISOString()).toBe('2027-03-28T11:00:00.000Z');   // the clocks changed that night
  expect(studioNow('Asia/Karachi', karachi('2026-12-31T23:59:30'))).toEqual({ date: '2026-12-31', wd: 3, h: 23, m: 59, s: 30 });
  expect(elsewhere(Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe(false);
});

test('strange answers do not break a screen', () => {
  expect(cleanSite(null).hours).toHaveLength(7);
  expect(cleanSite({ web: 'https://deepwork.example' }).web).toBe('https://deepwork.example');
  expect(['', 'javascript:alert(1)', 'deepwork.example', 7].map((web) => cleanSite({ web }).web)).toEqual(['', '', '', '']);
  expect(cleanSite({ hours: [[1, '25:00', 'x'], on, on, on, on, on, on], owner: '', services: 'none', email: 5 })).toMatchObject({ owner: 'Amina', services: [], email: 'hello@deepwork.example.com' });
  expect(cleanSite({ hours: [[1, '25:00', 'x'], on, on, on, on, on, on] }).hours[0]).toEqual(on);
});
