/*
 * Server-side data loading for the dashboard screens.
 * The session token lives in an httpOnly cookie (dw_session) set by /api/session; the browser never sees it.
 */
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export const API_URL = (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');
export const SESSION_COOKIE = 'dw_session';

/** Fetch /api/screens/<name> for the signed-in user. Sends visitors without a valid session to /login. */
export async function getScreen(name, params = {}, here = '/') {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)])).toString();
  return getApi(`/screens/${name}${qs ? '?' + qs : ''}`, here);
}

/** Fetch /api<path> for the signed-in user: the data, or { error } with words to show. */
export async function getApi(path, here = '/') {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) redirect('/login?next=' + encodeURIComponent(here));
  let res;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      headers: { Authorization: 'Bearer ' + token },
      cache: 'no-store',
    });
  } catch {
    return { error: 'The DeepWork API is not reachable. Check that the backend is running.' };
  }
  if (res.status === 401) redirect('/login?expired=1&next=' + encodeURIComponent(here));
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    return { error: typeof body.detail === 'string' ? body.detail : 'This screen could not be loaded.' };
  }
  return res.json();
}
