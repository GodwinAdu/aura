import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { storageSet } from '@/lib/storage';

const OAUTH_STATE_COOKIE = 'aura_oauth_state';

function sameState(a: string | null, b: string | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

/** Redirects to Settings and clears the state cookie */
function finish(req: NextRequest, query: string): NextResponse {
  const res = NextResponse.redirect(new URL(`/settings?${query}`, req.url));
  res.cookies.set(OAUTH_STATE_COOKIE, '', { path: '/api/auth/google', maxAge: 0 });
  return res;
}

/**
 * Google OAuth callback — stores tokens to database (production) or file (dev).
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get('code');
  const error = searchParams.get('error');

  if (error) {
    return finish(req, 'error=google_auth_denied');
  }

  // The state must match the one this browser was given when it started connecting
  if (!sameState(searchParams.get('state'), req.cookies.get(OAUTH_STATE_COOKIE)?.value)) {
    return finish(req, 'error=state_mismatch');
  }

  if (!code) {
    return finish(req, 'error=no_code');
  }

  const clientId = process.env.GOOGLE_CLIENT_ID!;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET!;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/api/auth/google/callback';

  try {
    // Exchange code for tokens
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      console.error('Token exchange failed:', await tokenRes.text());
      return finish(req, 'error=token_failed');
    }

    const tokens = await tokenRes.json();

    // Get user info
    const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const userInfo = userRes.ok ? await userRes.json() : {};

    // Store tokens — auto-detects PostgreSQL vs file
    await storageSet('google-tokens', {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      token_type: tokens.token_type,
      expiry_date: Date.now() + (tokens.expires_in * 1000),
      scope: tokens.scope,
      email: userInfo.email,
      name: userInfo.name,
      picture: userInfo.picture,
      connected_at: new Date().toISOString(),
    });

    console.log(`✓ Google connected: ${userInfo.email}`);
    return finish(req, 'success=google_connected');
  } catch (err: any) {
    console.error('Google OAuth error:', err.message);
    return finish(req, 'error=oauth_failed');
  }
}
