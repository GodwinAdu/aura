import { NextRequest, NextResponse } from 'next/server';
import { storageSet } from '@/lib/storage';

/**
 * Google OAuth callback — stores tokens to database (production) or file (dev).
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get('code');
  const error = searchParams.get('error');

  if (error) {
    return NextResponse.redirect(new URL('/settings?error=google_auth_denied', req.url));
  }

  if (!code) {
    return NextResponse.redirect(new URL('/settings?error=no_code', req.url));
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
      return NextResponse.redirect(new URL('/settings?error=token_failed', req.url));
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
    return NextResponse.redirect(new URL('/settings?success=google_connected', req.url));
  } catch (err: any) {
    console.error('Google OAuth error:', err.message);
    return NextResponse.redirect(new URL('/settings?error=oauth_failed', req.url));
  }
}
