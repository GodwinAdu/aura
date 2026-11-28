/**
 * Starting over: everything Aura knows is deleted, settings and connections are kept unless asked,
 * and only the password plus the word RESET can do it. Storage is local files in a temporary
 * folder; the agent server and Google are faked.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NextRequest } from 'next/server';

let dir: string;
let cwd: string;
let resetAura: typeof import('../lib/reset').resetAura;
let POST: typeof import('../app/api/reset/route').POST;

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  process.env.AURA_PASSWORD = 'correct horse battery staple';
  cwd = process.cwd();
  dir = mkdtempSync(join(tmpdir(), 'aura-reset-'));
  mkdirSync(join(dir, 'kernova-data'));
  process.chdir(dir);
  ({ resetAura } = await import('../lib/reset'));
  ({ POST } = await import('../app/api/reset/route'));
});

afterAll(() => {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
});

const keys = () => readdirSync(join(dir, 'kernova-data')).map(f => f.replace(/\.json$/, '')).sort();
let threads: string[];
let memories: string[];
let revoked: string[];
const originalFetch = globalThis.fetch;

beforeEach(() => {
  rmSync(join(dir, 'kernova-data'), { recursive: true, force: true });
  mkdirSync(join(dir, 'kernova-data'));
  const data: Record<string, unknown> = {
    settings: { timezone: 'Africa/Accra' }, 'google-tokens': { access_token: 'a', refresh_token: 'r' }, push_subscriptions: [{}], vapid_keys: {},
    habit_log: [{}], goals: [{}], expenses: [{}], contacts: [{}], reminders: [{}], notifications: [{}], email_drafts: [{}], memory_keeper_state: {},
    inbox_catchup: {}, automations: {}, gmail_reported_ids: ['x'], 'agent-budgets': {},
  };
  for (const [key, value] of Object.entries(data)) writeFileSync(join(dir, 'kernova-data', `${key}.json`), JSON.stringify(value));
  threads = ['main-chat', 'chat_1', 'chat_2'];
  memories = Array.from({ length: 7 }, (_, i) => `mem${i}`);
  revoked = [];
  globalThis.fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.hostname === 'oauth2.googleapis.com') { revoked.push(url.searchParams.get('token')!); return new Response(null, { status: 200 }); }
    if (url.pathname === '/threads') return Response.json({ threads: threads.map(id => ({ id })) });
    if (url.pathname === '/memory/search') return Response.json({ entries: memories.slice(0, 5).map(id => ({ id })) }); // pages of 5
    if (init?.method === 'DELETE' && url.pathname.startsWith('/threads/')) { threads = threads.filter(t => t !== decodeURIComponent(url.pathname.slice(9))); return Response.json({ deleted: true }); }
    if (init?.method === 'DELETE' && url.pathname.startsWith('/memory/')) { memories = memories.filter(m => m !== decodeURIComponent(url.pathname.slice(8))); return Response.json({ deleted: true }); }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('resetAura', () => {
  it('deletes chats, memories, and saved data, keeping settings, connections, and bookkeeping', async () => {
    const report = await resetAura();
    expect(report).toMatchObject({ chats: 3, memories: 7, problems: [] });
    expect(threads).toEqual([]);
    expect(memories).toEqual([]);
    expect(keys()).toEqual(['agent-budgets', 'automations', 'gmail_reported_ids', 'google-tokens', 'push_subscriptions', 'settings', 'vapid_keys']);
    expect(revoked).toEqual([]);
  });

  it('can also reset settings and disconnect Google (revoking its access) and notifications', async () => {
    await resetAura({ settings: true, connections: true });
    expect(keys()).toEqual(['agent-budgets', 'automations', 'gmail_reported_ids', 'vapid_keys']);
    expect(revoked).toEqual(['r']);
  });
});

describe('POST /api/reset', () => {
  const reset = (body: Record<string, unknown>) => POST(new NextRequest('http://localhost/api/reset', { method: 'POST', body: JSON.stringify(body) }));

  it('needs the word RESET and the password', async () => {
    expect((await reset({ password: 'correct horse battery staple' })).status).toBe(400);
    expect((await reset({ password: 'guess', confirm: 'RESET' })).status).toBe(403);
    expect(keys()).toContain('habit_log'); // nothing deleted
    const ok = await reset({ password: 'correct horse battery staple', confirm: 'RESET' });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ reset: true, chats: 3, memories: 7 });
    expect(keys()).not.toContain('habit_log');
  });
});
