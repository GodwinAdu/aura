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
- URGENT (from known contacts, time-sensitive): Use notify-user tool to message the user
- IMPORTANT (work, bills, appointments): Use notify-user tool to message the user
- NEWSLETTERS: Archive if user enabled auto-archive in settings
- SPAM/PROMOTIONS: Archive silently

When you notify the user, write a natural conversational message, like you're texting them:
Example: "Hey! You got an email from John about the meeting — he's asking to reschedule to 3pm. Want me to reply?"

NOT like this: "Notification: Email received from John. Subject: Meeting reschedule."

Make it personal, actionable, and conversational. The user will reply to continue the conversation.

If no new/important emails, do nothing — don't send a message about an empty inbox.`,
  priority: 'medium',
  cooldown: 300000, // 5 minutes
});
