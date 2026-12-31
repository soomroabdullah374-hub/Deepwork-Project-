/** What the API answers (Backend/app/routers/app_api.py). */
export type Lang = 'en' | 'ur';
export type Settings = { lang: Lang; speed: 0 | 1 | 2; captions: boolean; recordings: boolean; updates: boolean; news: boolean };
export type Me = { name: string; email: string; business: string; phone: string; google: boolean; settings: Settings; recordings_kept: number };

export type OrderStatus = string;
export type Note = { text: string; by: string; at: string };
export type Order = {
  number: string; mine: boolean; name: string; code: string; area: string; items: { name: string; cents: number | null }[];
  status: OrderStatus; /** 0 confirmed … 4 delivered, 5 finished */ step: number; at: (string | null)[]; due: string | null; review: string | null;
  updated: string; updated_by: string | null; note: Note | null; coordinator: string; total: number; quote: boolean; paid: number; left: number; paid_state: number;
  pay: string; files: string | null; call: string | null;
};
export type Update = { id: number; kind: 'note' | 'payment' | 'review' | 'delivered' | 'status'; text: string; order: string; name: string; at: string; new: boolean };
export type Orders = { orders: Order[]; updates: Update[]; new: number };

export type Recent =
  | { kind: 'call'; ref: string; title: string; at: string; secs: number }
  | { kind: 'callback'; id: number; title: string; slot: string; at: string; with: string }
  | { kind: 'chat'; title: string; at: string };
export type Home = { name: string; new: number; order: Order | null; active: number; recent: Recent[]; fin: { reply: number | null; on: boolean }; at: string };

export type Draft = {
  code: string; area: string; title: string; items: { code: string; name: string; cents: number | null }[]; rows: { k: string; l: string; v: string }[];
  cents: number; quote: boolean; days: number | null;
};
export type CallSummary = {
  ref: string; title: string; at: string; secs: number; tag: string; live: boolean; summary: string; draft: Draft | null; order: string | null; owner: string;
  lines: { who: 'fin' | 'you' | 'team'; t: string }[]; rating: number | null; recording: boolean; callback: { ref: string; slot: string; way: 'app' | 'phone' } | null;
};
export type Message = {
  id: number; who: 'fin' | 'you' | 'team'; by: string | null; text: string; at: string;
  card: { code: string; price: string; days: number | null } | null; link: { t: string; to: string } | null;
};
export type Chat = { messages: Message[]; more: boolean; chips: string[]; greeting: string };
export type PastCall = { ref: string; title: string; at: string; secs: number; tag: string; unsent: boolean };
export type Booking = { id: number; ref: string; slot: string; topic: string; way: 'app' | 'phone'; phone: string; note: string };
export type Times = { days: { date: string; slots: { t: string; taken: boolean }[] }[]; booked: Booking[]; with: string; phone: string };
