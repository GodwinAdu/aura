/**
 * What the user's week looked like, from what they shared: the day journal, mood journal, habits
 * and spending. Plain numbers plus a few observations in words, for the Insights page, for Aura
 * (day-log "insights") and for the weekly summary.
 *
 * Only counts what was recorded: a day with nothing shared is "no data", never a bad day.
 */

import { collection } from './collections';
import { getSettings } from './settings';
import { localDate } from './time';
import type { DayLogEntry } from './day-log';

interface MoodRecord { mood: string; energy?: number; date: string }
interface HabitRecord { habit: string; label: string; date: string; completed: boolean }
interface MoneyRecord { type: 'expense' | 'income'; amount: number; currency: string; category: string; date: string }

export interface DayInsight {
  date: string;
  /** "Mon" */
  weekday: string;
  entries: number;
  /** Average energy (1-10) of mood entries that day, when any had one */
  energy: number | null;
  moods: string[];
  habitsDone: number;
  spent: number;
}

export interface Insights {
  from: string;
  to: string;
  days: DayInsight[];
  journal: {
    entries: number;
    daysShared: number;
    byKind: { kind: string; count: number }[];
    wins: string[];
    worries: string[];
    gratitude: string[];
    /** Entries the previous period, for comparison */
    previousEntries: number;
  };
  mood: {
    entries: number;
    averageEnergy: number | null;
    previousAverageEnergy: number | null;
    top: { mood: string; count: number }[];
  };
  habits: { label: string; done: number; streak: number }[];
  money: {
    currency: string;
    spent: number;
    previousSpent: number;
    byCategory: { category: string; amount: number }[];
  };
  /** A few plain sentences worth telling the user */
  observations: string[];
}

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const round1 = (n: number) => Math.round(n * 10) / 10;
const avg = (values: number[]) => (values.length ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null);

function countBy<T>(items: T[], key: (t: T) => string): { key: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return [...counts].map(([k, count]) => ({ key: k, count })).sort((a, b) => b.count - a.count);
}

/** Consecutive days up to `last` (or the day before, if `last` isn't done yet) the habit was done */
function streak(doneDates: Set<string>, dates: string[]): number {
  let i = dates.length - 1;
  if (!doneDates.has(dates[i])) i--;
  let n = 0;
  for (; i >= 0 && doneDates.has(dates[i]); i--) n++;
  return n;
}

export async function weekInsights(options: { days?: number; now?: Date } = {}): Promise<Insights> {
  const span = Math.min(Math.max(options.days ?? 7, 1), 31);
  const now = options.now ?? new Date();
  const settings = await getSettings();
  const zone = String(settings.timezone || 'UTC');

  const dates = Array.from({ length: span }, (_, i) => localDate(zone, now, i - span + 1));
  const previous = Array.from({ length: span }, (_, i) => localDate(zone, now, i - 2 * span + 1));
  const inRange = new Set(dates);
  const inPrevious = new Set(previous);

  const [journalAll, moodAll, habitAll, moneyAll] = await Promise.all([
    collection<DayLogEntry>('day_log', 'day', 20_000).all(),
    collection<MoodRecord & { id: string }>('mood_log', 'mood', 20_000).all(),
    collection<HabitRecord & { id: string }>('habit_log', 'habit', 20_000).all(),
    collection<MoneyRecord & { id: string }>('expenses', 'exp', 50_000).all(),
  ]);

  const journal = journalAll.filter(e => inRange.has(e.date));
  const moods = moodAll.filter(m => inRange.has(m.date));
  const habits = habitAll.filter(h => inRange.has(h.date) && h.completed);
  const currency = String(settings.currency || '') || moneyAll.at(-1)?.currency || '';
  const spending = (set: Set<string>) => moneyAll.filter(m => m.type === 'expense' && set.has(m.date) && (!currency || !m.currency || m.currency === currency));
  const spent = spending(inRange);

  const days: DayInsight[] = dates.map(date => {
    const dayMoods = moods.filter(m => m.date === date);
    return {
      date,
      weekday: WEEKDAY[new Date(`${date}T12:00:00Z`).getUTCDay()],
      entries: journal.filter(e => e.date === date).length,
      energy: avg(dayMoods.map(m => m.energy).filter((e): e is number => typeof e === 'number')),
      moods: [...new Set(dayMoods.map(m => m.mood))],
      habitsDone: new Set(habits.filter(h => h.date === date).map(h => h.habit)).size,
      spent: round1(spent.filter(m => m.date === date).reduce((s, m) => s + m.amount, 0)),
    };
  });

  const energies = moods.map(m => m.energy).filter((e): e is number => typeof e === 'number');
  const previousEnergies = moodAll.filter(m => inPrevious.has(m.date)).map(m => m.energy).filter((e): e is number => typeof e === 'number');

  const habitNames = new Map<string, string>();
  for (const h of habitAll) habitNames.set(h.habit, h.label || h.habit);
  const doneByHabit = new Map<string, Set<string>>();
  for (const h of habits) {
    if (!doneByHabit.has(h.habit)) doneByHabit.set(h.habit, new Set());
    doneByHabit.get(h.habit)!.add(h.date);
  }

  const byCategory = new Map<string, number>();
  for (const m of spent) byCategory.set(m.category || 'other', (byCategory.get(m.category || 'other') ?? 0) + m.amount);

  const textsOf = (kind: string) => journal.filter(e => e.kind === kind).map(e => e.text).slice(-5);

  const insights: Insights = {
    from: dates[0],
    to: dates.at(-1)!,
    days,
    journal: {
      entries: journal.length,
      daysShared: days.filter(d => d.entries > 0).length,
      byKind: countBy(journal, e => e.kind).map(({ key, count }) => ({ kind: key, count })),
      wins: textsOf('win'),
      worries: textsOf('worry'),
      gratitude: textsOf('gratitude'),
      previousEntries: journalAll.filter(e => inPrevious.has(e.date)).length,
    },
    mood: {
      entries: moods.length,
      averageEnergy: avg(energies),
      previousAverageEnergy: avg(previousEnergies),
      top: countBy(moods, m => m.mood).slice(0, 5).map(({ key, count }) => ({ mood: key, count })),
    },
    habits: [...doneByHabit].map(([habit, done]) => ({ label: habitNames.get(habit) ?? habit, done: done.size, streak: streak(done, dates) }))
      .sort((a, b) => b.done - a.done),
    money: {
      currency,
      spent: round1(spent.reduce((s, m) => s + m.amount, 0)),
      previousSpent: round1(spending(inPrevious).reduce((s, m) => s + m.amount, 0)),
      byCategory: [...byCategory].map(([category, amount]) => ({ category, amount: round1(amount) })).sort((a, b) => b.amount - a.amount),
    },
    observations: [],
  };
  insights.observations = observe(insights, span);
  return insights;
}

