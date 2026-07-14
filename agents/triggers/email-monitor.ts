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
3. Based on the user's rules and settings, decide what to do:
   - URGENT emails from known contacts → notify user immediately (save to memory with tag "urgent-email")
   - IMPORTANT emails (work, bills, appointments) → summarize and queue for daily report
   - NEWSLETTERS → archive if user enabled auto-archive
   - SPAM/PROMOTIONS → archive silently

If there are emails that need the user's attention, save a summary to memory with tag "email-alert" so it shows when they next open the chat.

If the user has auto-reply enabled for certain senders, draft and send appropriate replies.

IMPORTANT: Check the user's settings/rules before taking any action. If "confirmDestructive" is enabled, do NOT delete or send emails without the user's explicit permission — just save recommendations.

If no new emails, do nothing (don't save anything).`,
  priority: 'medium',
  cooldown: 300000, // 5 minutes
});
