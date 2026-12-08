/**
 * Deleting email: permanent only when Google gave full Gmail access, otherwise to Trash (what
 * failed before: Gmail refused permanent deletes with 403 under the gmail.modify access Aura had).
 * Storage is local files in a temp folder; Gmail is a fake fetch.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let dir: string;
let cwd: string;
let gmail: any;
let storage: typeof import('../lib/storage');
let settings: typeof import('../lib/settings');

const MODIFY = 'https://www.googleapis.com/auth/gmail.modify';
const FULL = 'https://mail.google.com/';

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  cwd = process.cwd();
  dir = mkdtempSync(join(tmpdir(), 'aura-gmail-'));
  mkdirSync(join(dir, 'kernova-data'));
  process.chdir(dir);
  storage = await import('../lib/storage');
  settings = await import('../lib/settings');
  gmail = (await import('../agents/tools/gmail')).default;
  await settings.updateSettings({ google_deleteEmail: true });
});

afterAll(() => {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
});

afterEach(() => vi.unstubAllGlobals());

const ctx = { autonomous: false, log: () => {}, env: {} };

async function connect(scope: string) {
  await storage.storageSet('google-tokens', { access_token: 'tok', expiry_date: Date.now() + 3_600_000, scope });
}

/** A fake Gmail: records calls; `refuse` makes permanent deletes fail like Google does without full access */
function fakeGmail(options: { refuse?: boolean; matching?: string[] } = {}) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push(`${method} ${url.replace('https://gmail.googleapis.com/gmail/v1/users/me/', '')}`);
    if (url.includes('/batchDelete') || method === 'DELETE') {
      return options.refuse ? new Response('{}', { status: 403 }) : new Response(null, { status: 204 });
    }
    if (url.endsWith('/trash')) return Response.json({});
    if (url.includes('messages?')) return Response.json({ messages: (options.matching ?? []).map(id => ({ id })) });
    return new Response('', { status: 404 });
  }));
  return calls;
}

describe('deleting email', () => {
  it('moves to Trash when Google has not given full Gmail access', async () => {
    await connect(MODIFY);
    const calls = fakeGmail();
    const result = await gmail.execute({ action: 'delete', messageId: 'm1' }, ctx);
    expect(result).toMatchObject({ success: true, action: 'trashed', count: 1 });
    expect(result.note).toContain('Allow in Google');
    expect(calls).toEqual(['POST messages/m1/trash']);
  });

  it('deletes permanently with full Gmail access', async () => {
    await connect(`${MODIFY} ${FULL}`);
    const calls = fakeGmail();
    const result = await gmail.execute({ action: 'batchDelete', messageIds: 'a, b' }, ctx);
    expect(result).toMatchObject({ success: true, action: 'deleted_permanently', count: 2 });
    expect(calls).toEqual(['POST messages/batchDelete']);
  });

  it('falls back to Trash if Google refuses a permanent delete', async () => {
    await connect(`${MODIFY} ${FULL}`);
    fakeGmail({ refuse: true });
    const result = await gmail.execute({ action: 'delete', messageId: 'm1' }, ctx);
    expect(result).toMatchObject({ success: true, action: 'trashed' });
  });

  it('clears everything matching a search in one step, sparing starred and important mail', async () => {
    await connect(MODIFY);
    const calls = fakeGmail({ matching: ['x1', 'x2', 'x3'] });
    const result = await gmail.execute({ action: 'trashMatching', query: 'category:promotions' }, ctx);
    expect(result).toMatchObject({ success: true, count: 3, action: 'trashed' });
    expect(result.query).toBe('category:promotions -is:starred -is:important');
    expect(calls.filter(c => c.endsWith('/trash'))).toHaveLength(3);
  });

  it('still needs the Delete emails switch', async () => {
    await settings.updateSettings({ google_deleteEmail: false });
    const result = await gmail.execute({ action: 'deleteMatching', query: 'from:x' }, ctx);
    expect(result).toMatchObject({ allowed: false, setting: 'google_deleteEmail' });
    await settings.updateSettings({ google_deleteEmail: true });
  });
});
