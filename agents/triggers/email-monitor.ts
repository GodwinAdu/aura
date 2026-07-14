import { defineTrigger } from '@kernova/framework';

export default defineTrigger({
  name: 'email-monitor',
  description: 'Check inbox every 5 minutes for new emails. Summarize, categorize, and take action based on user rules.',
  event: 'schedule.5m',
  agent: 'assistant',
  goal: `Check the user's Gmail inbox for new/unread emails using the gmail tool (action: "inbox").

IMPORTANT: Only report NEW emails you haven't mentioned before. Check the conversation history — if you already told the user about an email, DO NOT mention it again. Only notify about emails that are genuinely new since your last check.

For each genuinely NEW email:
1. Summarize it in one sentence
2. Categorize it: urgent, important, informational, newsletter, spam

ACTIONS BASED ON CATEGORY:
- URGENT (from known contacts, time-sensitive): Use notify-user tool to message the user
- IMPORTANT (work, bills, appointments): Use notify-user tool to message the user
- NEWSLETTERS: Archive if user enabled auto-archive in settings
- SPAM/PROMOTIONS: Archive silently

When you notify the user, write a natural conversational message, like you're texting them:
Example: "Hey! You got an email from John about the meeting — he's asking to reschedule to 3pm. Want me to reply?"

RULES:
- NEVER repeat information you've already shared
- If you already told them about an email from John, don't mention it again
- Only notify about things that are NEW since your last check
- If no genuinely new/important emails since last check, do nothing — send no message`,
  priority: 'medium',
  cooldown: 300000, // 5 minutes
});
