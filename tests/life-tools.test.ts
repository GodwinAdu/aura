/**
 * The tools that keep the user's life data: habits, money, goals, mood, people, documents,
 * recurring automations, and the calendar. Each one must really save (they used to only say they
 * did). Storage is local files in a temporary folder; Google Calendar is faked.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let dir: string;
let cwd: string;
const tools: Record<string, any> = {};
let reminders: typeof import('../lib/reminders');

const run = (name: string, params: Record<string, unknown>) =>
  tools[name].execute(params, { env: {}, log: () => {}, autonomous: false });
const setSettings = (settings: Record<string, unknown>) =>
  writeFileSync(join(dir, 'kernova-data', 'settings.json'), JSON.stringify(settings));

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  cwd = process.cwd();
  dir = mkdtempSync(join(tmpdir(), 'aura-life-'));
  mkdirSync(join(dir, 'kernova-data'));
  process.chdir(dir);
  for (const name of ['track-habit', 'log-expense', 'manage-goals', 'mood-journal', 'manage-contacts', 'manage-documents', 'life-automation', 'manage-calendar', 'google-calendar', 'set-reminder']) {
    tools[name] = (await import(`../agents/tools/${name}.ts`)).default;
  }
  reminders = await import('../lib/reminders');
});

afterAll(() => {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  rmSync(join(dir, 'kernova-data'), { recursive: true, force: true });
  mkdirSync(join(dir, 'kernova-data'));
  setSettings({ timezone: 'Africa/Accra' });
  vi.useFakeTimers({ now: new Date('2026-11-05T10:00:00Z'), toFake: ['Date'] }); // Thursday
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const at = (iso: string) => vi.setSystemTime(new Date(iso));

describe('track-habit', () => {
  it('saves habits per day, counts streaks, and summarizes', async () => {
    at('2026-11-03T08:00:00Z');
    await run('track-habit', { habit: 'Exercise', details: '5 km run', value: 30 });
    at('2026-11-04T08:00:00Z');
    await run('track-habit', { habit: 'exercise', value: 20 });
    at('2026-11-05T08:00:00Z');
    const today = await run('track-habit', { habit: 'Exercise', value: 40 });
    expect(today).toMatchObject({ logged: true, date: '2026-11-05', streak: 3 });
    await run('track-habit', { habit: 'Reading', completed: false });
    await run('track-habit', { habit: 'Reading', date: 'yesterday' });

    const summary = await run('track-habit', { action: 'summary', days: 7 });
    expect(summary.habits).toEqual(expect.arrayContaining([
      expect.objectContaining({ habit: 'Exercise', doneDays: 3, streak: 3, averageValue: 30 }),
      expect.objectContaining({ habit: 'Reading', doneDays: 1, missedDays: 1, streak: 0 }),
    ]));

    // Logging again the same day replaces that day's entry
    await run('track-habit', { habit: 'reading' });
    expect((await run('track-habit', { action: 'summary', habit: 'reading' })).habits[0]).toMatchObject({ doneDays: 2, missedDays: 0, streak: 2 });
    expect(await run('track-habit', {})).toMatchObject({ logged: false });
  });
});

describe('log-expense', () => {
  it('logs spending and income, and totals by category without mixing currencies', async () => {
    setSettings({ timezone: 'Africa/Accra', currency: 'GHS' });
    await run('log-expense', { amount: 120, category: 'food', description: 'Groceries' });
    await run('log-expense', { amount: 45.5, category: 'transport', description: 'Uber' });
    await run('log-expense', { amount: 80, category: 'food', description: 'Dinner' });
    await run('log-expense', { amount: -3000, category: 'income', description: 'Salary' });
    const usd = await run('log-expense', { amount: 15, category: 'entertainment', description: 'Netflix', currency: 'usd', recurring: true });
    expect(usd).toMatchObject({ logged: true, amount: 'USD 15' });

    const summary = await run('log-expense', { action: 'summary' });
    const ghs = summary.totals.find((t: any) => t.currency === 'GHS');
    expect(ghs).toMatchObject({ spent: 'GHS 245.5', income: 'GHS 3,000', net: 'GHS 2,754.5' });
    expect(ghs.byCategory[0]).toEqual({ category: 'food', total: 'GHS 200' });
    expect(summary.totals.find((t: any) => t.currency === 'USD')).toMatchObject({ spent: 'USD 15' });

    const list = await run('log-expense', { action: 'list' });
    expect(list.entries).toHaveLength(5);
    expect(await run('log-expense', { action: 'delete', id: list.entries[0].id })).toEqual({ deleted: true });
    expect((await run('log-expense', { action: 'list' })).entries).toHaveLength(4);
  });

  it('asks which currency when none is set', async () => {
    expect(await run('log-expense', { amount: 10, category: 'food' })).toMatchObject({ logged: true, amount: '10', note: expect.stringContaining('currency') });
  });
});

describe('manage-goals', () => {
  it('creates, tracks progress, completes, and lists goals', async () => {
    expect(await run('manage-goals', { action: 'create', title: 'Run a half marathon', target: '21 km', deadline: 'February 2027', category: 'fitness' }))
      .toMatchObject({ created: true });
    expect(await run('manage-goals', { action: 'create', title: 'run a half marathon' })).toMatchObject({ created: false, exists: true });
    await run('manage-goals', { action: 'create', title: 'Save GHS 5,000' });
    expect(await run('manage-goals', { action: 'update', title: 'half marathon', progress: 'Ran 10 km in 58 minutes' }))
      .toMatchObject({ updated: true, goal: { updates: 1, latest: { note: 'Ran 10 km in 58 minutes' } } });

    const list = await run('manage-goals', { action: 'list' });
    expect(list.active.map((g: any) => g.title)).toEqual(['Run a half marathon', 'Save GHS 5,000']);

    await run('manage-goals', { action: 'complete', title: 'save' });
    const after = await run('manage-goals', { action: 'list' });
    expect(after.active.map((g: any) => g.title)).toEqual(['Run a half marathon']);
    expect(after.recentlyCompleted.map((g: any) => g.title)).toEqual(['Save GHS 5,000']);
    expect(await run('manage-goals', { action: 'update', title: 'learn piano', progress: 'x' })).toMatchObject({ updated: false });
  });
});

describe('mood-journal', () => {
  it('logs moods and shows trends', async () => {
    await run('mood-journal', { mood: 'Stressed', energy: 4, triggers: 'deadline, bad sleep' });
    at('2026-11-05T18:00:00Z');
    await run('mood-journal', { mood: 'happy', energy: 8, triggers: 'good meeting' });
    await run('mood-journal', { mood: 'stressed', energy: 3, triggers: 'Deadline' });
    const trends = await run('mood-journal', { action: 'trends' });
    expect(trends).toMatchObject({ entries: 3, averageEnergy: 5, moods: [{ mood: 'stressed', count: 2 }, { mood: 'happy', count: 1 }] });
    expect(trends.commonTriggers[0]).toEqual({ cause: 'deadline', count: 2 });
    expect(await run('mood-journal', {})).toMatchObject({ logged: false });
  });
});

describe('manage-contacts', () => {
  it('remembers people, their birthdays, and what the user told Aura about them', async () => {
    await run('manage-contacts', { action: 'save', name: 'Akosua', relationship: 'sister', birthday: 'November 12', info: 'Nurse at Komfo Anokye' });
    await run('manage-contacts', { action: 'save', name: 'akosua', info: 'Starting night shifts in December' });
    await run('manage-contacts', { action: 'save', name: 'Kofi', relationship: 'friend', birthday: '1990-01-20' });

    const akosua = await run('manage-contacts', { action: 'context', name: 'Akosua' });
    expect(akosua.contact).toMatchObject({ relationship: 'sister', birthday: '11-12', nextBirthday: { inDays: 7, date: '2026-11-12' } });
    expect(akosua.contact.notes).toHaveLength(2);
    expect((await run('manage-contacts', { action: 'list' })).count).toBe(2);
    expect((await run('manage-contacts', { action: 'search', query: 'night shifts' })).results.map((c: any) => c.name)).toEqual(['Akosua']);

    const soon = await run('manage-contacts', { action: 'birthdays', days: 90 });
    expect(soon.upcoming.map((b: any) => [b.name, b.inDays, b.turning])).toEqual([['Akosua', 7, undefined], ['Kofi', 76, 37]]);
    expect(await run('manage-contacts', { action: 'save', name: 'Ama', birthday: 'someday' })).toMatchObject({ saved: false });
  });
});

describe('manage-documents', () => {
  it('saves, finds, opens, and deletes documents', async () => {
    await run('manage-documents', { action: 'save', title: 'Laptop warranty', content: 'Dell XPS, serial 7XK2, warranty until March 2028', category: 'warranty' });
    await run('manage-documents', { action: 'save', title: 'Rent agreement', content: 'GHS 2,500 per month, due on the 1st', category: 'contract' });
    const found = await run('manage-documents', { action: 'search', query: 'serial warranty' });
    expect(found.results).toEqual([expect.objectContaining({ title: 'Laptop warranty', snippet: expect.stringContaining('serial 7XK2') })]);
    expect((await run('manage-documents', { action: 'get', title: 'rent' })).document.content).toContain('GHS 2,500');
    expect(await run('manage-documents', { action: 'delete', title: 'Rent agreement' })).toMatchObject({ deleted: true });
    expect((await run('manage-documents', { action: 'list' })).count).toBe(1);
  });
});

describe('repeating reminders and life-automation', () => {
  it('finds the next time for each kind of repeat, in local time', () => {
    const next = (from: string, repeat: any, after: string, zone = 'Africa/Accra') =>
      reminders.nextOccurrence(new Date(from), repeat, zone, new Date(after)).toISOString();
    expect(next('2026-11-05T09:00:00Z', 'daily', '2026-11-05T09:00:00Z')).toBe('2026-11-06T09:00:00.000Z');
    expect(next('2026-11-06T09:00:00Z', 'weekdays', '2026-11-06T09:00:00Z')).toBe('2026-11-09T09:00:00.000Z'); // Friday → Monday
    expect(next('2026-01-31T09:00:00Z', 'monthly', '2026-01-31T09:00:00Z')).toBe('2026-02-28T09:00:00.000Z');
    expect(next('2026-01-31T09:00:00Z', 'monthly', '2026-02-28T09:00:00Z')).toBe('2026-03-31T09:00:00.000Z'); // back to the 31st
    expect(next('2026-11-05T09:00:00Z', 'quarterly', '2026-11-05T09:00:00Z')).toBe('2027-02-05T09:00:00.000Z');
    // Keeps 09:00 local across New York's DST change (UTC-4 → UTC-5 on 1 Nov 2026)
    expect(next('2026-10-30T13:00:00Z', 'daily', '2026-11-01T12:00:00Z', 'America/New_York')).toBe('2026-11-01T14:00:00.000Z');
    expect(reminders.parseRepeat('every 3 months')).toBe('quarterly');
    expect(reminders.parseRepeat('Weekdays')).toBe('weekdays');
    expect(reminders.parseRepeat('sometimes')).toBeNull();
  });

  it('creates a recurring automation that is delivered and moves to its next time', async () => {
    const created = await run('life-automation', { action: 'create', name: 'Pay rent', schedule: 'monthly', when: 'tomorrow 9am', details: 'GHS 2,500 to Mr. Mensah' });
    expect(created).toMatchObject({ created: true, automation: { repeat: 'monthly', status: 'active', next: 'tomorrow at 09:00' } });

    const posts: string[] = [];
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      posts.push(JSON.parse(String(init?.body)).content);
      return Response.json({ ok: true });
    }));
    at('2026-11-06T09:00:30Z');
    expect(await reminders.deliverDueReminders()).toBe(1);
    expect(posts).toEqual(['⏰ Reminder: Pay rent: GHS 2,500 to Mr. Mensah']);
    const list = await run('life-automation', { action: 'list' });
    expect(list.automations[0]).toMatchObject({ name: 'Pay rent', status: 'active', lastSent: '2026-11-06' });
    expect((await reminders.pendingReminders())[0].dueAt).toBe('2026-12-06T09:00:00.000Z');
    vi.unstubAllGlobals();

    expect(await run('life-automation', { action: 'pause', name: 'rent' })).toMatchObject({ paused: true, automation: { status: 'paused' } });
    at('2026-12-06T09:01:00Z');
    expect(await reminders.deliverDueReminders()).toBe(0); // paused
    at('2027-01-10T10:00:00Z');
    expect(await run('life-automation', { action: 'resume', name: 'rent' })).toMatchObject({ resumed: true });
    expect((await reminders.pendingReminders())[0].dueAt).toBe('2027-02-06T09:00:00.000Z'); // skipped the missed ones
    expect(await run('life-automation', { action: 'delete', name: 'rent' })).toMatchObject({ deleted: true });
    expect((await run('life-automation', { action: 'list' })).count).toBe(0);
    expect(await run('life-automation', { action: 'create', name: 'Water plants', schedule: 'fortnightly' })).toMatchObject({ created: false });
  });

  it('set-reminder can repeat', async () => {
    expect(await run('set-reminder', { message: 'Timesheet', when: 'monday 9am', repeat: 'weekly' }))
      .toMatchObject({ set: true, when: 'Monday at 09:00, then weekly' });
  });
});

describe('calendar', () => {
  let calls: Array<{ url: string; method: string; body?: any }>;
  beforeEach(() => {
    calls = [];
    writeFileSync(join(dir, 'kernova-data', 'google-tokens.json'), JSON.stringify({ access_token: 'tok', expiry_date: Date.parse('2026-11-06T00:00:00Z') }));
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (init?.method === 'POST') return Response.json({ id: 'ev1', summary: 'Dentist', htmlLink: 'x', start: { dateTime: '2026-11-06T14:00:00Z' } });
      return Response.json({ items: [
        { id: 'a', summary: 'Standup', start: { dateTime: '2026-11-05T15:00:00Z' }, end: { dateTime: '2026-11-05T15:15:00Z' } },
        { id: 'b', summary: 'Gym', start: { dateTime: '2026-11-06T06:00:00Z' }, end: { dateTime: '2026-11-06T07:00:00Z' } },
      ] });
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('"today" is the user\'s whole local day', async () => {
    setSettings({ timezone: 'America/New_York' }); // 10:00 UTC is 05:00 in New York
    await run('google-calendar', { action: 'today' });
    const url = new URL(calls[0].url);
    expect(url.searchParams.get('timeMin')).toBe('2026-11-05T05:00:00.000Z');
    expect(url.searchParams.get('timeMax')).toBe('2026-11-06T05:00:00.000Z');
  });

  it('creates events at the user\'s local time, from words or local ISO times', async () => {
    setSettings({ timezone: 'America/New_York', google_createEvent: true });
    await run('google-calendar', { action: 'create', title: 'Dentist', startTime: '2026-11-06T09:00' });
    expect(calls[0].body.start).toEqual({ dateTime: '2026-11-06T14:00:00.000Z', timeZone: 'America/New_York' });
    expect(calls[0].body.end.dateTime).toBe('2026-11-06T15:00:00.000Z');

    await run('manage-calendar', { action: 'add', title: 'Call bank', date: 'tomorrow 2pm', duration: '30m' });
    expect(calls[1].body).toMatchObject({ summary: 'Call bank', start: { dateTime: '2026-11-06T19:00:00.000Z' }, end: { dateTime: '2026-11-06T19:30:00.000Z' } });
    expect(await run('manage-calendar', { action: 'add', title: 'x', date: 'whenever' })).toMatchObject({ error: expect.stringContaining("couldn't work out") });
  });

  it('manage-calendar shows only tomorrow\'s events for "tomorrow"', async () => {
    const result = await run('manage-calendar', { action: 'view', range: 'tomorrow' });
    expect(result.events.map((e: any) => e.title)).toEqual(['Gym']);
  });
});
