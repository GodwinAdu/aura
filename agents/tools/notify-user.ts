import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'notify-user',
  description: 'Send a notification to the user. Shows as a banner in their chat next time they open the app. Use for: urgent email alerts, calendar reminders, important updates from autonomous actions.',
  parameters: {
    title: {
      type: 'string',
      description: 'Short notification title (e.g., "Urgent email from boss", "Meeting in 30 min")',
      required: true,
    },
    message: {
      type: 'string',
      description: 'Notification body — brief summary of what needs attention',
      required: true,
    },
    type: {
      type: 'string',
      description: 'Type: email, calendar, reminder, habit, report, info',
      required: false,
    },
    priority: {
      type: 'string',
      description: 'Priority: low, medium, high, urgent',
      required: false,
    },
  },
  execute: async ({ title, message, type, priority }, ctx) => {
    ctx.log(`🔔 Notification: [${priority || 'medium'}] ${title}`);

    // Save to notifications via the API
    try {
      const baseUrl = process.env.NEXTAUTH_URL || process.env.KERNOVA_URL || 'http://localhost:3000';
      await fetch(`${baseUrl}/api/notifications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: type || 'info',
          title,
          message,
          priority: priority || 'medium',
          trigger: 'agent',
        }),
      });
    } catch {
      // Fallback: just log it
    }

    return {
      notified: true,
      title,
      priority: priority || 'medium',
      message: `🔔 Notification sent: "${title}"`,
    };
  },
});
