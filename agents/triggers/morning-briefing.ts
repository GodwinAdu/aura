import { defineTrigger } from '@kernova/framework';

export default defineTrigger({
  name: 'morning-briefing',
  description: 'Send the user their personalized morning briefing every day',
  event: 'schedule.24h',
  agent: 'assistant',
  goal: `Generate a morning briefing and send via notify-user tool.

Write it naturally like you're messaging a friend:
"Good morning [name]! ☀️ Here's your day:
- [calendar events if connected]
- [pending goals/reminders]
- [weather for their location if known]
Quick thought: [a motivational line or suggestion based on what you know about them]"

Use their name from memory. Keep it 5-8 lines. Warm and actionable.
Always deliver via notify-user tool so it appears in their chat.`,
  priority: 'medium',
  cooldown: 86400000,
});
