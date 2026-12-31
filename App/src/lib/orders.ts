/** How the app talks about an order. */
import type { Order } from './types';
import { ago, daysAway, firstName, longDate, plainDate, shortDate } from './words';

export const STEPS = ['Order confirmed', 'Kick-off call', 'In progress', 'Your review', 'Delivered'];
const DOING: Record<string, string> = { Development: 'being built', AI: 'being built', Video: 'being edited', Animation: 'being animated', Design: 'being designed' };

export const cancelled = (o: Order) => o.status === 'Cancelled';
/** Nothing left to wait for. */
export const over = (o: Order) => o.step >= 5 || cancelled(o);
/** Which of the five steps it is at. */
export const stepOf = (o: Order) => Math.min(o.step, 4);
export const label = (o: Order) => (cancelled(o) ? 'Cancelled' : o.step >= 5 ? 'Delivered' : `Step ${stepOf(o) + 1} of 5`);

/** "Business Website is being built" */
export function headline(o: Order): string {
  const is = o.items.length > 1 ? 'are' : 'is';
  if (cancelled(o)) return `${o.name} ${is === 'is' ? 'was' : 'were'} cancelled`;
  if (o.step <= 0) return `${o.name} ${is} with the team`;
  if (o.step === 1) return `${o.name} ${is} confirmed`;
  if (o.step === 2) return `${o.name} ${is} ${DOING[o.area] ?? 'being worked on'}`;
  if (o.step === 3) return `${o.name} ${is} ready for your review`;
  return `${o.name} ${is} delivered`;
}

/** "Your review, around 10 Jan" */
export function next(o: Order): string {
  if (cancelled(o)) return 'Nothing more to do';
  if (o.step >= 4) return 'Everything is handed over';
  if (o.step === 3) return 'Waiting for your review';
  if (o.review) return `Your review, around ${shortDate(plainDate(o.review))}`;
  if (o.due) return `Ready around ${shortDate(plainDate(o.due))}`;
  return 'We confirm the date with you';
}

/** What happened last: "Amina updated it 2 hours ago" */
export function latest(o: Order): string {
  if (cancelled(o)) return `Cancelled on ${longDate(new Date(o.updated))}`;
  if (o.step >= 5) return `Delivered on ${longDate(new Date(o.at[4] ?? o.updated))}`;
  if (o.step === 3) return `${o.area === 'Video' ? 'First cut' : 'First version'} ready for your notes`;
  if (o.step <= 0) return `Sent ${ago(o.at[0] ?? o.updated)}, the team confirms it`;
  return `${o.updated_by ? `${firstName(o.updated_by)} updated it` : 'Updated'} ${ago(o.updated)}`;
}

/** ["Expected by, 15 days from now", "14 January"] */
export function expected(o: Order): [string, string] {
  if (o.step >= 5) return ['Delivered on', longDate(new Date(o.at[4] ?? o.updated))];
  if (!o.due) return ['Expected by', 'We agree it with you'];
  const d = plainDate(o.due), n = daysAway(d);
  return [n > 1 ? `Expected by, ${n} days from now` : n === 1 ? 'Expected by, tomorrow' : n === 0 ? 'Expected by, today' : 'Was expected by', longDate(d)];
}

/** When each step was, or will be: "2 December", "Since 9 December", "Around 10 January" */
export function when(o: Order, step: number): string {
  const now = stepOf(o), at = o.at[step], done = o.step >= 5 || step < now;
  if (done) return at ? longDate(new Date(at)) : '';
  if (step === now) return at ? `${step ? 'Since' : 'Sent on'} ${longDate(new Date(at))}` : '';
  const day = step === 4 ? o.due : step === 3 ? o.review : null;
  return day ? `Around ${longDate(plainDate(day))}` : step === now + 1 ? 'Next' : '';
}

/** The step the team's last note belongs to. */
export function noteStep(o: Order): number {
  if (!o.note) return -1;
  const at = Date.parse(o.note.at) + 5000, k = o.at.findLastIndex((t) => t !== null && Date.parse(t) <= at);     // a step and its note are saved together
  return k < 0 ? stepOf(o) : k;
}

/** A colour for a person's initials, always the same one. */
export function shade(name: string): { bg: string; c: string } {
  const k = [...name].reduce((h, x) => (h * 5 + x.charCodeAt(0) + 2) % 9973, 7) % 4;
  return { bg: ['#6A9BCC', '#D97757', '#788C5D', '#5E4A7A'][k]!, c: k === 3 ? '#FAF9F5' : '#141413' };
}
