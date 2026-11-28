import { defineTool } from '@kernova/framework';
import { getSettings, localParts } from '../../lib/settings';
import { collection } from '../../lib/collections';
import { localDate } from '../../lib/time';

interface MoodEntry {
  id: string;
  mood: string;
  /** 1-10 */
  energy?: number;
  note?: string;
  triggers?: string;
  /** Local date and time */
  date: string;
  time: string;
  at: string;
}

const journal = collection<MoodEntry>('mood_log', 'mood', 20_000);

const MOOD_EMOJI: Record<string, string> = {
  happy: '😊', calm: '😌', neutral: '😐', anxious: '😰', stressed: '😤', sad: '😢', excited: '🤩',
  grateful: '🙏', frustrated: '😠', overwhelmed: '🥺', energized: '⚡', tired: '😴',
};

export default defineTool({
  name: 'mood-journal',
  description: 'The user\'s mood journal: log how they feel (mood, energy, what caused it), see trends over recent days, or list recent entries.',
  parameters: {
    action: { type: 'string', description: 'log (default), trends, or list', required: false, enum: ['log', 'trends', 'list'] },
    mood: { type: 'string', description: 'For log: happy, calm, neutral, anxious, stressed, sad, excited, grateful, frustrated, overwhelmed, energized, tired', required: false },
    energy: { type: 'number', description: 'For log: energy 1-10 (1 = exhausted, 10 = fully energized)', required: false },
    note: { type: 'string', description: 'For log: what happened, what\'s on their mind', required: false },
    triggers: { type: 'string', description: 'For log: what caused it, comma-separated (e.g., "bad sleep, deadline")', required: false },
    days: { type: 'number', description: 'For trends and list: how many days back (default 7, max 90)', required: false },
  },
  execute: async ({ action, mood, energy, note, triggers, days }, ctx) => {
    const zone = String((await getSettings()).timezone || 'UTC');
    const window = Math.min(90, Math.max(1, Number(days) || 7));
    const since = localDate(zone, new Date(), -(window - 1));

    if (action === 'trends' || action === 'list') {
      const entries = (await journal.all()).filter(e => e.date >= since);
      if (action === 'list') {
        return { days: window, entries: entries.slice(-30).reverse(), ...(entries.length === 0 && { message: `No mood entries in the last ${window} days.` }) };
      }
      const moods: Record<string, number> = {};
      const causes: Record<string, number> = {};
      for (const e of entries) {
        moods[e.mood] = (moods[e.mood] ?? 0) + 1;
        for (const t of (e.triggers ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)) causes[t] = (causes[t] ?? 0) + 1;
      }
      const energies = entries.filter(e => typeof e.energy === 'number').map(e => e.energy!);
      const byDay = [...new Set(entries.map(e => e.date))].map(date => {
        const day = entries.filter(e => e.date === date);
        const dayEnergy = day.filter(e => typeof e.energy === 'number').map(e => e.energy!);
        return {
          date,
          moods: day.map(e => e.mood),
          ...(dayEnergy.length > 0 && { averageEnergy: Math.round((dayEnergy.reduce((a, b) => a + b, 0) / dayEnergy.length) * 10) / 10 }),
        };
      });
      return {
        days: window,
        entries: entries.length,
        moods: Object.entries(moods).sort(([, a], [, b]) => b - a).map(([name, count]) => ({ mood: name, count })),
        ...(energies.length > 0 && { averageEnergy: Math.round((energies.reduce((a, b) => a + b, 0) / energies.length) * 10) / 10 }),
        commonTriggers: Object.entries(causes).sort(([, a], [, b]) => b - a).slice(0, 5).map(([cause, count]) => ({ cause, count })),
        byDay,
        ...(entries.length === 0 && { message: `No mood entries in the last ${window} days.` }),
      };
    }

    // log
    const feeling = String(mood ?? '').trim().toLowerCase();
    if (!feeling) return { logged: false, error: 'How are they feeling? Ask the user.' };
    const level = Number(energy);
    const now = new Date();
    const local = localParts(zone, now);
    const entry = await journal.add({
      mood: feeling,
      ...(Number.isFinite(level) && level >= 1 && level <= 10 && { energy: Math.round(level) }),
      ...(note ? { note: String(note) } : {}),
      ...(triggers ? { triggers: String(triggers) } : {}),
      date: local.date,
      time: local.time,
      at: now.toISOString(),
    });
    ctx.log(`🫀 Mood: ${feeling}${entry.energy ? `, energy ${entry.energy}/10` : ''}`);
    return {
      logged: true,
      entry,
      message: `${MOOD_EMOJI[feeling] ?? '📝'} Mood logged: ${feeling}${entry.energy ? ` (energy ${entry.energy}/10)` : ''}.`,
    };
  },
});
