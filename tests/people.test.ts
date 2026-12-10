/**
 * People the user cares about (lib/people.ts): reading "how often", spotting saved people in a
 * journal entry, "last talked" updating from the day journal, and who's overdue for a catch-up.
 * Storage is local files in a temp folder.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Contact } from '../lib/people';

let dir: string;
let cwd: string;
let people: typeof import('../lib/people');
let dayLog: typeof import('../lib/day-log');
let tools: typeof import('../lib/brain/tools');
const savedDb = process.env.DATABASE_URL;

const person = (name: string, extra: Partial<Contact> = {}): Contact =>
  ({ id: `p-${name}`, name, notes: [], createdAt: '', updatedAt: '', ...extra });

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  cwd = process.cwd();
  dir = mkdtempSync(join(tmpdir(), 'aura-people-'));
  mkdirSync(join(dir, 'kernova-data'));
  process.chdir(dir);
  people = await import('../lib/people');
  dayLog = await import('../lib/day-log');
  tools = await import('../lib/brain/tools');
  const settings = await import('../lib/settings');
  await settings.updateSettings({ timezone: 'Africa/Accra' });
});

afterAll(() => {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
  if (savedDb === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = savedDb;
});

describe('parseCadence', () => {
  it('reads common ways of saying how often', () => {
    expect(people.parseCadence('weekly')).toBe(7);
    expect(people.parseCadence('every 2 weeks')).toBe(14);
    expect(people.parseCadence('every two weeks')).toBe(14);
    expect(people.parseCadence('monthly')).toBe(30);
    expect(people.parseCadence('every 3 months')).toBe(90);
    expect(people.parseCadence('never')).toBe(0);
    expect(people.parseCadence('10')).toBe(10);
    expect(people.parseCadence('sometimes')).toBeNull();
  });
});

describe('mentionedIn', () => {
  const list = [person('Ama Mensah'), person('Ama Owusu'), person('Kofi Boateng'), person('Al')];

  it('finds full names, and first names only when they are unique', () => {
    expect(people.mentionedIn('Lunch with Kofi at Chez Clarisse', list).map(p => p.name)).toEqual(['Kofi Boateng']);
    expect(people.mentionedIn('Coffee with Ama', list)).toEqual([]);
    expect(people.mentionedIn('Coffee with Ama Owusu', list).map(p => p.name)).toEqual(['Ama Owusu']);
  });

  it('matches whole words only', () => {
    expect(people.mentionedIn('Called Kofiwaa about the trip', list)).toEqual([]);
    expect(people.mentionedIn('Went for a walk', list)).toEqual([]);
  });
});

describe('overdue', () => {
  it('lists people past their cadence, most overdue first, counting from the cadence date when needed', () => {
    const list = [
      person('Kofi', { cadenceDays: 7, lastTalkedAt: '2026-11-20' }),   // 16 days, 2.3x
      person('Mum', { cadenceDays: 7, lastTalkedAt: '2026-12-04' }),    // 2 days, fine
      person('Esi', { cadenceDays: 30, lastTalkedAt: '2026-09-01' }),   // 96 days, 3.2x
      person('Yaw', { cadenceDays: 14, cadenceSince: '2026-12-01' }),   // just set
      person('Abena', { cadenceDays: 7, cadenceSince: '2026-11-01' }),  // never noted, 35 days
      person('Kwame', { lastTalkedAt: '2025-01-01' }),                  // no cadence: never nudged
    ];
    const due = people.overdue(list, '2026-12-06');
    expect(due.map(o => o.name)).toEqual(['Abena', 'Esi', 'Kofi']);
    expect(due[0].daysSince).toBeNull();
    expect(due[2].daysSince).toBe(16);
  });
});

describe('from the day journal', () => {
  it('updates "last talked" when the user spends time with someone saved', async () => {
    const now = new Date().toISOString();
    const kofi = await people.contacts.add({ name: 'Kofi Boateng', notes: [], createdAt: now, updatedAt: now });
    await dayLog.addDayEntry({ text: 'Worried about Kofi, he sounded low', kind: 'worry' });
    expect((await people.contacts.all()).find(c => c.id === kofi.id)?.lastTalkedAt).toBeUndefined();

    const entry = await dayLog.addDayEntry({ text: 'Lunch with Kofi, waakye', kind: 'food' });
    expect((await people.contacts.all()).find(c => c.id === kofi.id)?.lastTalkedAt).toBe(entry.date);
  });

  it('lets Aura set a cadence and see who is overdue through the contacts tool', async () => {
    const saved = await tools.runTool('manage-contacts', { action: 'save', name: 'Esi', relationship: 'sister', cadence: 'every 2 weeks' }, { autonomous: false }) as any;
    expect(saved.contact.keepInTouch).toBe('Every 2 weeks');
    const talked = await tools.runTool('manage-contacts', { action: 'talked', name: 'Esi' }, { autonomous: false }) as any;
    expect(talked.contact.daysSince).toBe(0);
    const due = await tools.runTool('manage-contacts', { action: 'keep-in-touch' }, { autonomous: true }) as any;
    expect(due.message).toBe('Everyone is caught up with.');
  });
});
