import { defineTool } from '@kernova/framework';
import { getSettings } from '../../lib/settings';
import { addReminder, cancelReminder, formatWhen, parseRepeat, parseWhen, pendingReminders, REPEATS } from '../../lib/reminders';

/**
 * Reminders that really arrive: saved with an exact time in the user's time zone, then delivered
 * by the `reminders` trigger as a chat message and a phone notification (lib/reminders.ts).
 */
export default defineTool({
  name: 'set-reminder',
  description: 'Set, list, or cancel the user\'s reminders. Use when they say "remind me to...", "don\'t let me forget...", "what are my reminders", or "cancel the reminder". Aura messages them and notifies their phone at that time. If they didn\'t say what to remind them about or when, ask before calling.',
  parameters: {
    action: {
      type: 'string',
      description: 'set (default), list (pending reminders), or cancel (needs id)',
      required: false,
    },
    message: {
      type: 'string',
      description: 'For set: what to remind them about, as they\'d want to read it ("Call mom", "Submit the Q4 report")',
      required: false,
    },
    when: {
      type: 'string',
      description: 'For set: their words for the time ("tomorrow 9am", "in 2 hours", "friday 3pm", "tonight", "9:30"), or an exact local time "2026-11-20T14:00"',
      required: false,
    },
    priority: {
      type: 'string',
      description: 'For set: low, medium (default), or high',
      required: false,
    },
    repeat: {
      type: 'string',
      description: `For set: repeat it (${REPEATS.join(', ')}); leave out for a one-time reminder. "when" is then the first time`,
      required: false,
    },
    id: {
      type: 'string',
      description: 'For cancel: the reminder id (from list)',
      required: false,
    },
  },
  execute: async ({ action, message, when, priority, id, repeat }, ctx) => {
    const settings = await getSettings();
    const zone = String(settings.timezone || 'UTC');
    const now = new Date();

    if (action === 'list') {
      const reminders = await pendingReminders();
      return {
        count: reminders.length,
        reminders: reminders.map(r => ({ id: r.id, message: r.message, when: formatWhen(new Date(r.dueAt), zone, now), ...(r.repeat && { repeat: r.repeat }) })),
      };
    }

    if (action === 'cancel') {
      if (!id) return { cancelled: false, error: 'Which reminder? Use action "list" to get its id.' };
      const reminder = await cancelReminder(String(id));
      return reminder
        ? { cancelled: true, message: reminder.message }
        : { cancelled: false, error: 'No pending reminder with that id.' };
    }

    const text = String(message ?? '').trim();
    if (!text) return { set: false, error: 'What should I remind them about? Ask the user, then call set-reminder again.' };
    if (!String(when ?? '').trim()) return { set: false, error: 'When should I remind them? Ask the user, then call set-reminder again.' };

    const dueAt = parseWhen(String(when), zone, now);
    if (!dueAt) {
      return {
        set: false,
        error: `I couldn't work out when "${when}" is. Use words like "tomorrow 9am", "in 2 hours", "friday 3pm", or an exact local time like "2026-11-20T14:00".`,
      };
    }
    if (dueAt.getTime() <= now.getTime()) {
      return { set: false, error: `${formatWhen(dueAt, zone, now)} has already passed. Ask the user for a time that's still ahead.` };
    }

    const repeats = repeat ? parseRepeat(String(repeat)) : null;
    if (repeat && !repeats) return { set: false, error: `"${repeat}" isn't a repeat I know. Use one of: ${REPEATS.join(', ')}.` };
    const reminder = await addReminder({ message: text, dueAt, priority: String(priority ?? ''), repeat: repeats });
    const whenText = `${formatWhen(dueAt, zone, now)}${repeats ? `, then ${repeats}` : ''}`;
    ctx.log(`⏰ Reminder set for ${whenText}: "${text.slice(0, 60)}"`);
    return {
      set: true,
      id: reminder.id,
      message: text,
      when: whenText,
      confirmation: `I'll remind you ${whenText}: ${text}`,
    };
  },
});
