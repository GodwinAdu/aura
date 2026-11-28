/**
 * Quiet hours, trigger switches, and the WhatsApp webhook's checks.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_SETTINGS, inQuietHours, timeOfDay, type Settings } from '../lib/settings';
import { triggerSettingOff } from '../lib/trigger-gates';

const settings = (changes: Record<string, unknown> = {}): Settings => ({ ...DEFAULT_SETTINGS, ...changes });
const at = (iso: string) => new Date(iso);

describe('quiet hours', () => {
  it('uses the user\'s time zone', () => {
    expect(timeOfDay('Africa/Accra', at('2026-11-04T23:30:00Z'))).toBe('23:30');
    expect(timeOfDay('America/New_York', at('2026-11-04T23:30:00Z'))).toBe('18:30');
  });

  it('handles windows that cross midnight', () => {
    const s = settings({ quietModeEnabled: true, quietModeStart: '23:00', quietModeEnd: '07:00', timezone: 'Africa/Accra' });
    expect(inQuietHours(s, at('2026-11-04T23:30:00Z'))).toBe(true);
    expect(inQuietHours(s, at('2026-11-05T06:59:00Z'))).toBe(true);
    expect(inQuietHours(s, at('2026-11-05T07:00:00Z'))).toBe(false);
    expect(inQuietHours(s, at('2026-11-04T12:00:00Z'))).toBe(false);
  });

  it('handles daytime windows, and does nothing when off', () => {
    const s = settings({ quietModeEnabled: true, quietModeStart: '13:00', quietModeEnd: '14:00', timezone: 'UTC' });
    expect(inQuietHours(s, at('2026-11-04T13:30:00Z'))).toBe(true);
    expect(inQuietHours(s, at('2026-11-04T14:30:00Z'))).toBe(false);
    expect(inQuietHours({ ...s, quietModeEnabled: false }, at('2026-11-04T13:30:00Z'))).toBe(false);
  });
});

describe('trigger switches', () => {
  it('names the feature when its switch is off', () => {
    expect(triggerSettingOff('morning-briefing', settings({ dailyBriefingEnabled: false }))).toBe('The morning briefing');
    expect(triggerSettingOff('weekly-summary', settings({ weeklyReviewEnabled: false }))).toBe('The weekly summary');
    expect(triggerSettingOff('morning-briefing', settings())).toBeNull();
    expect(triggerSettingOff(undefined, settings({ dailyBriefingEnabled: false }))).toBeNull();
  });
});

describe('WhatsApp webhook', () => {
  const saved = { ...process.env };
  let dir: string;
  let cwd: string;
  let route: typeof import('../app/api/webhooks/whatsapp/route');

  beforeAll(async () => {
    // Messages are stored in local files here, not the real database
    delete process.env.DATABASE_URL;
    cwd = process.cwd();
    dir = mkdtempSync(join(tmpdir(), 'aura-test-'));
    process.chdir(dir);
    route = await import('../app/api/webhooks/whatsapp/route');
  });
  afterAll(() => {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });
  afterEach(() => {
    process.env = { ...saved };
    delete process.env.DATABASE_URL;
  });

  const payload = JSON.stringify({
    entry: [{ changes: [{ field: 'messages', value: { messages: [{ id: 'wamid.1', from: '233200000000', type: 'text', text: { body: 'Hi Aura' }, timestamp: '1' }], contacts: [] } }] }],
  });
  const post = (signature?: string) => route.POST(new Request('http://localhost/api/webhooks/whatsapp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(signature && { 'x-hub-signature-256': signature }) },
    body: payload,
  }) as any);

  it('refuses messages until an app secret is set', async () => {
    delete process.env.WHATSAPP_APP_SECRET;
    expect((await post('sha256=whatever')).status).toBe(503);
  });

  it("only accepts messages signed with Meta's app secret", async () => {
    process.env.WHATSAPP_APP_SECRET = 'meta-secret';
    expect((await post()).status).toBe(401);
    expect((await post('sha256=0000')).status).toBe(401);
    const good = `sha256=${createHmac('sha256', 'meta-secret').update(payload).digest('hex')}`;
    const res = await post(good);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
  });

  it('needs the configured verify token to subscribe (no default)', async () => {
    const verify = (token: string) => route.GET(new Request(`http://localhost/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=42`) as any);
    delete process.env.WHATSAPP_VERIFY_TOKEN;
    expect((await verify('kernova-verify-token')).status).toBe(403);
    process.env.WHATSAPP_VERIFY_TOKEN = 'my-token';
    expect((await verify('wrong')).status).toBe(403);
    const ok = await verify('my-token');
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe('42');
  });
});
