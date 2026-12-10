/**
 * Patterns across a week (lib/insights.ts): per-day numbers, comparisons with the week before,
 * habit streaks, and observations that only say what the data shows. Storage is local files.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let dir: string;
let cwd: string;
let insights: typeof import('../lib/insights');
const savedDb = process.env.DATABASE_URL;

// Sunday 2026-12-06, noon in Accra (UTC)
const NOW = new Date('2026-12-06T12:00:00Z');

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  cwd = process.cwd();
  dir = mkdtempSync(join(tmpdir(), 'aura-insights-'));
  mkdirSync(join(dir, 'kernova-data'));
  process.chdir(dir);
  insights = await import('../lib/insights');
  const settings = await import('../lib/settings');
  const { storageSet } = await import('../lib/storage');
  await settings.updateSettings({ timezone: 'Africa/Accra', currency: 'GHS' });

  const day = (date: string, kind: string, text: string) => ({ id: `d-${date}-${text}`, date, time: '10:00', kind, text, at: `${date}T10:00:00Z` });
  await storageSet('day_log', [
    day('2026-11-27', 'activity', 'last week'),
    day('2026-11-30', 'work', 'standup'), day('2026-11-30', 'win', 'shipped the release'),
    day('2026-12-02', 'worry', 'rent is due'), day('2026-12-03', 'worry', 'mum unwell'),
    day('2026-12-05', 'gratitude', 'dinner with Ama'), day('2026-12-06', 'food', 'waakye'),
  ]);
  const mood = (date: string, mood: string, energy: number) => ({ id: `m-${date}`, date, time: '09:00', mood, energy, at: '' });
  await storageSet('mood_log', [
    mood('2026-11-28', 'tired', 3),
    mood('2026-11-30', 'happy', 8), mood('2026-12-01', 'happy', 7), mood('2026-12-03', 'stressed', 4), mood('2026-12-05', 'calm', 7),
  ]);
  const habit = (date: string) => ({ id: `h-${date}`, habit: 'run', label: 'Run', date, completed: true, loggedAt: '' });
  await storageSet('habit_log', ['2026-12-01', '2026-12-04', '2026-12-05', '2026-12-06'].map(habit));
  const spend = (date: string, amount: number, category: string) => ({ id: `e-${date}-${category}`, type: 'expense', amount, currency: 'GHS', category, description: '', recurring: false, date, loggedAt: '' });
  await storageSet('expenses', [spend('2026-11-26', 100, 'food'), spend('2026-12-01', 120, 'food'), spend('2026-12-04', 60, 'transport')]);
});

afterAll(() => {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
  if (savedDb === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = savedDb;
});

describe('weekInsights', () => {
  it('sums the last 7 local days and compares with the 7 before', async () => {
    const i = await insights.weekInsights({ now: NOW });
    expect(i.from).toBe('2026-11-30');
    expect(i.to).toBe('2026-12-06');
    expect(i.days.map(d => d.weekday)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(i.journal).toMatchObject({ entries: 6, daysShared: 5, previousEntries: 1, wins: ['shipped the release'], worries: ['rent is due', 'mum unwell'] });
    expect(i.mood).toMatchObject({ entries: 4, averageEnergy: 6.5, previousAverageEnergy: 3 });
    expect(i.mood.top[0]).toEqual({ mood: 'happy', count: 2 });
    expect(i.money).toMatchObject({ currency: 'GHS', spent: 180, previousSpent: 100 });
    expect(i.money.byCategory[0]).toEqual({ category: 'food', amount: 120 });
  });

  it('counts a day without mood entries as no data, not zero energy', async () => {
    const i = await insights.weekInsights({ now: NOW });
    expect(i.days.find(d => d.date === '2026-12-02')?.energy).toBeNull();
    expect(i.days.find(d => d.date === '2026-11-30')?.energy).toBe(8);
  });

  it('counts habit streaks up to today', async () => {
    const i = await insights.weekInsights({ now: NOW });
    expect(i.habits).toEqual([{ label: 'Run', done: 4, streak: 3 }]);
  });

  it('says what the data shows, in words', async () => {
    const { observations } = await insights.weekInsights({ now: NOW });
    expect(observations).toContain('You shared 6 moments on 5 of 7 days (1 the week before).');
    expect(observations).toContain('Your energy was highest on Mon (8/10) and lowest on Thu (4/10).');
    expect(observations).toContain('Energy averaged 6.5/10, up from 3 before.');
    expect(observations).toContain('Run: 4 of 7 days, a 3-day streak going.');
    expect(observations.some(o => o.startsWith('Spending was 80% higher'))).toBe(true);
    expect(observations.some(o => o.includes('worries came up'))).toBe(true);
  });

  it('says so plainly when nothing was shared', async () => {
    const { observations } = await insights.weekInsights({ now: new Date('2027-03-01T12:00:00Z') });
    expect(observations).toHaveLength(1);
    expect(observations[0]).toMatch(/^Nothing shared this week yet/);
  });
});
