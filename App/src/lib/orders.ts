/** How the app talks about an order. */
import type { Order } from './types';
import { plainDate, shortDate } from './words';

export const STEPS = ['Order confirmed', 'Kick-off call', 'In progress', 'Your review', 'Delivered'];
const DOING: Record<string, string> = { Development: 'being built', AI: 'being built', Video: 'being edited', Animation: 'being animated', Design: 'being designed' };

export const cancelled = (o: Order) => o.status === 'Cancelled';
/** Nothing left to wait for. */
export const over = (o: Order) => o.step >= 5 || cancelled(o);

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
