/** "Download my data" as a page that anyone can read. The API names everything in plain words (Backend: app_users.export). */
import { clock, longDate } from './words';

const WHEN = /^\d{4}-\d\d-\d\d(T\d\d:\d\d.*)?$/;

function one(v: unknown): string {
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v !== 'string' || !WHEN.test(v)) return String(v);
  const d = new Date(v.length === 10 ? v + 'T12:00' : v);
  return Number.isNaN(d.getTime()) ? v : `${longDate(d, new Date(0))}${v.length === 10 ? '' : ', ' + clock(d)}`;
}
const empty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) ? !v.length : typeof v === 'object' && !Object.keys(v as object).length);
const name = (k: string) => { const t = k.replace(/_/g, ' ').replace(/\bfin\b/, 'Fin'); return t[0]!.toUpperCase() + t.slice(1); };

function lines(v: unknown, pad: string): string[] {
  if (Array.isArray(v)) return v.flatMap((x) => (x && typeof x === 'object' ? listed(x as object, pad) : [`${pad}- ${one(x)}`]));
  if (!v || typeof v !== 'object') return [pad + one(v)];
  return Object.entries(v).flatMap(([k, x]) => (empty(x) ? [] : typeof x === 'object' ? [`${pad}${name(k)}:`, ...lines(x, pad + '  ')] : [`${pad}${name(k)}: ${one(x).replace(/\s*\n\s*/g, `\n${pad}  `)}`]));
}
/** One of several: a dash in front, the rest lined up under it. What somebody said goes on one line: "0:05 You: Hi there". */
function listed(v: object, pad: string): string[] {
  const { who, text, at, when } = v as Record<string, unknown>;
  if (typeof who === 'string' && typeof text === 'string') return [`${pad}- ${one(at ?? when ?? '')} ${who}: ${text.replace(/\s*\n\s*/g, `\n${pad}  `)}`.replace(/ {2}(?=\S+:)/, ' ')];
  const all = lines(v, pad + '  ');
  return all.length ? [`${pad}- ${all[0]!.slice(pad.length + 2)}`, ...all.slice(1)] : [];
}

export function asText(d: Record<string, unknown>): string {
  const { made_on: made, ...rest } = d;
  const parts = Object.entries(rest).map(([k, v]) => [name(k).toUpperCase(), ...(empty(v) ? ['  Nothing kept'] : lines(v, '  '))].join('\n'));
  return ['Everything DeepWork keeps about me', ...(made ? [`Made on ${one(made)}`] : []), '', parts.join('\n\n'), ''].join('\n');
}