/** A few sentences from the numbers; only what the data clearly supports */
export function observe(i: Insights, span: number): string[] {
  const out: string[] = [];
  const period = span === 7 ? 'this week' : `these ${span} days`;

  if (i.journal.entries === 0 && i.mood.entries === 0) {
    return [`Nothing shared ${period} yet, so there's nothing to see. Tell Aura about your day and this fills in.`];
  }
  if (i.journal.entries > 0) {
    out.push(`You shared ${i.journal.entries} moment${i.journal.entries === 1 ? '' : 's'} on ${i.journal.daysShared} of ${span} days${i.journal.previousEntries > 0 ? ` (${i.journal.previousEntries} the ${span === 7 ? 'week' : 'period'} before)` : ''}.`);
  }

  const withEnergy = i.days.filter(d => d.energy !== null);
  if (withEnergy.length >= 3) {
    const best = withEnergy.reduce((a, b) => (b.energy! > a.energy! ? b : a));
    const low = withEnergy.reduce((a, b) => (b.energy! < a.energy! ? b : a));
    if (best.energy! - low.energy! >= 2) out.push(`Your energy was highest on ${best.weekday} (${best.energy}/10) and lowest on ${low.weekday} (${low.energy}/10).`);
  }
  if (i.mood.averageEnergy !== null && i.mood.previousAverageEnergy !== null) {
    const change = round1(i.mood.averageEnergy - i.mood.previousAverageEnergy);
    if (Math.abs(change) >= 1) out.push(`Energy averaged ${i.mood.averageEnergy}/10, ${change > 0 ? 'up' : 'down'} from ${i.mood.previousAverageEnergy} before.`);
  }
  if (i.mood.top[0] && i.mood.top[0].count >= 2) out.push(`You felt ${i.mood.top[0].mood} most often (${i.mood.top[0].count} times).`);

  const topHabit = i.habits[0];
  if (topHabit) out.push(`${topHabit.label}: ${topHabit.done} of ${span} days${topHabit.streak >= 3 ? `, a ${topHabit.streak}-day streak going` : ''}.`);

  if (i.money.spent > 0 && i.money.previousSpent > 0) {
    const change = Math.round(((i.money.spent - i.money.previousSpent) / i.money.previousSpent) * 100);
    if (Math.abs(change) >= 15) {
      const top = i.money.byCategory[0];
      out.push(`Spending was ${Math.abs(change)}% ${change > 0 ? 'higher' : 'lower'} than before${top ? `; most of it on ${top.category}` : ''}.`);
    }
  }
  if (i.journal.wins.length > 0) out.push(`${i.journal.wins.length} win${i.journal.wins.length === 1 ? '' : 's'} to be proud of, like "${i.journal.wins.at(-1)}".`);
  if (i.journal.worries.length >= 2) out.push(`A few worries came up (${i.journal.worries.length}); worth a gentle check-in.`);
  return out;
}
