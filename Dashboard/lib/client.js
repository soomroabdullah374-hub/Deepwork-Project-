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
  if (res.status === 401 && typeof window !== 'undefined') {
    window.location.href = '/login?expired=1&next=' + encodeURIComponent(window.location.pathname + window.location.search);
  }
  if (!res.ok) throw new ApiError(detail(data, res.status), res.status);
  return data;
}

/** Fresh data for a screen, e.g. screen('orders'). */
export function screen(name, params) {
  const qs = params ? '?' + new URLSearchParams(params).toString() : '';
  return api('GET', '/screens/' + name + qs);
}

/**
 * Give a design component live data: reload() fetches the screen again into state.api, and
 * poll() repeats that every few seconds while the tab is visible.
 */
export function attachData(component, name, params) {
  // React's strict mode mounts, unmounts and mounts again: start each mount fresh
  component.__gone = false;
  component.reload = async () => {
    try {
      const d = await screen(name, typeof params === 'function' ? params() : params);
      if (!component.__gone) component.setState({ api: d, apiError: null });
      shareNav(d && d.nav);
      return d;
    } catch (e) {
      if (!component.__gone) component.setState({ apiError: e.message });
      return null;
    }
  };
  component.poll = (ms) => {
    clearInterval(component.__poll);
    component.__poll = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') component.reload();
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
export function shareNav(nav) {
  if (nav && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dw:nav', { detail: nav }));
}
