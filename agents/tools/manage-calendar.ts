import { defineTool } from '@kernova/framework';
import { getSettings, localParts } from '../../lib/settings';
import { localDate, toInstant } from '../../lib/time';
import googleCalendarTool from './google-calendar';

/**
 * A simpler front for the user's Google Calendar: it forwards to the google-calendar tool, so
 * events are real and the same permissions apply.
 */
const googleCalendar = ((googleCalendarTool as any).definition ?? googleCalendarTool) as {
  execute: (params: Record<string, unknown>, ctx: any) => Promise<any>;
};

/** Minutes from "30m", "1h", "1h30m", "90 minutes", "2 hours" (default 60) */
export function durationMinutes(value: unknown): number {
  const v = String(value ?? '').trim().toLowerCase();
  if (!v) return 60;
  const hours = /(\d+(?:\.\d+)?)\s*h/.exec(v);
  const minutes = /(\d+)\s*m(?!o)/.exec(v);
  const total = (hours ? Number(hours[1]) * 60 : 0) + (minutes ? Number(minutes[1]) : 0);
  return total > 0 ? Math.round(total) : /^\d+$/.test(v) ? Number(v) : 60;
}

export default defineTool({
  name: 'manage-calendar',
  description: 'The user\'s Google Calendar, simply: view events (today, tomorrow, this week, next week), add an event, or remove one. For more (attendees, recurrence, free time), use google-calendar.',
  parameters: {
    action: { type: 'string', description: 'view, add, or remove', required: true, enum: ['view', 'add', 'remove'] },
    title: { type: 'string', description: 'For add: the event title', required: false },
    date: { type: 'string', description: 'For add: when ("tomorrow 2pm", "monday 10:00", "2026-11-20T14:00")', required: false },
    duration: { type: 'string', description: 'For add: how long ("30m", "1h", "1h30m"); default 1 hour', required: false },
    range: { type: 'string', description: 'For view: today (default), tomorrow, this-week, or next-week', required: false, enum: ['today', 'tomorrow', 'this-week', 'next-week'] },
    eventId: { type: 'string', description: 'For remove: the event id (from view)', required: false },
  },
  execute: async ({ action, title, date, duration, range, eventId }, ctx) => {
    const zone = String((await getSettings()).timezone || 'UTC');

    switch (action) {
      case 'view': {
        if (!range || range === 'today') return googleCalendar.execute({ action: 'today' }, ctx);
        const result = await googleCalendar.execute({ action: 'upcoming', days: range === 'next-week' ? 14 : range === 'tomorrow' ? 2 : 7 }, ctx);
        if (range !== 'tomorrow' || !Array.isArray(result?.events)) return result;
        // Only tomorrow's events, by the user's local date
        const tomorrow = localDate(zone, new Date(), 1);
        const events = result.events.filter((e: { start?: string }) => {
          const start = e.start ?? '';
          return start.length === 10 ? start === tomorrow : localParts(zone, new Date(start)).date === tomorrow;
        });
        return { events, count: events.length, range: 'Tomorrow' };
      }

      case 'add': {
        if (!title) return { error: 'Event title is required.' };
        const start = toInstant(String(date ?? ''), zone);
        if (!start) return { error: `I couldn't work out when "${date ?? ''}" is. Use words like "tomorrow 2pm" or a local time like "2026-11-20T14:00".` };
        const end = new Date(start.getTime() + durationMinutes(duration) * 60_000);
        return googleCalendar.execute({ action: 'create', title, startTime: start.toISOString(), endTime: end.toISOString() }, ctx);
      }

      case 'remove':
        if (!eventId) return { error: 'Which event? Use action "view" to get its id.' };
        return googleCalendar.execute({ action: 'delete', eventId }, ctx);

      default:
        return { error: 'Unknown action. Use view, add, or remove.' };
    }
  },
});
