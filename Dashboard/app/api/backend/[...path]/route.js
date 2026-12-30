/*
 * Passes the dashboard's actions through to the Python API with the session from the httpOnly cookie.
 * Browser code calls /api/backend/<path> and this forwards it to <API_URL>/api/<path>.
 */
import { cookies } from 'next/headers';
import { API_URL, SESSION_COOKIE } from '@/lib/server';

export const dynamic = 'force-dynamic';

async function forward(request, { params }) {
  const { path } = await params;
  const method = request.method;
  // Changes must come from the dashboard's own scripts: a plain cross-site form can not set this header.
  if (method !== 'GET' && request.headers.get('x-requested-with') !== 'deepwork') {
    return Response.json({ detail: 'Not allowed.' }, { status: 403 });
  }
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return Response.json({ detail: 'Please sign in again.' }, { status: 401 });
  const search = new URL(request.url).search;
  const target = `${API_URL}/api/${path.map(encodeURIComponent).join('/')}${search}`;
  const headers = { Authorization: 'Bearer ' + token };
  const type = request.headers.get('content-type');
  if (type) headers['Content-Type'] = type;
  const init = { method, headers, cache: 'no-store' };
  if (method !== 'GET' && method !== 'HEAD') init.body = await request.arrayBuffer();
  let res;
  try {
    res = await fetch(target, init);
  } catch {
    return Response.json({ detail: 'The DeepWork API is not reachable.' }, { status: 502 });
  }
  // The body goes through as it arrives, so an answer that comes line by line (the email test) shows up live.
  return new Response(res.body, {
    status: res.status,
    headers: { 'Content-Type': res.headers.get('content-type') || 'application/json', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' },
  });
}

export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE };
