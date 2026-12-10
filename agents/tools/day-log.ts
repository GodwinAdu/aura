import { defineTool } from '@kernova/framework';
import { addDayEntry, dayEntries, DAY_LOG_KINDS, formatEntries, markFollowedUp, pendingFollowUps, recentEntries, removeDayEntry } from '../../lib/day-log';
import { getSettings } from '../../lib/settings';
import { namedDate } from '../../lib/time';

export default defineTool({
  name: 'day-log',
  description: `The user's day journal: what they're doing, ate, felt, who they saw, wins, worries, plans. Use "add" (quietly, without announcing it) whenever they tell you something about their day, one entry per thing. Use "today" or "day" to see what they've shared, before asking about their day or reflecting on it. "week" shows the last 7 days; "insights" gives patterns across them (energy by day, habits, moods, spending, wins and worries).`,
  parameters: {
    action: { type: 'string', description: 'add (default), today, day, week, insights, followups, or remove', required: false, enum: ['add', 'today', 'day', 'week', 'insights', 'followups', 'remove'] },
    text: { type: 'string', description: 'For add: what happened, in a short sentence, in their words where possible ("Lunch with Ama at Chez Clarisse; waakye")', required: false },
    kind: { type: 'string', description: `For add: ${DAY_LOG_KINDS.join(', ')}`, required: false, enum: [...DAY_LOG_KINDS] },
    followUp: { type: 'boolean', description: 'For add: true for something coming up you should ask about later (an interview, a doctor visit, a hard conversation)', required: false },
    date: { type: 'string', description: 'For day: "yesterday", a weekday, or YYYY-MM-DD', required: false },
    id: { type: 'string', description: 'For remove: the entry id', required: false },
  },
  execute: async ({ action, text, kind, followUp, date, id }, ctx) => {
    const act = action ?? 'add';
    if (act === 'add') {
      if (!text?.trim()) return { error: 'text is required to add an entry' };
      const entry = await addDayEntry({ text, kind, followUp });
      ctx.log(`📓 Day log: ${entry.kind} — ${entry.text.slice(0, 50)}`);
      return { saved: true, id: entry.id, kind: entry.kind, time: entry.time };
    }
    if (act === 'today' || act === 'day') {
      const zone = String((await getSettings()).timezone || 'UTC');
      const day = act === 'today' ? undefined : namedDate(date, zone) ?? undefined;
      const entries = await dayEntries(day);
      return {
        date: day ?? 'today',
        entries: entries.map(e => ({ id: e.id, time: e.time, kind: e.kind, text: e.text })),
        ...(entries.length === 0 && { note: 'Nothing shared yet for this day.' }),
      };
    }
    if (act === 'week') {
      const entries = await recentEntries(7);
      const byDay: Record<string, string> = {};
      for (const d of [...new Set(entries.map(e => e.date))]) byDay[d] = formatEntries(entries.filter(e => e.date === d));
      return { days: byDay };
    }
    if (act === 'followups') {
      const pending = await pendingFollowUps();
      await markFollowedUp(pending.map(e => e.id));
      return { toAskAbout: pending.map(e => ({ date: e.date, time: e.time, text: e.text })) };
    }
    if (act === 'insights') {
      const { weekInsights } = await import('../../lib/insights');
      const i = await weekInsights({ days: 7 });
      return {
        from: i.from, to: i.to, observations: i.observations,
        days: i.days, journal: i.journal, mood: i.mood, habits: i.habits, money: i.money,
      };
    }
    if (act === 'remove') {
      if (!id) return { error: 'id is required to remove an entry' };
      return { removed: await removeDayEntry(id) };
    }
    return { error: `Unknown action "${act}"` };
  },
});
