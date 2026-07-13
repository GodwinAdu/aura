import { defineTrigger } from '@kernova/framework';

export default defineTrigger({
  name: 'evening-habit-check',
  description: 'Evening check-in to log daily habits (exercise, water, sleep intent)',
  event: 'schedule.24h',
  agent: 'assistant',
  goal: 'Do a gentle evening check-in with the user. Ask: Did you exercise today? How many glasses of water? What time are you planning to sleep? Save their responses to memory for tracking.',
  priority: 'low',
  cooldown: 86400000,
});
