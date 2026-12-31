/** The API, played by the test: answers by "METHOD /path", and remembers what was asked. */
import { chat, home, me, orders, past, site, summary, times } from './answers';

type Answer = object | ((body: unknown) => object);
export type Asked = { what: string; body: unknown; token: string | null };

export const asked: Asked[] = [];
const usual: Record<string, Answer> = {
  'GET /api/public/site': site, 'GET /api/app/me': me, 'GET /api/app/home': home, 'GET /api/app/orders': orders, 'GET /api/app/calls': { calls: past },
  'GET /api/app/calls/c_12': summary, 'GET /api/app/chat': chat, 'GET /api/app/callbacks': times, 'GET /api/app/ringing': { call: null },
  'GET /api/app/auth/options': { google: true, email: true }, 'POST /api/app/updates/seen': { ok: true }, 'POST /api/app/me/push': { ok: true },
  ...Object.fromEntries(orders.orders.map((o) => ['GET /api/app/orders/' + o.number, o])),
};
let answers = { ...usual };

/** Other answers for one test. A number is an error with that status. */
export function answer(more: Record<string, Answer>) { answers = { ...answers, ...more }; }
export const sorry = (status: number, detail: string) => ({ __status: status, detail });
export function startServer() { answers = { ...usual }; asked.length = 0; }
/** what the latest request of this kind sent */
export const bodyOf = (what: string) => asked.filter((a) => a.what === what).at(-1)?.body;

globalThis.fetch = jest.fn(async (input: unknown, init: RequestInit = {}) => {
  const path = String(input).replace(/^https?:\/\/[^/]+/, '').split('?')[0]!, what = `${init.method ?? 'GET'} ${path}`;
  const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
  asked.push({ what, body, token: (init.headers as Record<string, string> | undefined)?.Authorization?.slice(7) ?? null });
  const a = answers[what], out = (await (typeof a === 'function' ? a(body) : a)) as { __status?: number } | undefined;
  const status = out ? out.__status ?? 200 : 404;
  return { ok: status < 400, status, json: async () => out ?? { detail: `No answer for ${what}` } } as Response;
}) as typeof fetch;
