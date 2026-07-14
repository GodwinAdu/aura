import { defineTrigger } from '@kernova/framework';

export default defineTrigger({
  name: 'weekly-summary',
  description: 'Send a comprehensive weekly summary every Sunday evening',
  event: 'schedule.weekly',
  agent: 'assistant',
  goal: `Generate and email a weekly summary to the user. Include:
1. What they accomplished this week (from memory/conversations)
2. Goals progress (any goals they're tracking)
3. Health/habit streaks (if they've been logging)
4. Financial summary (if they've been logging expenses)
5. Key things learned about them this week (new memories)
6. Suggestions for next week

Send via email using send-email tool (subject: "Your Week with Aura — [date range]").
If no email stored, save this report to memory instead so it shows when they next chat.

Format it as a clean, readable report. Not too long — highlights only.`,
  priority: 'low',
  cooldown: 604800000, // Once per week
});
