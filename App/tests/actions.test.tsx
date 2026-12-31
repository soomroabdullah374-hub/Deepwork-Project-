/** What a customer does in the app, and what the server is told. */
import { screen } from 'expo-router/testing-library';
import type { Booking, CallSummary, Message } from '@/lib/types';
import { chat, summary } from './answers';
import { handedOver } from './animations';
import { kept } from './keys';
import { open, press, sees, type, wait, watchForComplaints } from './phone';
import { answer, asked, bodyOf, sorry } from './server';

jest.mock('expo-device', () => ({ isDevice: false }));
kept.set('session', 'token-1');
watchForComplaints();
const told = (what: string) => asked.filter((a) => a.what === what).length;

test('check what Fin wrote down, change a line, send it to the team', async () => {
  const draft = summary.draft!, changed: CallSummary = { ...summary, draft: { ...draft, rows: [{ ...draft.rows[0]!, v: 'Bloom Cakes' }, draft.rows[1]!] } };
  answer({ 'PATCH /api/app/calls/c_12': changed, 'POST /api/app/calls/c_12/send': sorry(503, 'We could not send it. Try again in a moment.') });
  await open('/call/c_12');
  await press('Edit for');
  await type('For', 'Bloom Cakes');
  await press('Save for');
  expect(bodyOf('PATCH /api/app/calls/c_12')).toEqual({ rows: { business: 'Bloom Cakes' } });
  expect(sees('Bloom Cakes')).toBe(true);
  await press('Send to the team');
  expect(sees('We could not send it. Try again in a moment.')).toBe(true);
  answer({ 'POST /api/app/calls/c_12/send': { number: 'DW-2026-0077' }, 'GET /api/app/calls/c_12': { ...changed, order: 'DW-2026-0077' } });
  const before = handedOver.count;
  await press('Send to the team');
  expect(sees('DW-2026-0077')).toBe(true);
  expect(screen.queryAllByRole('button', { name: 'Send to the team' })).toEqual([]);
  expect(handedOver.count).toBeGreaterThan(before);            // the check mark is drawn
});

test('book a call back on the phone', async () => {
  answer({ 'POST /api/app/callbacks': (b) => { const x = b as { date: string; time: string; phone: string; topic: string; note: string }; return { id: 22, ref: 'CB-0022', slot: `${x.date}T${x.time}:00+05:00`, topic: x.topic, way: 'phone', phone: x.phone, note: x.note } satisfies Booking; } });
  await open('/callback');
  await press(/Saturday 2 Jan/);
  await press('2:00 pm');
  await press(/^A normal phone call/, 'radio');
  await type('Phone number', '0300 1112223');
  await press('A price');
  await type('Anything we should read first? Optional', '  a menu for my bakery ');
  await press('Book this call');
  expect(bodyOf('POST /api/app/callbacks')).toEqual({ date: '2027-01-02', time: '14:00', way: 'phone', phone: '0300 1112223', topic: 'A price', note: 'a menu for my bakery' });
  expect(sees('Saturday') && sees('2:00 pm')).toBe(true);
  expect(screen.getAllByRole('button', { name: 'Add to my calendar' })).toHaveLength(1);
});

test('write to Fin; a message that did not get through can be sent again', async () => {
  const mine: Message = { id: 3, who: 'you', by: null, text: 'And a website?', at: new Date().toISOString(), card: null, link: null };
  const reply: Message = { ...mine, id: 4, who: 'fin', text: 'A Business Website is $900 and takes about 10 days.', card: { code: 'WEB-002', price: '$900', days: 10 } };
  answer({ 'POST /api/app/chat': sorry(503, 'Fin is not answering right now.') });
  await open('/chat');
  await type('Message Fin', 'And a website?');
  await press('Send');
  expect(sees('Fin is not answering right now.')).toBe(true);
  answer({ 'POST /api/app/chat': { messages: [mine, reply] }, 'GET /api/app/chat': { ...chat, messages: [...chat.messages, mine, reply] } });
  await press(/Send it again/);
  expect(told('POST /api/app/chat')).toBe(2);
  expect(bodyOf('POST /api/app/chat')).toEqual({ message: 'And a website?' });
  expect(sees('A Business Website is $900 and takes about 10 days.')).toBe(true);
  expect(sees('Fin is not answering right now.')).toBe(false);
  expect(screen.getAllByText('And a website?')).toHaveLength(1);
});

test('start a project, step by step', async () => {
  answer({ 'POST /api/app/requests/project': { number: 'DW-2026-0078' } });
  await open('/request');
  await press('Business Website');
  await press('Continue');
  await type('Your business or project name', 'Bloom Bakery');
  await type('What should it do?', 'Show our cakes');
  await press('$500 to $2,000');
  await press('Continue');
  await press('Continue');
  expect(sees('Bloom Bakery') && sees('$500 to $2,000')).toBe(true);           // everything once more, before it goes out
  await press('Send request');
  await wait(1500);
  expect(bodyOf('POST /api/app/requests/project')).toEqual({ services: ['WEB-002'], business: 'Bloom Bakery', about: 'Show our cakes', budget: 1, when: expect.any(Number), updates: ['app'], phone: '' });
  expect(sees('DW-2026-0078')).toBe(true);
});
