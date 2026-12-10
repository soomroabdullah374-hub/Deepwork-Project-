import { NextResponse } from 'next/server';

// Every dashboard screen needs a signed-in team member. The API checks the session token on
// every request; this only sends visitors without a session to the sign-in screen first.
export function proxy(request) {
  const { pathname, search } = request.nextUrl;
  if (pathname === '/login' || pathname.startsWith('/api/')) return NextResponse.next();
  if (request.cookies.get('dw_session')?.value) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = '?next=' + encodeURIComponent(pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!_next/|favicon\\.svg|.*\\.(?:png|jpg|svg|ico|webp|txt)$).*)'],
};
