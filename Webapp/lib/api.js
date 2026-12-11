/*
 * The DeepWork API, called straight from the visitor's browser (the API allows this site's address), so its
 * rate limits see each visitor's own connection.
 */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export const OFFLINE = 'We could not reach DeepWork. Check your connection and try again.';
const BUSY = 'Too many tries in a short time. Wait a minute, then try again.';
const BROKEN = 'Something went wrong on our side. Try again in a moment.';

/** Call /api/public/<path>. Resolves with the JSON body; rejects with an ApiError whose message can be shown. */
export async function api(method, path, body, { signal } = {}) {
  let res;
  try {
    res = await fetch(API_URL + '/api/public' + path, {
      method,
      headers: body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit',
      signal,
    });
  } catch (e) {
    if (e && e.name === 'AbortError') throw e;
    throw new ApiError(OFFLINE, 0);
  }
  let data = null;
  if (res.status !== 204) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const detail = data && data.detail;
    const message = res.status === 429 ? BUSY : typeof detail === 'string' && detail ? detail : BROKEN;
    throw new ApiError(message, res.status);
  }
  return data;
}

/** Fire-and-forget report for the visit counter: plain text, so no preflight, and it survives the page closing. */
export function beacon(path, payload) {
  const url = API_URL + '/api/public' + path;
  const text = JSON.stringify(payload);
  try {
    if (navigator.sendBeacon && navigator.sendBeacon(url, new Blob([text], { type: 'text/plain' }))) return;
  } catch {
    /* fall through to fetch */
  }
  fetch(url, { method: 'POST', body: text, headers: { 'Content-Type': 'text/plain' }, keepalive: true, credentials: 'omit' }).catch(() => {});
}
