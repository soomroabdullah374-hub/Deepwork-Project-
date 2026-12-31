import { ago, clock, day, exactly, initials, length, money, plainDate, prices, shortDate, timer, urdu } from '@/lib/words';

const now = new Date(2026, 11, 31, 15, 30);

test('money', () => {
  expect([0, 4000, 45_000, 240_000, 1250, -60_000, 123_456_789].map(money)).toEqual(['$0', '$40', '$450', '$2,400', '$12.50', '-$600', '$1,234,567.89']);
});

test('days are named the way people say them', () => {
  const at = (n: number) => day(new Date(2026, 11, 31 + n, 9), now);
  expect([0, -1, 1, -3, 3, -10, 10].map(at)).toEqual(['today', 'yesterday', 'tomorrow', 'Monday', 'Sunday', '21 Dec', '10 Jan']);
  expect(shortDate(new Date(2025, 0, 5), now)).toBe('5 Jan 2025');
});

test('how long ago', () => {
  const min = (n: number) => ago(new Date(now.getTime() - n * 60_000).toISOString(), now);
  expect([0, 12, 60, 150, 60 * 20].map(min)).toEqual(['just now', '12 minutes ago', '1 hour ago', '2 hours ago', 'yesterday']);
});

test('a date without a time stays that day', () => {
  const d = plainDate('2027-01-10');
  expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2027, 0, 10]);
});

test('clocks and lengths', () => {
  expect([clock(new Date(2026, 0, 1, 0, 5)), clock(new Date(2026, 0, 1, 12, 0)), clock(new Date(2026, 0, 1, 18, 3))]).toEqual(['12:05 am', '12:00 pm', '6:03 pm']);
  expect([length(0), length(40), length(130), exactly(192), exactly(60), timer(94_000)]).toEqual(['1 s', '40 s', '2 min', '3 min 12 s', '1 min', '1:34']);
  expect([initials('Amina Khan'), initials('  sara '), initials('')]).toEqual(['AK', 'S', '']);
});

test('Urdu is read from the right, an English sentence that quotes it is not', () => {
  expect(['لوگو کتنے کا ہے؟', 'Business Website کی قیمت $900 ہے۔', '$12.50 میں تیار', 'logo kitne ka hai?', 'You asked: لوگو کتنے کا ہے؟'].map(urdu)).toEqual([true, true, true, false, false]);
  expect(prices('قیمت $2,400 ہے، یا $900.')).toBe('قیمت \u2066$2,400\u2069 ہے، یا \u2066$900\u2069.');
});
