/**
 * Sign-in: session tokens, the request gate (proxy.ts), and the sign-in API.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createSessionToken, verifySessionToken, checkPassword, SESSION_COOKIE } from '../lib/session';
import { proxy } from '../proxy';
import { POST as signIn, DELETE as signOut } from '../app/api/session/route';

const saved = { ...process.env };
beforeEach(() => {
  process.env.AURA_PASSWORD = 'correct horse battery staple';
  delete process.env.AURA_SESSION_SECRET;
});
afterEach(() => {
  process.env = { ...saved };
});

const request = (path: string, init: { cookie?: string; headers?: Record<string, string>; method?: string; body?: string } = {}) =>
  new NextRequest(`http://localhost:3000${path}`, {
    method: init.method ?? 'GET',
    headers: { ...(init.cookie && { cookie: init.cookie }), ...init.headers },
    ...(init.body && { body: init.body }),
  });

describe('session tokens', () => {
  it('accepts its own tokens and rejects tampered, expired, and foreign ones', () => {
    const token = createSessionToken();
    expect(verifySessionToken(token)).toBe(true);

    const [expires, signature] = token.split('.');
    expect(verifySessionToken(`${Number(expires) + 1}.${signature}`)).toBe(false);
    expect(verifySessionToken(`${expires}.${signature.slice(0, -1)}x`)).toBe(false);
    expect(verifySessionToken(createSessionToken(Date.now() - 31 * 24 * 3600 * 1000))).toBe(false);
    expect(verifySessionToken(undefined)).toBe(false);
    expect(verifySessionToken('garbage')).toBe(false);
  });

  it('signs every device out when the password changes', () => {
    const token = createSessionToken();
    process.env.AURA_PASSWORD = 'a new password';
    expect(verifySessionToken(token)).toBe(false);
  });

  it('checks the password', () => {
    expect(checkPassword('correct horse battery staple')).toBe(true);
    expect(checkPassword('correct horse')).toBe(false);
    expect(checkPassword(undefined)).toBe(false);
  });
});

describe('request gate', () => {
  it('sends pages to sign-in (remembering where you were going) and refuses API calls', async () => {
    const page = proxy(request('/memory?tab=all'));
    expect(page.status).toBe(307);
    expect(page.headers.get('location')).toBe('http://localhost:3000/login?next=%2Fmemory%3Ftab%3Dall');

    for (const path of ['/api/settings', '/api/agents/assistant/stream', '/api/threads', '/v1/chat/completions']) {
      const res = proxy(request(path));
      expect(res.status, path).toBe(401);
    }
  });

  it('lets signed-in requests through', () => {
    const cookie = `${SESSION_COOKIE}=${createSessionToken()}`;
    for (const path of ['/chat', '/api/settings', '/api/agents/assistant']) {
      const res = proxy(request(path, { cookie }));
      expect(res.headers.get('x-middleware-next'), path).toBe('1');
    }
  });

  it('leaves the sign-in page and the WhatsApp webhook open', () => {
    for (const path of ['/login', '/api/session', '/api/webhooks/whatsapp']) {
      expect(proxy(request(path)).headers.get('x-middleware-next'), path).toBe('1');
    }
  });

  it('stays locked without a password', async () => {
    delete process.env.AURA_PASSWORD;
    expect(proxy(request('/chat')).headers.get('location')).toBe('http://localhost:3000/login');
    const api = proxy(request('/api/settings'));
    expect(api.status).toBe(503);
    expect((await api.json()).error).toMatch(/AURA_PASSWORD/);
    // A token made before can't be used either
    expect(verifySessionToken('123.abc')).toBe(false);
  });
});

describe('sign-in API', () => {
  const post = (password: string, ip = '10.0.0.1') =>
    signIn(request('/api/session', { method: 'POST', body: JSON.stringify({ password }), headers: { 'content-type': 'application/json', 'x-forwarded-for': ip } }));

  it('sets a session cookie for the right password', async () => {
    const res = await post('correct horse battery staple');
    expect(res.status).toBe(200);
    const cookie = res.cookies.get(SESSION_COOKIE);
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe('lax');
    expect(verifySessionToken(cookie?.value)).toBe(true);
  });

  it('refuses wrong passwords, then slows down guessing', async () => {
    const ip = '10.0.0.99';
    for (let i = 0; i < 10; i++) expect((await post('wrong', ip)).status).toBe(401);
    expect((await post('correct horse battery staple', ip)).status).toBe(429);
    // Other clients aren't affected
    expect((await post('correct horse battery staple', '10.0.0.100')).status).toBe(200);
  });

  it('gives the mobile app its token, which then works as a bearer token for the API only', async () => {
    const res = await signIn(request('/api/session', {
      method: 'POST',
      body: JSON.stringify({ password: 'correct horse battery staple', client: 'mobile' }),
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.7' },
    }));
    const { token } = await res.json();
    expect(verifySessionToken(token)).toBe(true);

    const bearer = { headers: { authorization: `Bearer ${token}` } };
    expect(proxy(request('/api/agents/assistant/stream', bearer)).headers.get('x-middleware-next')).toBe('1');
    expect(proxy(request('/api/threads/main-chat/messages', bearer)).headers.get('x-middleware-next')).toBe('1');
    // Pages still need the browser's cookie
    expect(proxy(request('/chat', bearer)).status).toBe(307);
    expect(proxy(request('/api/settings', { headers: { authorization: 'Bearer 123.forged' } })).status).toBe(401);
  });

  it("doesn't put the token in the response for the web app", async () => {
    expect(await (await post('correct horse battery staple', '10.0.0.8')).json()).toEqual({ signedIn: true });
  });

  it('signs out by clearing the cookie', async () => {
    const res = await signOut();
    expect(res.cookies.get(SESSION_COOKIE)?.value).toBe('');
  });
});
