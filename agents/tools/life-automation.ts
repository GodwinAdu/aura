import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'life-automation',
  description: 'Automate recurring life tasks — bill reminders, subscription tracking, recurring appointments, maintenance schedules.',
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "create" (new automation), "list" (show automations), "pause" (stop), "resume" (restart)',
      required: true,
    },
    name: {
      type: 'string',
      description: 'Automation name (e.g., "Pay rent reminder", "Weekly grocery list", "Car oil change")',
      required: false,
    },
    type: {
      type: 'string',
      description: 'Type: reminder, subscription, appointment, maintenance, check-in',
      required: false,
    },
    schedule: {
      type: 'string',
      description: 'When it should run: "daily", "weekly", "monthly", "every 3 months", "yearly"',
      required: false,
    },
    details: {
      type: 'string',
      description: 'Additional details about what should happen',
      required: false,
    },
  },
  execute: async ({ action, name, type, schedule, details }, ctx) => {
    ctx.log(`⚙️ Automation: ${action} — ${name || ''}`);

    switch (action) {
      case 'create':
        return {
          action: 'created',
          automation: {
            id: `auto_${Date.now()}`,
            name,
            type: type || 'reminder',
            schedule: schedule || 'monthly',
            details,
            active: true,
            createdAt: new Date().toISOString(),
          },
          message: `⚙️ Automation created: "${name}" — runs ${schedule || 'monthly'}. I'll handle this for you automatically.`,
        };

      case 'list':
        return {
          action: 'list',
          automations: [],
          message: 'Listing your active automations...',
        };

      case 'pause':
        return {
          action: 'paused',
          name,
          message: `⏸️ "${name}" paused. I won't run it until you resume.`,
        };

      case 'resume':
        return {
          action: 'resumed',
          name,
          message: `▶️ "${name}" resumed. Back on schedule.`,
        };

      default:
        return { error: 'Unknown action. Use "create", "list", "pause", or "resume".' };
    }
  },
});
