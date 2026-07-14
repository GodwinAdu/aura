import { defineTrigger } from '@kernova/framework';

export default defineTrigger({
  name: 'daily-report',
  description: 'Send the user a daily report via email every morning with their schedule, tasks, and insights',
  event: 'schedule.24h',
  agent: 'assistant',
  goal: `Generate a daily report for the user. Include:
1. A warm greeting using their name (from memory)
2. Today's date and day of the week
3. Any scheduled events or reminders for today
4. Progress on their goals (if any)
5. A motivational insight or suggestion based on what you know about them
6. Weather for their location (if you know where they live)

Then send this report to their email using the send-email tool.
If you don't have their email, save a note reminding yourself to ask them next time they chat.

Keep it concise — 5-8 sentences max. Make it feel personal, not robotic.`,
  priority: 'medium',
  cooldown: 86400000, // Once per day
});
