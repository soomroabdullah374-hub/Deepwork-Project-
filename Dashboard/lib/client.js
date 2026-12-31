'use client';
/*
 * Browser-side calls to the API, through the dashboard's own /api/backend proxy (which adds the session).
 */

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function detail(body, status) {
  const d = body && body.detail;
  if (typeof d === 'string') return d;
  if (d && typeof d === 'object' && d.message) return d.message;
  if (status === 404) return 'That could not be found. It may have been removed.';
  if (status >= 500) return 'Something went wrong on the server. Try again.';
  return 'That did not work. Try again.';
}

/** Call the API: api('PATCH', '/orders/DW-2026-0001', { status: 'Confirmed' }). Throws ApiError with a readable message. */
export async function api(method, path, body) {
  const init = { method, headers: { 'X-Requested-With': 'deepwork' }, cache: 'no-store' };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch('/api/backend' + path, init);
  } catch {
    throw new ApiError('No connection. Check your internet and try again.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw refused(res, data);
  return data;
}

/** The error to show for a refused request. An expired session goes to the sign-in page. */
function refused(res, data) {
  if (res.status === 401 && typeof window !== 'undefined') {
    window.location.href = '/login?expired=1&next=' + encodeURIComponent(window.location.pathname + window.location.search);
  }
  return new ApiError(detail(data, res.status), res.status);
}

/** Like api('POST', ...), for an answer that comes one JSON object a line: onLine gets each one as it arrives. */
export async function stream(path, body, onLine, signal) {
  const init = { method: 'POST', headers: { 'X-Requested-With': 'deepwork', 'Content-Type': 'application/json' }, cache: 'no-store', body: JSON.stringify(body), signal };
  let res;
  try {
    res = await fetch('/api/backend' + path, init);
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError('No connection. Check your internet and try again.', 0);
  }
  if (!res.ok || !res.body) throw refused(res, await res.json().catch(() => ({})));
  const reader = res.body.getReader();
  const text = new TextDecoder();
  let rest = '';
  for (;;) {
    const { value, done } = await reader.read();
    rest += done ? text.decode() : text.decode(value, { stream: true });
    const lines = rest.split('\n');
    rest = done ? '' : lines.pop();
    for (const line of lines) if (line.trim()) onLine(JSON.parse(line));
    if (done) return;
  }
}

/** Fresh data for a screen, e.g. screen('orders'). */
export function screen(name, params) {
  const qs = params ? '?' + new URLSearchParams(params).toString() : '';
  return api('GET', '/screens/' + name + qs);
}

// what the menu and the top bar show, and when it was asked for
let nav = null;
let navAt = Date.now();

/**
 * Give a design component live data: reload() fetches the screen again into state.api, and
 * poll() repeats that every few seconds while the tab is visible.
 */
export function attachData(component, name, params) {
  // React's strict mode mounts, unmounts and mounts again: start each mount fresh
  component.__gone = false;
  const load = async (repeat) => {
    try {
      const ask = typeof params === 'function' ? params() : params;
      // a repeat brings the menu's data along only when that is half a minute old or one of its counts has changed
      const d = await screen(name, repeat && nav && Date.now() - navAt < 28000 ? { ...ask, seen: nav.mark } : ask);
      if (d.nav) shareNav(d.nav);
      else d.nav = nav;
      if (!component.__gone) component.setState({ api: d, apiError: null });
      return d;
    } catch (e) {
      if (!component.__gone) component.setState({ apiError: e.message });
      return null;
    }
  };
  component.reload = () => load(false);
  component.poll = (ms) => {
    clearInterval(component.__poll);
    component.__poll = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') load(true);
    }, ms);
  };
  component.stopData = () => {
    component.__gone = true;
    clearInterval(component.__poll);
  };
}

/** Run an action, then reload the screen. Shows the error in state.toast when it fails. */
export async function run(component, fn, okText) {
  try {
    const out = await fn();
    if (component.reload) await component.reload();
    if (okText) toast(component, okText);
    return out;
  } catch (e) {
    toast(component, e.message || 'That did not work.', true);
    return null;
  }
}

/** A short message at the bottom of the screen (rendered by <Toaster/> in the layout). */
export function toast(component, text, bad = false) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dw:toast', { detail: { text, bad } }));
}

/** Tell the navigation and top bar about fresh counts. */
export function shareNav(fresh) {
  if (!fresh || typeof window === 'undefined') return;
  nav = fresh;
  navAt = Date.now();
  window.dispatchEvent(new CustomEvent('dw:nav', { detail: fresh }));
}

/** Fresh counts, notifications and banner while the tab is open, when no screen has brought them for half a minute. */
export function keepNavFresh() {
  if (document.visibilityState !== 'visible' || Date.now() - navAt < 33000) return;
  navAt = Date.now();   // also when it fails: the next try is in half a minute
  screen('nav').then(shareNav).catch(() => {});
}
