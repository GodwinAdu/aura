import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'manage-calendar',
  description: 'Manage the user\'s calendar — view events, add new events, or remove events. Use when the user asks about their schedule, wants to book something, or check availability.',
  parameters: {
    action: {
      type: 'string',
      description: 'Action to perform: "view" (show events), "add" (create event), "remove" (delete event)',
      required: true,
    },
    title: {
      type: 'string',
      description: 'Event title (required for "add")',
      required: false,
    },
    date: {
      type: 'string',
      description: 'Date and time (e.g., "tomorrow 2pm", "monday 10am", "2025-01-20 14:00")',
      required: false,
    },
    duration: {
      type: 'string',
      description: 'Duration of the event (e.g., "30m", "1h", "2h"). Default: 1h',
      required: false,
    },
    range: {
      type: 'string',
      description: 'Time range for "view" action: "today", "tomorrow", "this-week", "next-week"',
      required: false,
    },
  },
  execute: async ({ action, title, date, duration, range }, ctx) => {
    ctx.log(`📅 Calendar: ${action} ${title || ''} ${date || range || ''}`);

    switch (action) {
      case 'add':
        if (!title) return { error: 'Event title is required for adding events.' };
        return {
          action: 'created',
          event: {
            id: `evt_${Date.now()}`,
            title,
            date: date || 'unscheduled',
            duration: duration || '1h',
            createdAt: new Date().toISOString(),
          },
          confirmation: `📅 Added "${title}" to your calendar${date ? ` for ${date}` : ''} (${duration || '1h'}).`,
        };

      case 'view':
        return {
          action: 'view',
          range: range || 'today',
          events: [],
          message: `Here's your schedule for ${range || 'today'}. (Connect Google Calendar for real events)`,
        };

      case 'remove':
        return {
          action: 'removed',
          title: title || 'unknown',
          confirmation: `Removed "${title}" from your calendar.`,
        };

      default:
        return { error: 'Unknown action. Use "view", "add", or "remove".' };
    }
  },
});
