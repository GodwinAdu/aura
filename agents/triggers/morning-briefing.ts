import { defineTrigger } from '@kernova/framework';

export default defineTrigger({
  name: 'morning-briefing',
  description: 'Send the user their personalized morning briefing every day',
  event: 'schedule.24h',
  agent: 'assistant',
  goal: 'Generate and present the daily morning briefing. Include today\'s schedule, top 3 priorities, any reminders, and a brief wellness check-in. Be warm and personal — use their name if you know it.',
  priority: 'medium',
  cooldown: 86400000,
});
