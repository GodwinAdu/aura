/**
 * Reminders: understanding when ("tomorrow 9am") in the user's time zone, saving them, and delivering
 * them on time as a chat message, without a model run. Storage is local files in a temp folder.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// lib/storage picks its folder when first imported, so everything that uses it is imported after
// switching to a temporary folder (a static import would write into the project's kernova-data)
let dir: string;
let cwd: string;
let setReminder: any;
let gates: typeof import('../lib/trigger-gates');
let reminders: typeof import('../lib/reminders');

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  cwd = process.cwd();
  dir = mkdtempSync(join(tmpdir(), 'aura-reminders-'));
  mkdirSync(join(dir, 'kernova-data'));
  process.chdir(dir);
  reminders = await import('../lib/reminders');
  gates = await import('../lib/trigger-gates');
  setReminder = (await import('../agents/tools/set-reminder')).default;
});

afterAll(() => {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
});

type R = typeof import('../lib/reminders');
const parseWhen = (...args: Parameters<R['parseWhen']>) => reminders.parseWhen(...args);
const formatWhen = (...args: Parameters<R['formatWhen']>) => reminders.formatWhen(...args);
const zonedTime = (...args: Parameters<R['zonedTime']>) => reminders.zonedTime(...args);

// Thursday 5 Nov 2026, 07:30 in Accra (UTC+0); 02:30 in New York (UTC-5)
const now = new Date('2026-11-05T07:30:00Z');
const iso = (d: Date | null) => d?.toISOString() ?? null;

describe('parseWhen', () => {
  const accra = (text: string) => iso(parseWhen(text, 'Africa/Accra', now));

  it('understands everyday ways of saying when', () => {
    expect(accra('tomorrow 9am')).toBe('2026-11-06T09:00:00.000Z');
    expect(accra('tomorrow at 9:30 pm')).toBe('2026-11-06T21:30:00.000Z');
    expect(accra('9am tomorrow')).toBe('2026-11-06T09:00:00.000Z');
    expect(accra('noon tomorrow')).toBe('2026-11-06T12:00:00.000Z');
    expect(accra('tomorrow')).toBe('2026-11-06T09:00:00.000Z');
    expect(accra('tonight')).toBe('2026-11-05T20:00:00.000Z');
    expect(accra('tonight at 9')).toBe('2026-11-05T21:00:00.000Z');
    expect(accra('at 17:45')).toBe('2026-11-05T17:45:00.000Z');
    expect(accra('7am')).toBe('2026-11-06T07:00:00.000Z'); // already past today: tomorrow
    expect(accra('in 2 hours')).toBe('2026-11-05T09:30:00.000Z');
    expect(accra('in half an hour')).toBe('2026-11-05T08:00:00.000Z');
    expect(accra('in an hour')).toBe('2026-11-05T08:30:00.000Z');
    expect(accra('in 3 days')).toBe('2026-11-08T07:30:00.000Z');
  });

  it('understands days of the week', () => {
    expect(accra('friday 3pm')).toBe('2026-11-06T15:00:00.000Z');
    expect(accra('on monday at 10:00')).toBe('2026-11-09T10:00:00.000Z');
    expect(accra('thursday 6pm')).toBe('2026-11-05T18:00:00.000Z'); // later today
    expect(accra('thursday 6am')).toBe('2026-11-12T06:00:00.000Z'); // passed today: next week
    expect(accra('next thursday 6pm')).toBe('2026-11-12T18:00:00.000Z');
  });

  it("uses the user's time zone, and takes exact times", () => {
    expect(iso(parseWhen('tomorrow 9am', 'America/New_York', now))).toBe('2026-11-06T14:00:00.000Z');
    expect(iso(parseWhen('2026-11-06T09:00', 'America/New_York', now))).toBe('2026-11-06T14:00:00.000Z');
    expect(iso(parseWhen('2026-11-06T09:00Z', 'America/New_York', now))).toBe('2026-11-06T09:00:00.000Z');
    expect(iso(zonedTime('Europe/London', 2026, 7, 1, 9, 0))).toBe('2026-07-01T08:00:00.000Z'); // summer time
  });

  it("returns null when it can't tell", () => {
    for (const text of ['', 'soon', 'today', 'whenever', '25:00', '13pm', 'blursday 9am']) {
      expect(parseWhen(text, 'Africa/Accra', now)).toBeNull();
    }
  });
});

describe('formatWhen', () => {
  it('says when in words', () => {
    expect(formatWhen(new Date('2026-11-05T17:00:00Z'), 'Africa/Accra', now)).toBe('today at 17:00');
    expect(formatWhen(new Date('2026-11-06T09:00:00Z'), 'Africa/Accra', now)).toBe('tomorrow at 09:00');
    expect(formatWhen(new Date('2026-11-09T10:00:00Z'), 'Africa/Accra', now)).toBe('Monday at 10:00');
    expect(formatWhen(new Date('2026-11-20T10:00:00Z'), 'Africa/Accra', now)).toBe('Fri 20 Nov at 10:00');
  });
});

describe('setting and delivering reminders', () => {
  const originalFetch = globalThis.fetch;
  const run = (params: Record<string, unknown>) => setReminder.execute(params, { env: {}, log: () => {}, autonomous: false });
  const writeJson = (key: string, value: unknown) => writeFileSync(join(dir, 'kernova-data', `${key}.json`), JSON.stringify(value));

  beforeEach(() => {
    rmSync(join(dir, 'kernova-data'), { recursive: true, force: true });
    mkdirSync(join(dir, 'kernova-data'));
    writeJson('settings', { timezone: 'Africa/Accra' });
    gates.clearGateCache();
    vi.useFakeTimers({ now, toFake: ['Date'] });
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('saves a reminder with its exact time and confirms it in words', async () => {
    const result = await run({ message: 'Call mom', when: 'tomorrow 9am' });
    expect(result).toMatchObject({ set: true, when: 'tomorrow at 09:00', confirmation: "I'll remind you tomorrow at 09:00: Call mom" });
    expect(await reminders.pendingReminders()).toEqual([
      expect.objectContaining({ message: 'Call mom', dueAt: '2026-11-06T09:00:00.000Z', status: 'pending' }),
    ]);
  });

  it('asks instead of guessing, and refuses times that have passed', async () => {
    expect(await run({ when: 'tomorrow 9am' })).toMatchObject({ set: false, error: expect.stringContaining('What should I remind') });
    expect(await run({ message: 'Call mom' })).toMatchObject({ set: false, error: expect.stringContaining('When should I remind') });
    expect(await run({ message: 'Call mom', when: 'soon' })).toMatchObject({ set: false, error: expect.stringContaining("couldn't work out") });
    expect(await run({ message: 'Call mom', when: '2026-11-05T07:00' })).toMatchObject({ set: false, error: expect.stringContaining('already passed') });
    expect(await reminders.pendingReminders()).toHaveLength(0);
  });

  it('lists and cancels reminders', async () => {
    await run({ message: 'Dentist', when: 'friday 3pm' });
    const { id } = await run({ message: 'Call mom', when: 'tomorrow 9am' });
    const listed = await run({ action: 'list' });
    expect(listed.reminders.map((r: any) => `${r.message} ${r.when}`)).toEqual(['Call mom tomorrow at 09:00', 'Dentist tomorrow at 15:00']);
    expect(await run({ action: 'cancel', id })).toEqual({ cancelled: true, message: 'Call mom' });
    expect((await run({ action: 'list' })).count).toBe(1);
  });

  it('delivers a due reminder once, as a chat message, without starting the model', async () => {
    const posts: Array<{ url: string; body: any }> = [];
    globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      posts.push({ url: String(url), body: JSON.parse(String(init?.body ?? '{}')) });
      return Response.json({ ok: true });
    }) as typeof fetch;
    await run({ message: 'Call mom', when: 'in 10 minutes' });
    const deliver = gates.gate({ trigger: 'reminders', deliverReminders: true });

    expect(await deliver()).toBe(false);
    expect(posts).toHaveLength(0); // not due yet

    vi.setSystemTime(new Date('2026-11-05T07:40:00Z'));
    expect(await deliver()).toBe(false); // never starts an agent run
    expect(posts).toEqual([{ url: expect.stringContaining('/threads/main-chat/messages'), body: { role: 'assistant', content: '⏰ Reminder: Call mom' } }]);
    expect(await reminders.pendingReminders()).toHaveLength(0);

    vi.setSystemTime(new Date('2026-11-05T07:41:00Z'));
    await deliver();
    expect(posts).toHaveLength(1); // not twice
  });

  it('says when a late reminder was for (Aura was off)', async () => {
    const posts: string[] = [];
    globalThis.fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      posts.push(JSON.parse(String(init?.body)).content);
      return Response.json({ ok: true });
    }) as typeof fetch;
    await run({ message: 'Stand-up notes', when: '8am' });
    vi.setSystemTime(new Date('2026-11-05T12:00:00Z'));
    await gates.gate({ trigger: 'reminders', deliverReminders: true })();
    expect(posts).toEqual(['⏰ Reminder (for today at 08:00): Stand-up notes']);
  });
});
