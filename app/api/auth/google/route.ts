import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { GOOGLE_FEATURES, type GoogleFeature } from '@/lib/google';

/** Cookie holding the OAuth state while the user is at Google (checked by the callback) */
const OAUTH_STATE_COOKIE = 'aura_oauth_state';

/**
 * GET /api/auth/google — Redirect to Google OAuth consent screen.
 * Requests Gmail + Calendar access, plus the features in ?add=tasks,contacts,drive. Access granted
 * before is kept (include_granted_scopes), so adding a feature doesn't drop the others.
 */
export async function GET(req: NextRequest) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/api/auth/google/callback';

  if (!clientId) {
    return NextResponse.json({ error: 'GOOGLE_CLIENT_ID not configured' }, { status: 500 });
  }

  const scopes = [
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/gmail.send',
    'https://www.googleapis.com/auth/gmail.modify',
    'https://www.googleapis.com/auth/calendar.readonly',
    'https://www.googleapis.com/auth/calendar.events',
    'https://www.googleapis.com/auth/userinfo.email',
    'https://www.googleapis.com/auth/userinfo.profile',
    ...(req.nextUrl.searchParams.get('add') ?? '').split(',')
      .filter((f): f is GoogleFeature => f in GOOGLE_FEATURES)
      .flatMap(f => GOOGLE_FEATURES[f].scopes),
  ].join(' ');

  // A random state, checked on the way back, so a link someone else started can't connect
  // their Google account to this Aura
  const state = randomBytes(24).toString('base64url');

  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?` +
    `client_id=${encodeURIComponent(clientId)}` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&response_type=code` +
    `&scope=${encodeURIComponent(scopes)}` +
    `&access_type=offline` +
    `&include_granted_scopes=true` +
    `&prompt=consent` +
    `&state=${state}`;

  const res = NextResponse.redirect(authUrl);
  res.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: req.nextUrl.protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https',
    path: '/api/auth/google',
    maxAge: 10 * 60,
  });
  return res;
}
