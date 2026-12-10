/**
 * The user's day, as they tell it: what they did, ate, felt, who they saw, wins and worries.
 *
 * Aura asks about the day at a few gentle check-ins (agents/triggers/day-check-in.ts) and whenever
 * the user mentions something in chat; each thing they share becomes an entry here. It's not long-term
 * memory (that's for lasting facts): it's today's story, so Aura can follow up ("how did the
 * interview go?"), reflect in the evening, and notice patterns over weeks.
 */

import { collection } from './collections';
import { getSettings, localParts } from './settings';
import { localDate } from './time';

export const DAY_LOG_KINDS = ['activity', 'work', 'food', 'mood', 'health', 'people', 'win', 'worry', 'plan', 'gratitude', 'other'] as const;
export type DayLogKind = (typeof DAY_LOG_KINDS)[number];

export interface DayLogEntry {
  id: string;
  /** Local date "YYYY-MM-DD" and time "HH:MM" in the user's time zone */
  date: string;
  time: string;
  kind: DayLogKind;
  text: string;
  /** For plans: whether Aura should ask how it went */
  followUp?: boolean;
  /** When Aura asked about it (so it only asks once) */
  followedUpAt?: string;
  at: string;
}

const log = collection<DayLogEntry>('day_log', 'day', 20_000);

export const KIND_EMOJI: Record<DayLogKind, string> = {
  activity: '📍', work: '💼', food: '🍽️', mood: '💭', health: '💪', people: '👥', win: '🏆',
  worry: '🌧️', plan: '🗓️', gratitude: '🙏', other: '📝',
};

async function zone(): Promise<string> {
  return String((await getSettings()).timezone || 'UTC');
}

function kindOf(value: unknown): DayLogKind {
  const v = String(value ?? '').toLowerCase();
  return (DAY_LOG_KINDS as readonly string[]).includes(v) ? v as DayLogKind : 'other';
}

/** Adds what the user shared about their day */
export async function addDayEntry(input: { text: string; kind?: string; followUp?: boolean; now?: Date }): Promise<DayLogEntry> {
  const now = input.now ?? new Date();
  const local = localParts(await zone(), now);
  const entry = await log.add({
    date: local.date,
    time: local.time,
    kind: kindOf(input.kind),
    text: input.text.trim().slice(0, 1000),
    ...(input.followUp && { followUp: true }),
    at: now.toISOString(),
  });
  // Time with someone the user cares about: note when they last caught up
  const { noteTimeTogether } = await import('./people');
  await noteTimeTogether(entry).catch(() => []);
  return entry;
}

/** Entries for a local date (default today), oldest first */
export async function dayEntries(date?: string, now = new Date()): Promise<DayLogEntry[]> {
  const day = date ?? localDate(await zone(), now);
  return (await log.all()).filter(e => e.date === day).sort((a, b) => a.time.localeCompare(b.time));
}

/** Entries from the last `days` days (today included), oldest first */
export async function recentEntries(days: number, now = new Date()): Promise<DayLogEntry[]> {
  const since = localDate(await zone(), now, -(Math.max(1, days) - 1));
  return (await log.all()).filter(e => e.date >= since);
}

/** Plans from today and yesterday Aura hasn't asked about yet */
export async function pendingFollowUps(now = new Date()): Promise<DayLogEntry[]> {
  return (await recentEntries(2, now)).filter(e => e.followUp && !e.followedUpAt);
}

export async function markFollowedUp(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const at = new Date().toISOString();
  const wanted = new Set(ids);
  await log.save((await log.all()).map(e => (wanted.has(e.id) ? { ...e, followedUpAt: at } : e)));
}

export async function removeDayEntry(id: string): Promise<boolean> {
  return log.remove(id);
}

/** Parts of a day, by local time, for noticing what the user hasn't talked about yet */
export const DAY_PARTS = [
  { name: 'morning', from: '05:00', to: '12:00', words: /\b(morning|breakfast)\b/i },
  { name: 'midday', from: '12:00', to: '15:00', words: /\b(midday|noon|lunch)\b/i },
  { name: 'afternoon', from: '15:00', to: '18:00', words: /\bafternoon\b/i },
  { name: 'evening', from: '18:00', to: '23:59', words: /\b(evening|tonight|dinner|supper)\b/i },
] as const;

/**
 * Parts of today (up to `now`, "HH:MM") with nothing in the journal. A part counts as covered when
 * an entry was written during it, or an entry mentions it ("this morning I…").
 */
export function uncoveredParts(entries: DayLogEntry[], now: string): string[] {
  return DAY_PARTS
    .filter(part => part.from <= now)
    .filter(part => !entries.some(e =>
      (e.time >= part.from && e.time < part.to) || part.words.test(e.text)))
    .map(part => part.name);
}

/** Today's entries as short lines for a prompt ("09:40 🍽️ waakye with Ama") */
export function formatEntries(entries: DayLogEntry[]): string {
  return entries.map(e => `${e.time} ${KIND_EMOJI[e.kind]} ${e.text}`).join('\n');
}
