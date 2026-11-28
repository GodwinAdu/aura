/**
 * Trigger gates: daily runs at the user's local time, and email/calendar triggers that only
 * wake up for something new. Storage is local files in a temporary folder; Google is faked.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let dir: string;
let cwd: string;
let gates: typeof import('../lib/trigger-gates');
let storage: typeof import('../lib/storage');

const writeJson = (key: string, value: unknown) => writeFileSync(join(dir, 'kernova-data', `${key}.json`), JSON.stringify(value));
const originalFetch = globalThis.fetch;

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  cwd = process.cwd();
  dir = mkdtempSync(join(tmpdir(), 'aura-gates-'));
  mkdirSync(join(dir, 'kernova-data'));
  process.chdir(dir);
  gates = await import('../lib/trigger-gates');
  storage = await import('../lib/storage');
});

afterAll(() => {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  rmSync(join(dir, 'kernova-data'), { recursive: true, force: true });
  mkdirSync(join(dir, 'kernova-data'));
  gates.clearGateCache();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.useRealTimers();
});

describe('dueDaily', () => {
  const local = (time: string, date = '2026-11-04', weekday = 3) => ({ date, time, weekday });

  it('is due from the target time until the window ends, once a day', () => {
    expect(gates.dueDaily(local('06:59'), '07:00', undefined)).toBe(false);
    expect(gates.dueDaily(local('07:00'), '07:00', undefined)).toBe(true);
    expect(gates.dueDaily(local('07:59'), '07:00', undefined)).toBe(true);
    expect(gates.dueDaily(local('08:00'), '07:00', undefined)).toBe(false);
    expect(gates.dueDaily(local('07:10'), '07:00', '2026-11-04')).toBe(false); // already ran today
    expect(gates.dueDaily(local('07:10'), '07:00', '2026-11-03')).toBe(true);
  });

  it('can be limited to a weekday, and ignores invalid times', () => {
    expect(gates.dueDaily(local('18:05', '2026-11-08', 0), '18:00', undefined, { weekday: 0 })).toBe(true);
    expect(gates.dueDaily(local('18:05', '2026-11-04', 3), '18:00', undefined, { weekday: 0 })).toBe(false);
    expect(gates.dueDaily(local('07:00'), 'seven', undefined)).toBe(false);
  });
});

describe('gate', () => {
  it('runs a daily trigger once at the local time from Settings', async () => {
    vi.useFakeTimers({ now: new Date('2026-11-04T07:00:30Z'), toFake: ['Date'] });
    writeJson('settings', { morningBriefing: '07:00', timezone: 'Africa/Accra' });
    const when = gates.gate({ trigger: 'morning-briefing', dailyAt: 'morningBriefing' });

    expect(await when()).toBe(true);
    expect(await when()).toBe(false); // not twice the same day

    vi.setSystemTime(new Date('2026-11-05T06:30:00Z'));
    expect(await when()).toBe(false); // too early tomorrow
    vi.setSystemTime(new Date('2026-11-05T07:01:00Z'));
    expect(await when()).toBe(true);
  });

  it("uses the user's time zone", async () => {
    vi.useFakeTimers({ now: new Date('2026-11-04T12:00:00Z'), toFake: ['Date'] }); // 07:00 in New York
    writeJson('settings', { morningBriefing: '07:00', timezone: 'America/New_York' });
    expect(await gates.gate({ trigger: 'morning-briefing', dailyAt: 'morningBriefing' })()).toBe(true);
  });

  it('respects the on/off switch, quiet hours, and Autonomous mode', async () => {
    vi.useFakeTimers({ now: new Date('2026-11-04T23:30:00Z'), toFake: ['Date'] });
    writeJson('settings', { proactiveSuggestions: false });
    expect(await gates.gate({ trigger: 'proactive-check' })()).toBe(false);

    writeJson('settings', { quietModeEnabled: true, quietModeStart: '23:00', quietModeEnd: '07:00', timezone: 'UTC' });
    gates.clearGateCache();
    expect(await gates.gate({ trigger: 'proactive-check', quiet: true })()).toBe(false);
    expect(await gates.gate({ trigger: 'proactive-check' })()).toBe(true);

    writeJson('settings', { autonomousMode: false });
    gates.clearGateCache();
    expect(await gates.gate({ trigger: 'email-monitor', autonomy: true })()).toBe(false);
  });

  it('wakes email triggers only for unread email they have not seen, without the model', async () => {
    writeJson('settings', { autonomousMode: true });
    writeJson('google-tokens', { access_token: 'tok', expiry_date: Date.now() + 3_600_000 });
    let inbox = ['m1', 'm2'];
    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
      calls.push(String(url));
      return Response.json({ messages: inbox.map(id => ({ id })) });
    }) as typeof fetch;

    const monitor = gates.gate({ trigger: 'email-monitor', autonomy: true, newMail: true });
    const digest = gates.gate({ trigger: 'email-digest', autonomy: true, newMail: true });

    expect(await monitor()).toBe(true);
    expect(await monitor()).toBe(false); // same email: nothing new
    expect(await digest()).toBe(true); // each trigger keeps its own record

    inbox = ['m3', 'm1', 'm2'];
    expect(await monitor()).toBe(true);
    expect(calls[0]).toContain('gmail.googleapis.com');
    expect(decodeURIComponent(calls[0])).toContain('is:unread');
  });

  it("doesn't run when Google isn't connected or can't be reached", async () => {
    writeJson('settings', { autonomousMode: true });
    expect(await gates.gate({ trigger: 'email-monitor', newMail: true })()).toBe(false);

    writeJson('google-tokens', { access_token: 'tok', expiry_date: Date.now() + 3_600_000 });
    globalThis.fetch = vi.fn(async () => new Response('nope', { status: 500 })) as typeof fetch;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await gates.gate({ trigger: 'email-monitor', newMail: true })()).toBe(false);
  });

  it('wakes the calendar trigger for each upcoming timed event once (and again if it moves)', async () => {
    writeJson('settings', { autonomousMode: true });
    writeJson('google-tokens', { access_token: 'tok', expiry_date: Date.now() + 3_600_000 });
    let start = '2026-11-04T15:00:00Z';
    globalThis.fetch = vi.fn(async () => Response.json({
      items: [
        { id: 'e1', status: 'confirmed', start: { dateTime: start } },
        { id: 'allday', status: 'confirmed', start: { date: '2026-11-04' } },
      ],
    })) as typeof fetch;

    const prep = gates.gate({ trigger: 'calendar-prep', autonomy: true, upcomingWithinMinutes: 90 });
    expect(await prep()).toBe(true);
    expect(await prep()).toBe(false);
    start = '2026-11-04T16:00:00Z';
    expect(await prep()).toBe(true);
  });
});

describe('repeating and scheduled triggers', () => {
  const at = (iso: string) => vi.setSystemTime(new Date(iso));
  const state = async (trigger: string) => storage.storageGet<Record<string, any>>(`trigger_state:${trigger}`);

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-11-05T07:00:00Z'), toFake: ['Date'] });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    writeJson('settings', { autonomousMode: true, timezone: 'UTC' });
  });

  it('counts the interval across restarts, starting the clock on the first check', async () => {
    let when = gates.gate({ trigger: 'proactive-check', everyMinutes: 720 });
    expect(await when()).toBe(false); // first check only starts the clock

    at('2026-11-05T12:00:00Z');
    when = gates.gate({ trigger: 'proactive-check', everyMinutes: 720 }); // Aura restarted
    expect(await when()).toBe(false);

    at('2026-11-05T19:00:00Z');
    expect(await when()).toBe(true); // 12 hours after the first check, despite the restart
    expect(await when()).toBe(false);
    expect((await state('proactive-check'))?.lastRunAt).toBe('2026-11-05T19:00:00.000Z');
  });

  it('checks Gmail at most every N minutes, and a check that finds nothing still counts', async () => {
    writeJson('google-tokens', { access_token: 'tok', expiry_date: Date.parse('2026-11-06T00:00:00Z') });
    let inbox: string[] = [];
    let calls = 0;
    globalThis.fetch = vi.fn(async () => {
      calls++;
      return Response.json({ messages: inbox.map(id => ({ id })) });
    }) as typeof fetch;
    const monitor = gates.gate({ trigger: 'email-monitor', everyMinutes: 5, autonomy: true, newMail: true });

    expect(await monitor()).toBe(false); // starts the clock
    at('2026-11-05T07:02:00Z');
    expect(await monitor()).toBe(false);
    expect(calls).toBe(0);

    at('2026-11-05T07:05:00Z');
    expect(await monitor()).toBe(false); // checked: nothing new
    at('2026-11-05T07:08:00Z');
    expect(await monitor()).toBe(false); // not due again yet
    expect(calls).toBe(1);

    inbox = ['m1'];
    at('2026-11-05T07:10:00Z');
    expect(await monitor()).toBe(true);
    expect(calls).toBe(2);
  });

  it('wakes the scheduled sender once per due message, without the model', async () => {
    writeJson('scheduled_messages', [
      { id: 's1', status: 'pending', scheduledFor: '2026-11-05T08:00:00Z' },
      { id: 's0', status: 'sent', scheduledFor: '2026-11-05T06:00:00Z' },
    ]);
    const sender = gates.gate({ trigger: 'scheduled-sender', dueScheduledMessages: true });

    at('2026-11-05T07:59:00Z');
    expect(await sender()).toBe(false);
    at('2026-11-05T08:00:00Z');
    expect(await sender()).toBe(true);
    at('2026-11-05T08:01:00Z');
    expect(await sender()).toBe(false); // already woke for s1, even if it wasn't marked sent
  });

  it('saves the list of gated triggers for the Activity page', async () => {
    gates.clearGateCache();
    await gates.gate({ trigger: 'life-patterns', everyMinutes: 240, quiet: true })();
    const saved = await storage.storageGet<{ triggers: Array<Record<string, unknown>> }>(gates.AUTOMATIONS_KEY);
    expect(saved?.triggers).toContainEqual({ trigger: 'life-patterns', everyMinutes: 240, quiet: true });
  });
});
