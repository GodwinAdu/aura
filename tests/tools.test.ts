/**
 * Aura's tools enforce settings and permissions themselves, whatever the model asks for.
 * Storage is local files in a temporary folder here, never the real database.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let dir: string;
let cwd: string;
let tools: {
  manageSettings: any;
  sendEmail: any;
  gmail: any;
  notifyUser: any;
};
let getSettings: typeof import('../lib/settings').getSettings;

const run = (tool: any, params: Record<string, unknown>, ctx: Record<string, unknown> = { autonomous: false }) =>
  tool.execute(params, { env: { ...process.env }, log: () => {}, ...ctx });

const setSettings = (settings: Record<string, unknown>) =>
  writeFileSync(join(dir, 'kernova-data', 'settings.json'), JSON.stringify(settings));

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  cwd = process.cwd();
  dir = mkdtempSync(join(tmpdir(), 'aura-tools-'));
  mkdirSync(join(dir, 'kernova-data'));
  process.chdir(dir);
  tools = {
    manageSettings: (await import('../agents/tools/manage-settings')).default,
    sendEmail: (await import('../agents/tools/send-email')).default,
    gmail: (await import('../agents/tools/gmail')).default,
    notifyUser: (await import('../agents/tools/notify-user')).default,
  };
  ({ getSettings } = await import('../lib/settings'));
});

afterAll(() => {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => setSettings({}));

describe('manage-settings', () => {
  it('turns everyday settings on and off', async () => {
    expect(await run(tools.manageSettings, { action: 'set', key: 'quietModeEnabled', value: 'true' })).toMatchObject({ updated: true, value: true });
    expect((await getSettings()).quietModeEnabled).toBe(true);
  });

  it('refuses to give itself more power, but can always take it away', async () => {
    const enable = await run(tools.manageSettings, { action: 'set', key: 'google_autoSendEmail', value: 'true' });
    expect(enable).toMatchObject({ cannotChange: true });
    expect((await getSettings()).google_autoSendEmail).toBe(false);

    expect(await run(tools.manageSettings, { action: 'set', key: 'autonomousMode', value: 'true' })).toMatchObject({ cannotChange: true });
    expect(await run(tools.manageSettings, { action: 'set', key: 'dailyActionLimit', value: '5000' })).toMatchObject({ cannotChange: true });

    expect(await run(tools.manageSettings, { action: 'set', key: 'google_sendEmail', value: 'false' })).toMatchObject({ updated: true });
    expect((await getSettings()).google_sendEmail).toBe(false);
  });

  it("can't change anything during an automatic run", async () => {
    const res = await run(tools.manageSettings, { action: 'set', key: 'timezone', value: 'UTC' }, { autonomous: true, trigger: 'email-monitor' });
    expect(res).toMatchObject({ blocked: true });
    expect((await getSettings()).timezone).toBe('Africa/Accra');
  });

  it('checks value types', async () => {
    expect(await run(tools.manageSettings, { action: 'set', key: 'quietModeEnabled', value: 'maybe' })).toMatchObject({ error: expect.stringContaining('true or false') });
    expect(await run(tools.manageSettings, { action: 'set', key: 'nonsense', value: '1' })).toMatchObject({ error: expect.stringContaining('not a recognized setting') });
  });
});

describe('send-email', () => {
  const email = (to: string, ctx?: Record<string, unknown>) =>
    run(tools.sendEmail, { to, subject: 'Hi', body: 'Hello' }, { env: { SMTP_USER: 'aura@example.com', SMTP_PASS: 'x', SMTP_HOST: '127.0.0.1', SMTP_PORT: '9' }, ...ctx });

  it('only emails the user during automatic runs', async () => {
    setSettings({ userEmail: 'me@example.com' });
    expect(await email('stranger@evil.example', { autonomous: true, trigger: 'email-monitor' })).toMatchObject({ sent: false, blocked: true });
  });

  it('needs "Send email" to email other people when asked', async () => {
    setSettings({ google_sendEmail: false });
    expect(await email('friend@example.com', { autonomous: false })).toMatchObject({ sent: false, blocked: true, error: expect.stringContaining('Send email') });
  });

  it('resolves "user" to the saved address, and asks for one when there is none', async () => {
    expect(await email('user')).toMatchObject({ sent: false, action_needed: expect.any(String) });
    expect(await email('not-an-address')).toMatchObject({ sent: false, error: expect.stringContaining('valid email') });
  });

  it("doesn't send for a trigger that's turned off", async () => {
    setSettings({ dailyBriefingEnabled: false, userEmail: 'me@example.com' });
    expect(await email('user', { autonomous: true, trigger: 'morning-briefing' })).toMatchObject({ sent: false, skipped: true });
  });

  describe('without SMTP (placeholder values from .env.example)', () => {
    const placeholderSmtp = { SMTP_USER: 'your-email@gmail.com', SMTP_PASS: 'your-app-password' };
    const tokensFile = () => join(dir, 'kernova-data', 'google-tokens.json');
    const originalFetch = globalThis.fetch;
    afterEach(() => {
      globalThis.fetch = originalFetch;
      rmSync(tokensFile(), { force: true });
    });

    it('sends through the connected Google account, to the account itself for "user"', async () => {
      writeFileSync(tokensFile(), JSON.stringify({ access_token: 'tok', email: 'godwin@gmail.com', expiry_date: Date.now() + 3_600_000 }));
      const sent: Array<{ url: string; raw: string }> = [];
      globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        const { raw } = JSON.parse(String(init?.body));
        sent.push({ url: String(url), raw: Buffer.from(raw, 'base64url').toString('utf8') });
        return Response.json({ id: 'm1', threadId: 't1' });
      }) as typeof fetch;

      const result = await run(tools.sendEmail, { to: 'user', subject: 'Your day', body: 'Three things today.' }, { env: placeholderSmtp, autonomous: true, trigger: 'morning-briefing' });
      expect(result).toMatchObject({ sent: true, via: 'gmail', to: 'godwin@gmail.com' });
      expect(sent).toHaveLength(1);
      expect(sent[0].url).toContain('gmail.googleapis.com');
      expect(sent[0].raw).toContain('To: godwin@gmail.com');
      expect(sent[0].raw).toContain('Three things today.');
    });

    it("says how to set email up when there's no SMTP and no Google", async () => {
      expect(await run(tools.sendEmail, { to: 'user', subject: 'Hi', body: 'Hello' }, { env: placeholderSmtp }))
        .toMatchObject({ sent: false, error: expect.stringContaining('Connect Google') });
    });
  });
});

describe('gmail', () => {
  it('blocks actions whose permission is off before touching Google', async () => {
    expect(await run(tools.gmail, { action: 'trash', messageId: 'm1' })).toMatchObject({ blocked: true, setting: 'google_deleteEmail' });
  });

  it('needs Autonomous mode on its own, and the auto permission to send', async () => {
    expect(await run(tools.gmail, { action: 'newUnread' }, { autonomous: true, trigger: 'email-monitor' })).toMatchObject({ setting: 'autonomousMode' });
    setSettings({ autonomousMode: true });
    expect(await run(tools.gmail, { action: 'reply', messageId: 'm1', body: 'ok' }, { autonomous: true, trigger: 'email-monitor' }))
      .toMatchObject({ setting: 'google_autoSendEmail' });
  });

  it('gets past the permission check when allowed (then needs Google connected)', async () => {
    expect(await run(tools.gmail, { action: 'inbox' })).toMatchObject({ action_needed: 'connect_google' });
  });
});

describe('notify-user', () => {
  it("stays silent for a trigger that's turned off", async () => {
    setSettings({ dailyBriefingEnabled: false });
    expect(await run(tools.notifyUser, { message: 'Good morning!' }, { autonomous: true, trigger: 'morning-briefing' }))
      .toMatchObject({ notified: false, skipped: true });
  });
});
