import { defineTrigger } from '@kernova/framework';

export default defineTrigger({
  name: 'email-monitor',
  description: 'Check inbox every 5 minutes for new emails. Summarize, categorize, and take action based on user rules.',
  event: 'schedule.5m',
  agent: 'assistant',
  goal: `Check the user's Gmail inbox for new/unread emails using the gmail tool (action: "inbox").

For each new email:
1. Summarize it in one sentence
2. Categorize it: urgent, important, informational, newsletter, spam

ACTIONS BASED ON CATEGORY:
- URGENT (from known contacts, time-sensitive): Use notify-user tool with priority:"urgent"
- IMPORTANT (work, bills, appointments): Use notify-user tool with priority:"high"
- NEWSLETTERS: Archive if user enabled auto-archive in settings
- SPAM/PROMOTIONS: Archive silently

Use the notify-user tool for anything the user should know about.
Format: notify-user({ title: "Urgent: email from John", message: "Meeting moved to 3pm today", type: "email", priority: "urgent" })

If no new/important emails, do nothing — don't notify about empty inbox.`,
  priority: 'medium',
  cooldown: 300000, // 5 minutes
});
