import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'notify-user',
  description: 'Send a proactive message to the user. This appears as a message in their chat (like you\'re texting them). They can reply and continue the conversation. Use for: urgent email alerts, calendar reminders, daily reports, anything the user should see.',
  parameters: {
    message: {
      type: 'string',
      description: 'The message to send to the user. Write naturally, as if you\'re messaging them. Include all relevant info they need.',
      required: true,
    },
    priority: {
      type: 'string',
      description: 'Priority: low (informational), medium (should see soon), high (important), urgent (needs immediate attention)',
      required: false,
    },
  },
  execute: async ({ message, priority }, ctx) => {
    ctx.log(`🔔 Notify: [${priority || 'medium'}] ${(message as string).slice(0, 50)}...`);

    // Add as an assistant message in the main chat thread
    // This uses the conversation store via the backend API
    try {
      const backendUrl = process.env.KERNOVA_URL || 'http://localhost:4555';
      await fetch(`${backendUrl}/threads/main-chat/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: 'assistant',
          content: message,
        }),
      });
    } catch {
      // Fallback: try the Next.js API
      try {
        const appUrl = 'http://localhost:3000';
        await fetch(`${appUrl}/api/notifications`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'info',
            title: (message as string).slice(0, 60),
            message,
            priority: priority || 'medium',
            trigger: 'agent',
          }),
        });
      } catch { /* Best effort */ }
    }

    // Also send push notification
    try {
      const appUrl = 'http://localhost:3000';
      await fetch(`${appUrl}/api/push`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send',
          title: (message as string).slice(0, 60),
          message,
          icon: priority === 'urgent' ? '🚨' : priority === 'high' ? '⚠️' : '🔔',
        }),
      });
    } catch { /* Best effort */ }

    return {
      notified: true,
      deliveredTo: 'chat+push',
      priority: priority || 'medium',
    };
  },
});
