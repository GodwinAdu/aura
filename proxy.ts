/**
 * Every page and API call needs a signed-in session (see lib/session.ts), including the
 * agent API that the app forwards to Kernova. Without AURA_PASSWORD, Aura stays locked.
 *
 * Open without signing in: the sign-in page and API, and the WhatsApp webhook (which checks
 * Meta's signature instead).
 */

import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, passwordConfigured, verifySessionToken } from './lib/session';

const PUBLIC_PATHS = ['/login', '/api/session', '/api/webhooks/whatsapp'];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC_PATHS.some(p => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();

  const isApi = pathname.startsWith('/api/') || pathname.startsWith('/v1/');

  if (!passwordConfigured()) {
    if (isApi) {
      return NextResponse.json({ error: 'Aura is locked: set AURA_PASSWORD in .env.local and restart' }, { status: 503 });
    }
    return NextResponse.redirect(new URL('/login', request.url));
  }

  if (verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  // The mobile app sends its session token as a bearer token (it has no cookies)
  const bearer = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (isApi && verifySessionToken(bearer)) return NextResponse.next();

  if (isApi) return NextResponse.json({ error: 'Sign in to Aura first' }, { status: 401 });
  const login = new URL('/login', request.url);
  login.searchParams.set('next', `${pathname}${search}`);
  return NextResponse.redirect(login);
}

export const config = {
  // Everything except Next's own static files, public assets, and the service worker script
  matcher: ['/((?!_next/static|_next/image|favicon\\.ico|sw\\.js$|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp|webmanifest|txt|xml)$).*)'],
};
