import { defineTrigger } from '@kernova/framework';
import { gate } from '../../lib/trigger-gates';

export default defineTrigger({
  name: 'memory-keeper',
  description: 'Learns lasting facts about the user from new chat messages and saves them to memory',
  // Checked every minute; every 10 minutes the gate looks for new messages and, only if there are
  // some, extracts facts with one small model call (lib/memory-keeper.ts). It never starts an agent run
  event: '* * * * *',
  agent: 'autopilot',
  when: gate({ trigger: 'memory-keeper', everyMinutes: 10, learnFromChats: true }),
  goal: 'Not used: the trigger gate learns from chat in code.',
  priority: 'low',
});
