/**
 * Google OAuth tokens for the Gmail and Calendar tools: loaded from storage (the database
 * when DATABASE_URL is set) and refreshed when they're about to expire.
 */

import { storageGet, storageSet } from './storage';

export interface GoogleTokens {
  access_token: string;
  refresh_token?: string;
  expiry_date?: number;
  token_type?: string;
  scope?: string;
  email?: string;
  name?: string;
  /** Google rejected the refresh token; only signing in again (which replaces these tokens) fixes it */
  needs_reconnect?: boolean;
  [key: string]: unknown;
}

/** Google's full Gmail access, the only access that allows deleting email permanently */
export const FULL_GMAIL_SCOPE = 'https://mail.google.com/';

/**
 * Google features beyond Gmail and Calendar. Aura asks Google for each one only when the user
 * turns it on (Settings → Integrations → "Allow in Google"), so the first sign-in stays small.
 */
export const GOOGLE_FEATURES = {
  tasks: { label: 'Google Tasks', setting: 'google_tasks', scopes: ['https://www.googleapis.com/auth/tasks'] },
  contacts: { label: 'Google Contacts', setting: 'google_contacts', scopes: ['https://www.googleapis.com/auth/contacts'] },
  drive: { label: 'Google Drive', setting: 'google_drive', scopes: ['https://www.googleapis.com/auth/drive'] },
  // Permanent deletion needs full Gmail access; without it, "delete" moves email to Trash
  fullMail: { label: 'permanent email deletion (full Gmail access)', setting: 'google_deleteEmail', scopes: [FULL_GMAIL_SCOPE] },
} as const;
export type GoogleFeature = keyof typeof GOOGLE_FEATURES;

/** The extra features Google has allowed for this connection */
export function grantedFeatures(tokens: GoogleTokens | null): GoogleFeature[] {
  const granted = new Set(String(tokens?.scope ?? '').split(/\s+/));
  return (Object.keys(GOOGLE_FEATURES) as GoogleFeature[]).filter(f => GOOGLE_FEATURES[f].scopes.every(s => granted.has(s)));
}

/** An error to return from a tool when Google hasn't allowed `feature` yet, else null */
export function missingGoogleFeature(tokens: GoogleTokens, feature: GoogleFeature) {
  if (grantedFeatures(tokens).includes(feature)) return null;
  const { label } = GOOGLE_FEATURES[feature];
  return {
    error: `Google hasn't given Aura access to ${label} yet. Ask the user to open Settings → Integrations and choose "Allow in Google" next to ${label}.`,
    action_needed: 'allow_google_feature',
    feature,
    allowUrl: `/api/auth/google?add=${feature}`,
  };
}

export async function loadGoogleTokens(): Promise<GoogleTokens | null> {
  return storageGet<GoogleTokens>('google-tokens');
}

/** A valid access token, refreshing (and saving) it when it's about to expire; null if that fails */
export async function getValidGoogleToken(tokens: GoogleTokens): Promise<string | null> {
  if (tokens.expiry_date && Date.now() < tokens.expiry_date - 60_000) return tokens.access_token;
  if (!tokens.refresh_token || tokens.needs_reconnect) return null;

  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID || '',
        client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
        refresh_token: tokens.refresh_token,
        grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      // invalid_grant: the refresh token was revoked or expired (Google expires them after 7 days
      // while the OAuth app's publishing status is "Testing"). Retrying can't help, so stop asking
      if (res.status === 400 && body.includes('invalid_grant')) {
        await storageSet('google-tokens', { ...tokens, needs_reconnect: true });
        console.error('[Google] Sign-in expired or was revoked. Reconnect Google in Settings → Integrations.');
        return null;
      }
      console.error('[Google] Token refresh failed:', res.status, body);
      return null;
    }
    const data = await res.json() as { access_token: string; expires_in: number; refresh_token?: string };
    const refreshed: GoogleTokens = {
      ...tokens,
      access_token: data.access_token,
      expiry_date: Date.now() + data.expires_in * 1000,
      // Google sometimes rotates the refresh token
      ...(data.refresh_token && { refresh_token: data.refresh_token }),
    };
    await storageSet('google-tokens', refreshed);
    return refreshed.access_token;
  } catch (err) {
    console.error('[Google] Token refresh failed:', (err as Error).message);
    return null;
  }
}
