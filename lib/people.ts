/**
 * The people the user cares about (the "contacts" collection, also used by the manage-contacts
 * tool): who they are, birthdays, things to remember, when the user last spent time with them, and
 * how often they'd like to (so Aura can nudge gently when it's been a while).
 *
 * "Last talked" updates on its own when the user tells Aura about time with someone it knows
 * ("lunch with Ama" in the day journal), or when Aura is told directly.
 */

import { collection } from './collections';

export interface Contact {
  id: string;
  name: string;
  relationship?: string;
  /** "MM-DD", or "YYYY-MM-DD" when the year is known */
  birthday?: string;
  notes: Array<{ text: string; at: string }>;
  /** Local date the user last saw, called or messaged them */
  lastTalkedAt?: string;
  /** How often the user wants to be in touch, in days; unset = no nudges */
  cadenceDays?: number;
  /** Local date the cadence was set: counts as "last talked" until there's a real one */
  cadenceSince?: string;
  createdAt: string;
  updatedAt: string;
}

export const contacts = collection<Contact>('contacts', 'person', 5_000);

/** Kinds of journal entry that mean time spent with someone (a worry about them doesn't) */
const TOGETHER_KINDS = new Set(['people', 'activity', 'food', 'gratitude', 'win', 'other']);

/** "weekly", "every 2 weeks", "monthly", "14" → days; null when unreadable; 0 = no nudges */
export function parseCadence(value: unknown): number | null {
  if (typeof value === 'number') return value >= 0 && value <= 365 ? Math.round(value) : null;
  const v = String(value ?? '').trim().toLowerCase();
  if (!v) return null;
  if (/^(never|none|off|no)$/.test(v)) return 0;
  if (/^\d+$/.test(v)) return parseCadence(Number(v));
  if (/^(daily|every day)$/.test(v)) return 1;
  if (/^(weekly|every week)$/.test(v)) return 7;
  if (/^(fortnightly|biweekly)$/.test(v)) return 14;
  if (/^(monthly|every month)$/.test(v)) return 30;
  if (/^(quarterly)$/.test(v)) return 90;
  const m = /^(?:every )?(\d+|a|one|two|three|four|six) (day|week|month)s?$/.exec(v);
  if (!m) return null;
  const n = { a: 1, one: 1, two: 2, three: 3, four: 4, six: 6 }[m[1]] ?? Number(m[1]);
  return parseCadence(n * { day: 1, week: 7, month: 30 }[m[2] as 'day' | 'week' | 'month']);
}

export function cadenceLabel(days?: number): string {
  if (!days) return 'No reminders';
  if (days === 1) return 'Every day';
  if (days === 7) return 'Every week';
  if (days === 14) return 'Every 2 weeks';
  if (days === 30) return 'Every month';
  if (days === 90) return 'Every 3 months';
  return days % 7 === 0 ? `Every ${days / 7} weeks` : `Every ${days} days`;
}

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The saved people a text mentions, by full name or by first name when only one saved person has
 * it (so "Ama" doesn't match both Ama Mensah and Ama Owusu).
 */
export function mentionedIn(text: string, people: Contact[]): Contact[] {
  const firstNames = new Map<string, number>();
  for (const p of people) {
    const first = p.name.trim().split(/\s+/)[0].toLowerCase();
    firstNames.set(first, (firstNames.get(first) ?? 0) + 1);
  }
  const has = (name: string) => new RegExp(`(^|[^\\p{L}])${escape(name)}($|[^\\p{L}])`, 'iu').test(text);
  return people.filter(p => {
    const full = p.name.trim();
    if (full.length >= 2 && has(full)) return true;
    const first = full.split(/\s+/)[0];
    return first.length >= 2 && firstNames.get(first.toLowerCase()) === 1 && has(first);
  });
}

/** Sets how often the user wants to be in touch (0 = no nudges) */
export async function setCadence(id: string, days: number, today: string): Promise<Contact | null> {
  const person = (await contacts.all()).find(c => c.id === id);
  if (!person) return null;
  return contacts.update(id, {
    cadenceDays: days,
    ...(days > 0 && !person.cadenceSince && { cadenceSince: today }),
    updatedAt: new Date().toISOString(),
  });
}

/** Records time with someone on a local date (never moves "last talked" back in time) */
export async function markTalked(id: string, date: string): Promise<Contact | null> {
  const person = (await contacts.all()).find(c => c.id === id);
  if (!person) return null;
  if (person.lastTalkedAt && person.lastTalkedAt >= date) return person;
  return contacts.update(id, { lastTalkedAt: date, updatedAt: new Date().toISOString() });
}

/** After a journal entry: saved people it says the user spent time with. Returns their names */
export async function noteTimeTogether(entry: { text: string; kind: string; date: string }): Promise<string[]> {
  if (!TOGETHER_KINDS.has(entry.kind)) return [];
  const found = mentionedIn(entry.text, await contacts.all());
  for (const p of found) await markTalked(p.id, entry.date);
  return found.map(p => p.name);
}

export interface Overdue {
  id: string;
  name: string;
  relationship?: string;
  cadenceDays: number;
  /** null when the user hasn't told Aura about time with them yet */
  daysSince: number | null;
  lastTalkedAt?: string;
}

/** People the user wants to stay in touch with and hasn't for longer than they'd like; most overdue first */
export function overdue(people: Contact[], today: string): Overdue[] {
  return people
    .filter(p => p.cadenceDays && p.cadenceDays > 0)
    .map(p => ({
      id: p.id,
      name: p.name,
      ...(p.relationship && { relationship: p.relationship }),
      cadenceDays: p.cadenceDays!,
      daysSince: p.lastTalkedAt ? daysBetween(p.lastTalkedAt, today) : null,
      ...(p.lastTalkedAt && { lastTalkedAt: p.lastTalkedAt }),
      // Without a "last talked" yet, count from when the cadence was set (no instant nudge)
      waited: daysBetween(p.lastTalkedAt ?? p.cadenceSince ?? today, today),
    }))
    .filter(o => o.waited > o.cadenceDays)
    .sort((a, b) => (b.waited / b.cadenceDays) - (a.waited / a.cadenceDays))
    .map(({ waited: _, ...o }) => o);
}
