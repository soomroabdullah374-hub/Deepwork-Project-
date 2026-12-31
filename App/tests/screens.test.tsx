/** Every screen, drawn with the code a phone gets, for somebody who is signed in. */
import { screen } from 'expo-router/testing-library';
import { Linking } from 'react-native';
import { SERVICES } from '@/data/services';
import { handedOver } from './animations';
import { kept } from './keys';
import { open, press, sees, wait, watchForComplaints } from './phone';
import { asked } from './server';

kept.set('session', 'token-1');
watchForComplaints();

test.each<[string, string[]]>([
  ['/', ['Good afternoon, Sara', 'Business Website is being built', 'Open order, 1 more']],
  ['/services', ['28 services, prices as Fin quotes them', '$900', 'Landing Page']],
  ['/orders', ['Active (2)', 'DW-2026-0043', 'First cut ready for your notes']],
  ['/account', ['Bloom Bakery, signed in with Google', 'Today, 3 min, not sent yet', 'Sign out']],
  ['/about', ['One studio in Karachi, for software, AI, data, film and design', 'Team is in now. Fin is always on.', 'hello@deepwork.example']],
  ['/call', ['Ask Fin anything, out loud', 'Start talking']],
  ['/call/c_12', ['E-commerce Store', '$2,400', 'Send to the team', 'Delete recording']],
  ['/chat', ['A Logo and Brand Kit is $300', 'Track my order', 'Yesterday']],
  ['/callback', ['Pick a time. We call you.', 'Booked, tomorrow at 2:00 pm', 'Book this call']],
  ['/request', ['What do you need?', '0 services picked']],
  ['/work', ['9 projects, most ordered through Fin', 'City Dental']],
  ['/order/DW-2026-0043', ['Expected by, 14 days from now', 'Home and Treatments pages are built.', 'Due on delivery', 'Amina Khan']],
])('%s', async (path, texts) => {
  await open(path);
  expect(texts.filter((t) => !sees(t))).toEqual([]);
  expect(asked.filter((a) => !a.what.startsWith('GET /api/public') && a.token !== 'token-1')).toEqual([]);
});

test.each(SERVICES.map((s) => [s.code, s.name] as const))('/service/%s: %s', async (code, name) => {
  const before = handedOver.count;
  await open('/service/' + code);
  expect([name, 'Is it right for you?', 'What you get', 'Changes'].filter((t) => !sees(t))).toEqual([]);
  for (let s = 0; s < 12; s++) await wait(1500);        // the picture plays once through
  expect(handedOver.count - before).toBeGreaterThan(5);
  expect(screen.queryAllByText(/undefined|NaN|\[object/)).toEqual([]);
});

test('Privacy and Terms open on the website', async () => {
  const opened = jest.spyOn(Linking, 'openURL').mockImplementation(async () => {});
  await open('/about');
  await press('Privacy, on our website', 'link');
  await press('Terms, on our website', 'link');
  expect(opened.mock.calls.map(([url]) => url)).toEqual(['https://deepwork.example/privacy', 'https://deepwork.example/terms']);
  opened.mockRestore();
});
