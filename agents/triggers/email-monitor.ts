import { defineTrigger } from '@kernova/framework';

export default defineTrigger({
  name: 'email-monitor',
  description: 'Check inbox every 5 minutes for new emails. Summarize, categorize, and take action based on user rules.',
  event: 'schedule.10m',
  agent: 'assistant',
  goal: `Check the user's Gmail for UNREAD emails only using the gmail tool (action: "search", query: "is:unread newer_than:1h").

CRITICAL RULES:
1. ONLY look at emails that are UNREAD and received in the LAST HOUR
2. After finding unread emails, use save-note to record their message IDs with tag "processed-emails"
3. Before notifying, search your notes for "processed-emails" — if an email ID is already there, SKIP IT
4. Only notify about emails you have NOT processed before
5. If ALL emails were already processed, do NOTHING — send no message at all

FOR GENUINELY NEW EMAILS:
- If important/urgent: notify-user with a brief natural message
- Combine multiple new emails into ONE message (don't send separate notifications)
- Example: "Hey! 2 new emails: John asking about the meeting, and a shipping notification from Amazon."
- If only newsletters/spam: archive silently, don't notify

AFTER NOTIFYING:
- Save the email IDs to memory (tag: "processed-emails") so you never report them again

If no new unread emails in the last hour, do absolutely nothing.`,
  priority: 'medium',
  cooldown: 600000, // 10 minutes minimum between checks
});
