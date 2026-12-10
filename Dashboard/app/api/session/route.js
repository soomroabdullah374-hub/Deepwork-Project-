/*
 * Sign in and out. The API's session token is kept in an httpOnly cookie, so page scripts can not read it.
 *   POST   { email, password }          sign in
 *   POST   { invite, name, password }   accept a team invite and sign in
 *   DELETE                              sign out
 */
import { cookies } from 'next/headers';
import { API_URL, SESSION_COOKIE } from '@/lib/server';

export const dynamic = 'force-dynamic';

const HOURS = Number(process.env.SESSION_HOURS || 12);

function message(body, fallback) {
  const d = body && body.detail;
  if (typeof d === 'string') return { message: d };
  if (d && typeof d === 'object') return { message: d.message || fallback, left: d.left };
  return { message: fallback };
}

export async function POST(request) {
  if (request.headers.get('x-requested-with') !== 'deepwork') return Response.json({ message: 'Not allowed.' }, { status: 403 });
  const input = await request.json().catch(() => ({}));
  const invite = typeof input.invite === 'string' && input.invite;
  const url = invite ? `${API_URL}/api/auth/invite/accept` : `${API_URL}/api/auth/login`;
  const payload = invite
    ? { token: invite, name: String(input.name || ''), password: String(input.password || '') }
    : { email: String(input.email || ''), password: String(input.password || '') };
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), cache: 'no-store' });
  } catch {
    return Response.json({ message: 'The DeepWork API is not reachable. Try again in a minute.' }, { status: 502 });
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return Response.json(message(body, 'Sign in did not work. Try again.'), { status: res.status });
  (await cookies()).set(SESSION_COOKIE, body.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: HOURS * 3600,
  });
  return Response.json({ ok: true, user: body.user });
}

export async function DELETE() {
  (await cookies()).delete(SESSION_COOKIE);
  return Response.json({ ok: true });
}

/** Who an invite link is for (the sign-in screen greets them by email). */
export async function GET(request) {
  const token = new URL(request.url).searchParams.get('invite') || '';
  try {
    const res = await fetch(`${API_URL}/api/auth/invite?token=${encodeURIComponent(token)}`, { cache: 'no-store' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return Response.json(message(body, 'This invite link does not work.'), { status: res.status });
    return Response.json(body);
  } catch {
    return Response.json({ message: 'The DeepWork API is not reachable.' }, { status: 502 });
  }
}
