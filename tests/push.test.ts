/**
 * Web Push: keys, subscriptions, and cleaning up subscriptions browsers revoked.
 * The push service is faked; storage is local files in a temporary folder.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sent: Array<{ endpoint: string; payload: string }> = [];
const revoked = new Set<string>();

vi.mock('web-push', async (importOriginal) => {
  const real = (await importOriginal<any>()).default;
  return {
    default: {
      generateVAPIDKeys: real.generateVAPIDKeys,
      sendNotification: vi.fn(async (subscription: { endpoint: string }, payload: string) => {
        if (revoked.has(subscription.endpoint)) throw Object.assign(new Error('Gone'), { statusCode: 410 });
        sent.push({ endpoint: subscription.endpoint, payload });
        return { statusCode: 201 };
      }),
    },
  };
});

let dir: string;
let cwd: string;
let push: typeof import('../lib/push');

const subscription = (n: number) => ({
  endpoint: `https://push.example.com/send/${n}`,
  keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' },
});

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  delete process.env.AURA_VAPID_PUBLIC_KEY;
  delete process.env.AURA_VAPID_PRIVATE_KEY;
  cwd = process.cwd();
  dir = mkdtempSync(join(tmpdir(), 'aura-push-'));
  mkdirSync(join(dir, 'kernova-data'));
  process.chdir(dir);
  push = await import('../lib/push');
});

afterAll(() => {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  sent.length = 0;
  revoked.clear();
});

describe('web push', () => {
  it('creates keys once and keeps them', async () => {
    const first = await push.getVapidKeys();
    expect(first.publicKey).toMatch(/^[A-Za-z0-9_-]{80,}$/);
    expect(await push.getVapidKeys()).toEqual(first);
  });

  it('saves real subscriptions only, one per browser', async () => {
    expect(await push.saveSubscription({ granted: true, userAgent: 'old placeholder' })).toBe(false);
    expect(await push.saveSubscription({ endpoint: 'http://insecure.example', keys: { p256dh: 'x', auth: 'y' } })).toBe(false);
    expect(await push.saveSubscription(subscription(1))).toBe(true);
    expect(await push.saveSubscription(subscription(1))).toBe(true);
    expect(await push.saveSubscription(subscription(2))).toBe(true);
    expect((await push.listSubscriptions()).map(s => s.endpoint)).toEqual([subscription(1).endpoint, subscription(2).endpoint]);
  });

  it('sends to every device and forgets the ones the browser revoked', async () => {
    revoked.add(subscription(1).endpoint);
    const delivered = await push.sendPush({ title: 'Aura', body: 'Your 3pm moved to 4pm', tag: 'calendar-prep' });
    expect(delivered).toBe(1);
    expect(JSON.parse(sent[0].payload)).toEqual({ title: 'Aura', body: 'Your 3pm moved to 4pm', url: '/chat', tag: 'calendar-prep' });
    expect((await push.listSubscriptions()).map(s => s.endpoint)).toEqual([subscription(2).endpoint]);
  });
});
