/**
 * Google token refresh: a refresh token Google rejected (invalid_grant) is remembered, so Aura
 * stops retrying it on every tool call and Settings can ask the user to reconnect.
 */

import { describe, it, expect, afterEach, vi } from 'vitest';

const saved = new Map<string, unknown>();
vi.mock('../lib/storage', () => ({
  storageGet: async (key: string) => saved.get(key) ?? null,
  storageSet: async (key: string, value: unknown) => { saved.set(key, value); },
}));

const { getValidGoogleToken } = await import('../lib/google');

afterEach(() => {
  saved.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const expired = { access_token: 'old', refresh_token: 'dead', expiry_date: Date.now() - 1000, email: 'me@example.com' };

describe('Google token refresh', () => {
  it('marks a rejected refresh token and stops asking Google', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn(async () => new Response('{"error":"invalid_grant","error_description":"Bad Request"}', { status: 400 }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await getValidGoogleToken(expired)).toBeNull();
    const stored = saved.get('google-tokens') as Record<string, unknown>;
    expect(stored).toMatchObject({ email: 'me@example.com', needs_reconnect: true });

    expect(await getValidGoogleToken(stored as typeof expired)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not mark tokens after other failures, so the next call tries again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async () => new Response('unavailable', { status: 503 })));

    expect(await getValidGoogleToken(expired)).toBeNull();
    expect(saved.has('google-tokens')).toBe(false);
  });

  it('saves a refreshed access token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ access_token: 'new', expires_in: 3600 })));

    expect(await getValidGoogleToken(expired)).toBe('new');
    expect(saved.get('google-tokens')).toMatchObject({ access_token: 'new', refresh_token: 'dead' });
  });
});
