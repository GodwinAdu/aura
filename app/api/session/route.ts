import { NextRequest, NextResponse } from 'next/server';
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  checkPassword,
  createSessionToken,
  passwordConfigured,
  verifySessionToken,
} from '@/lib/session';

/** Wrong passwords allowed per client per window, to stop guessing */
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;
const attempts = new Map<string, { count: number; resetAt: number }>();

function clientKey(req: NextRequest): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'local';
}

function isHttps(req: NextRequest): boolean {
  return req.nextUrl.protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';
}

/** GET /api/session — whether a password is set up and this browser is signed in */
export async function GET(req: NextRequest) {
  return NextResponse.json({
    configured: passwordConfigured(),
    signedIn: verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value),
  });
}

/** POST /api/session { password } — sign in */
export async function POST(req: NextRequest) {
  if (!passwordConfigured()) {
    return NextResponse.json({ error: 'Set AURA_PASSWORD in .env.local and restart Aura.' }, { status: 503 });
  }

  const key = clientKey(req);
  const now = Date.now();
  const record = attempts.get(key);
  if (record && record.resetAt > now && record.count >= MAX_ATTEMPTS) {
    const minutes = Math.ceil((record.resetAt - now) / 60000);
    return NextResponse.json({ error: `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.` }, { status: 429 });
  }

  const { password, client } = await req.json().catch(() => ({}));
  if (!checkPassword(password)) {
    const current = record && record.resetAt > now ? record : { count: 0, resetAt: now + WINDOW_MS };
    current.count++;
    attempts.set(key, current);
    return NextResponse.json({ error: 'That password is not right.' }, { status: 401 });
  }

  attempts.delete(key);
  const token = createSessionToken();
  // The mobile app has no cookies: it gets the token and sends it as "Authorization: Bearer"
  const res = NextResponse.json(client === 'mobile' ? { signedIn: true, token, expiresInSeconds: SESSION_MAX_AGE_SECONDS } : { signedIn: true });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps(req),
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return res;
}

/** DELETE /api/session — sign out */
export async function DELETE() {
  const res = NextResponse.json({ signedIn: false });
  res.cookies.set(SESSION_COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  return res;
}
