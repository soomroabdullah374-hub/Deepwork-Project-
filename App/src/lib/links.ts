/** Links from notifications, emails and the website, and what to open after signing in. */
import type { Href } from 'expo-router';

const SCREENS = /^\/(?:|call|call\/c_\d+|callback|chat|orders|order\/DW-\d{4}-\d{4}|services|service\/[A-Z]{2,3}-\d{3}|request|work|about|account)$/;

/** "deepwork://call/c_0123", "https://…/get-app?open=callback" or "/order/DW-2026-0042" -> a screen of this app, or null */
export function screenFor(link: string): Href | null {
  let path = link.replace(/^[a-z][a-z0-9+.-]*:\/\//i, (scheme) => (/^https?:/i.test(scheme) ? '\0' : '/'));
  if (path.startsWith('\0')) path = path.replace(/^\0[^/?#]*/, '') || '/';
  const [, where = '/', query = ''] = /^([^?#]*)(?:\?([^#]*))?/.exec(path)!;
  let to = '/' + where.split('/').filter(Boolean).join('/');
  if (to === '/get-app') { // the website's "get the app" page: with the app installed it opens what the page was for
    const what = /(?:^|&)open=([\w-]+)/.exec(query)?.[1] ?? 'call';
    to = /^c_\d+$/.test(what) ? '/call/' + what : '/' + what;
  }
  if (!SCREENS.test(to)) return null;
  const answer = /(?:^|&)answer=(c_\d+)(?:&|$)/.exec(query)?.[1], id = /(?:^|&)id=(\d+)(?:&|$)/.exec(query)?.[1];
  return (to === '/call' && answer ? `/call?answer=${answer}` : to === '/callback' && id ? `/callback?id=${id}` : to) as Href;
}

let wanted: Href | null = null;
export const keepForLater = (to: Href | null) => { wanted = to; };
export const takeWanted = () => { const w = wanted; wanted = null; return w; };
