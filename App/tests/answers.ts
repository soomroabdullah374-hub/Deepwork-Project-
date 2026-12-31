/** What the API answers for one customer, checked against the app's own types. `now` is Thursday 31 December 2026, 3 pm in Karachi. */
import type { Booking, CallSummary, Chat, Home, Me, Order, Orders, PastCall, Times } from '@/lib/types';
import type { Site } from '@/lib/site';

export const NOW = Date.parse('2026-12-31T15:00:00+05:00');
const before = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();

export const me: Me = {
  name: 'Sara Ahmed', email: 'sara@bloom.example', business: 'Bloom Bakery', phone: '0300 1234567', google: true, recordings_kept: 2,
  settings: { lang: 'en', speed: 1, captions: true, recordings: true, updates: true, news: false },
};

const order = (o: Partial<Order>): Order => ({
  number: 'DW-2026-0043', mine: true, name: 'Business Website', code: 'WEB-002', area: 'Development', items: [{ name: 'Business Website', cents: 90_000 }],
  status: 'In progress', step: 2, at: [before(700), before(600), before(500), null, null], due: '2027-01-14', review: '2027-01-10', updated: before(2), updated_by: 'Amina Khan',
  note: { text: 'Home and Treatments pages are built.', by: 'Amina Khan', at: before(2) }, coordinator: 'Amina Khan',
  total: 90_000, quote: false, paid: 45_000, left: 45_000, paid_state: 1, pay: 'Bank transfer', files: null, call: 'c_12', ...o,
});
const website = order({});
const reel = order({ number: 'DW-2026-0048', name: 'Short-form Reel Pack', code: 'VID-001', area: 'Video', items: [{ name: 'Short-form Reel Pack', cents: 20_000 }], status: 'In review', step: 3, at: [before(200), before(190), before(150), before(20), null], total: 20_000, left: 0, paid: 20_000, paid_state: 2, note: null });
const logo = order({ number: 'DW-2026-0031', name: 'Logo and Brand Kit', code: 'GFX-001', area: 'Design', items: [{ name: 'Logo and Brand Kit', cents: 30_000 }], status: 'Delivered', step: 5, at: [before(1500), before(1400), before(1300), before(1200), before(1100)], files: 'https://files.example/logo.zip', total: 30_000, left: 0, paid: 30_000, paid_state: 2 });
export const orders: Orders = { orders: [website, reel, logo], new: 1, updates: [{ id: 3, kind: 'review', text: 'The first cut is ready for your notes', order: reel.number, name: reel.name, at: before(20), new: true }] };

export const home: Home = {
  name: me.name, new: 1, order: website, active: 2, fin: { reply: 0.9, on: true }, at: before(0),
  recent: [{ kind: 'call', ref: 'c_12', title: 'Online store for the bakery', at: before(4), secs: 192 }, { kind: 'chat', title: 'How much is a logo?', at: before(30) }],
};

export const past: PastCall[] = [
  { ref: 'c_12', title: 'Online store for the bakery', at: before(4), secs: 192, tag: 'Order', unsent: true },
  { ref: 'c_11', title: 'Price of a logo', at: before(300), secs: 58, tag: 'Question', unsent: false },
];

export const summary: CallSummary = {
  ref: 'c_12', title: 'Online store for the bakery', at: before(4), secs: 192, tag: 'Order', live: false, owner: 'Amina', order: null, rating: null, recording: true, callback: null,
  summary: 'Sara wants an online store for Bloom Bakery with card payments.',
  draft: {
    code: 'WEB-003', area: 'Development', title: 'E-commerce Store', items: [{ code: 'WEB-003', name: 'E-commerce Store', cents: 240_000 }], cents: 240_000, quote: false, days: 21,
    rows: [{ k: 'business', l: 'For', v: 'Bloom Bakery' }, { k: 'delivery', l: 'Delivery', v: 'About 21 working days' }],
  },
  lines: [{ who: 'fin', t: 'Hi Sara, Fin here from DeepWork.' }, { who: 'you', t: 'I need an online shop for my bakery.' }],
};

export const chat: Chat = {
  greeting: 'Hi Sara. Ask me about prices, timelines or your orders.', chips: ['Track my order', 'Talk to a person'], more: false,
  messages: [
    { id: 1, who: 'you', by: null, text: 'How much is a logo?', at: before(30), card: null, link: null },
    { id: 2, who: 'fin', by: null, text: 'A Logo and Brand Kit is $300 and takes about 7 days.', at: before(30), card: { code: 'GFX-001', price: '$300', days: 7 }, link: null },
  ],
};

const booked: Booking = { id: 21, ref: 'CB-0021', slot: '2027-01-01T14:00:00+05:00', topic: 'A new project', way: 'app', phone: '', note: '' };
const slots = ['09:00', '10:00', '11:00', '14:00', '15:00', '16:00'];
export const times: Times = { with: 'Amina Khan', phone: me.phone, booked: [booked], days: ['2027-01-01', '2027-01-02', '2027-01-04', '2027-01-05', '2027-01-06'].map((date) => ({ date, slots: slots.map((t) => ({ t, taken: t === '10:00' })) })) };

const week = (n: number): Site['hours'] => Array.from({ length: 7 }, (_, i) => [i < n ? 1 : 0, '09:00', '18:00']);
export const site: Partial<Site> = {
  hours: week(6), tz: 'Asia/Karachi', tzLabel: 'PKT', owner: 'Amina', ownerName: 'Amina Khan', email: 'hello@deepwork.example', web: 'https://deepwork.example', answering: true,
  services: [{ code: 'WEB-002', price: '$900', cents: 90_000, days: 10, av: 'available' }, { code: 'GFX-001', price: '$300', cents: 30_000, days: 7, av: 'paused' }, { code: 'VID-002', price: '$45', cents: 4_500, days: 5, av: 'limited' }],
};
