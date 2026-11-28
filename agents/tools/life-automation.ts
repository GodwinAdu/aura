import { defineTool } from '@kernova/framework';
import { getSettings } from '../../lib/settings';
import { matches } from '../../lib/collections';
import { toInstant } from '../../lib/time';
import { addReminder, cancelReminder, formatWhen, listReminders, parseRepeat, REPEATS, setReminderPaused, type Reminder } from '../../lib/reminders';

/**
 * Recurring life tasks (pay rent, oil change, weekly groceries) as repeating reminders: each one
 * arrives as a chat message and phone notification at its time, then moves to the next time.
 * Delivered by the `reminders` trigger (lib/reminders.ts).
 */
export default defineTool({
  name: 'life-automation',
  description: 'Recurring life tasks: bill and rent reminders, subscriptions, check-ins, maintenance (e.g., "remind me to pay rent on the 1st every month"). Create one, list them, or pause, resume, or delete one. Each arrives as a message and phone notification at its time.',
  parameters: {
    action: { type: 'string', description: 'create, list, pause, resume, or delete', required: true, enum: ['create', 'list', 'pause', 'resume', 'delete'] },
    name: { type: 'string', description: 'What it\'s for (e.g., "Pay rent", "Car oil change"); for pause/resume/delete, words from the name', required: false },
    schedule: { type: 'string', description: `For create: how often: ${REPEATS.join(', ')} (or "every 3 months")`, required: false },
    when: { type: 'string', description: 'For create: the first time ("tomorrow 9am", "monday 8:00", "2026-12-01T09:00"); default tomorrow at 09:00', required: false },
    details: { type: 'string', description: 'For create: anything to include in the reminder (amount, account, who to call)', required: false },
    type: { type: 'string', description: 'For create: reminder, subscription, appointment, maintenance, check-in', required: false },
    id: { type: 'string', description: 'For pause/resume/delete: the automation id (from list), instead of name', required: false },
  },
  execute: async ({ action, name, schedule, when, details, id }, ctx) => {
    const zone = String((await getSettings()).timezone || 'UTC');
    const now = new Date();
    const automations = (await listReminders()).filter(r => r.repeat && (r.status === 'pending' || r.status === 'paused'));
    const describe = (r: Reminder) => ({
      id: r.id,
      name: r.name ?? r.message,
      repeat: r.repeat,
      status: r.status === 'paused' ? 'paused' : 'active',
      next: r.status === 'paused' ? null : formatWhen(new Date(r.dueAt), zone, now),
      ...(r.lastSentAt && { lastSent: r.lastSentAt.slice(0, 10) }),
    });
    const find = () => (id ? automations.find(r => r.id === id) : name ? automations.find(r => matches(`${r.name ?? ''} ${r.message}`, String(name))) : undefined);

    switch (action) {
      case 'create': {
        const title = String(name ?? '').trim();
        if (!title) return { created: false, error: 'What should it be for? Ask the user.' };
        const repeat = parseRepeat(String(schedule ?? ''));
        if (!repeat) return { created: false, error: `How often? Use one of: ${REPEATS.join(', ')}.` };
        const first = toInstant(String(when || 'tomorrow 9am'), zone, now);
        if (!first) return { created: false, error: `I couldn't work out when to start ("${when}"). Use words like "monday 9am" or an exact local time like "2026-12-01T09:00".` };
        if (first.getTime() <= now.getTime()) return { created: false, error: 'The first time has already passed. Ask for a time that\'s still ahead.' };
        const reminder = await addReminder({ message: details ? `${title}: ${details}` : title, dueAt: first, repeat, name: title });
        ctx.log(`🔁 Automation: ${title} (${repeat}), first ${formatWhen(first, zone, now)}`);
        return { created: true, automation: describe(reminder), message: `🔁 "${title}" set up ${repeat}, starting ${formatWhen(first, zone, now)}.` };
      }

      case 'list':
        return { automations: automations.map(describe), count: automations.length, ...(automations.length === 0 && { message: 'No recurring automations yet.' }) };

      case 'pause':
      case 'resume': {
        const target = find();
        if (!target) return { error: 'No automation matches that. Use action "list" to see them.' };
        const changed = await setReminderPaused(target.id, action === 'pause', now);
        if (!changed) return { error: `It's already ${action === 'pause' ? 'paused' : 'active'}.` };
        return { [action === 'pause' ? 'paused' : 'resumed']: true, automation: describe(changed) };
      }

      case 'delete': {
        const target = find();
        if (!target) return { deleted: false, error: 'No automation matches that.' };
        await cancelReminder(target.id);
        return { deleted: true, name: target.name ?? target.message };
      }

      default:
        return { error: 'Unknown action. Use create, list, pause, resume, or delete.' };
    }
  },
});
