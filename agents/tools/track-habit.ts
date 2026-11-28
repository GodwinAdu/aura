import { defineTool } from '@kernova/framework';
import { getSettings } from '../../lib/settings';
import { collection } from '../../lib/collections';
import { localDate, namedDate } from '../../lib/time';

/** One habit on one day (logging the same habit again that day replaces the entry) */
interface HabitEntry {
  id: string;
  /** Lowercase name, for matching */
  habit: string;
  /** As the user said it */
  label: string;
  /** Local date, YYYY-MM-DD */
  date: string;
  completed: boolean;
  value?: number;
  details?: string;
  loggedAt: string;
}

const log = collection<HabitEntry>('habit_log', 'habit', 20_000);
const keyOf = (name: unknown) => String(name ?? '').trim().toLowerCase();

const dayBefore = (date: string) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

/**
 * Days in a row the habit was done, up to today, or up to yesterday when today isn't logged yet.
 * Logging today as missed ends the streak
 */
export function currentStreak(entries: HabitEntry[], today: string): number {
  if (entries.some(e => e.date === today && !e.completed)) return 0;
  const done = new Set(entries.filter(e => e.completed).map(e => e.date));
  let day = done.has(today) ? today : dayBefore(today);
  let count = 0;
  while (done.has(day)) {
    count++;
    day = dayBefore(day);
  }
  return count;
}

export default defineTool({
  name: 'track-habit',
  description: 'Track the user\'s habits: log one done or missed (today by default), get a summary with streaks and completion rates, or list the habits they track. Use when they say they exercised, meditated, read, drank water, slept, etc.',
  parameters: {
    action: { type: 'string', description: 'log (default), summary, or list', required: false, enum: ['log', 'summary', 'list'] },
    habit: { type: 'string', description: 'The habit (e.g., "exercise", "meditation", "reading", "water"). Required for log; optional filter for summary', required: false },
    completed: { type: 'boolean', description: 'For log: done (true, default) or missed (false)', required: false },
    details: { type: 'string', description: 'For log: details (e.g., "30 min run", "read 20 pages")', required: false },
    value: { type: 'number', description: 'For log: a number to track (minutes, glasses, hours slept)', required: false },
    date: { type: 'string', description: 'For log: the day, if not today ("yesterday", "2026-11-04")', required: false },
    days: { type: 'number', description: 'For summary: how many days back (default 7, max 90)', required: false },
  },
  execute: async ({ action, habit, completed, details, value, date, days }, ctx) => {
    const zone = String((await getSettings()).timezone || 'UTC');
    const today = localDate(zone);
    const entries = await log.all();

    if (action === 'list') {
      const byHabit = new Map<string, HabitEntry[]>();
      for (const e of entries) byHabit.set(e.habit, [...(byHabit.get(e.habit) ?? []), e]);
      const habits = [...byHabit.values()].map(list => ({
        habit: list[list.length - 1].label,
        lastLogged: list.map(e => e.date).sort().pop(),
        streak: currentStreak(list, today),
      }));
      return { habits, count: habits.length, ...(habits.length === 0 && { message: 'No habits tracked yet.' }) };
    }

    if (action === 'summary') {
      const window = Math.min(90, Math.max(1, Number(days) || 7));
      const since = localDate(zone, new Date(), -(window - 1));
      const wanted = habit ? keyOf(habit) : null;
      const inWindow = entries.filter(e => e.date >= since && e.date <= today && (!wanted || e.habit === wanted));
      const names = [...new Set(inWindow.map(e => e.habit))];
      const habits = names.map(name => {
        const all = entries.filter(e => e.habit === name);
        const recent = inWindow.filter(e => e.habit === name);
        const doneDays = recent.filter(e => e.completed).length;
        const values = recent.filter(e => typeof e.value === 'number').map(e => e.value!);
        return {
          habit: all[all.length - 1].label,
          doneDays,
          missedDays: recent.filter(e => !e.completed).length,
          completionRate: `${Math.round((doneDays / window) * 100)}%`,
          streak: currentStreak(all, today),
          lastDone: all.filter(e => e.completed).map(e => e.date).sort().pop() ?? null,
          ...(values.length > 0 && { averageValue: Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 }),
        };
      });
      return {
        days: window,
        from: since,
        to: today,
        habits,
        ...(habits.length === 0 && { message: `No habits logged in the last ${window} days.` }),
      };
    }

    // log
    const name = String(habit ?? '').trim();
    if (!name) return { logged: false, error: 'Which habit? Ask the user, then log it.' };
    const day = namedDate(date as string | undefined, zone);
    if (!day) return { logged: false, error: `I couldn't work out the day "${date}".` };
    if (day > today) return { logged: false, error: 'That day is in the future.' };

    const done = completed !== false;
    const existing = entries.find(e => e.habit === keyOf(name) && e.date === day);
    const entry: Omit<HabitEntry, 'id'> = {
      habit: keyOf(name),
      label: name,
      date: day,
      completed: done,
      ...(typeof value === 'number' && { value }),
      ...(details ? { details: String(details) } : {}),
      loggedAt: new Date().toISOString(),
    };
    if (existing) await log.update(existing.id, entry);
    else await log.add(entry);

    const streak = currentStreak([...entries.filter(e => e.habit === keyOf(name) && e.date !== day), { ...entry, id: 'new' }], today);
    ctx.log(`📊 Habit: ${name} ${done ? 'done' : 'missed'} on ${day}`);
    return {
      logged: true,
      habit: name,
      date: day,
      completed: done,
      streak,
      message: done
        ? `✅ "${name}" logged${day === today ? ' for today' : ` for ${day}`}.${streak > 1 ? ` That's ${streak} days in a row.` : ''}`
        : `Noted: "${name}" missed${day === today ? ' today' : ` on ${day}`}.`,
    };
  },
});
