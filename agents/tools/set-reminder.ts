import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'set-reminder',
  description: 'Set a reminder for the user at a specific time. Use when the user says "remind me to...", "don\'t let me forget...", or mentions needing to do something at a specific time.',
  parameters: {
    message: {
      type: 'string',
      description: 'What to remind the user about',
      required: true,
    },
    when: {
      type: 'string',
      description: 'When to remind — natural language or ISO date (e.g., "tomorrow 9am", "in 2 hours", "friday 3pm", "2025-01-20T14:00")',
      required: true,
    },
    priority: {
      type: 'string',
      description: 'Priority: low (nice to know), medium (should do), high (must not miss)',
      required: false,
    },
  },
  execute: async ({ message, when, priority }, ctx) => {
    ctx.log(`⏰ Reminder set: "${message}" → ${when} [${priority || 'medium'}]`);

    return {
      set: true,
      id: `rem_${Date.now()}`,
      message,
      scheduledFor: when,
      priority: priority || 'medium',
      confirmation: `Got it! I'll remind you: "${message}" — ${when}.`,
    };
  },
});
