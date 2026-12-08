import { defineTrigger } from '@kernova/framework';
import { gate } from '../../lib/trigger-gates';

export default defineTrigger({
  name: 'task-runner',
  description: 'Works on the background tasks the user gave Aura when they\'re due, and reports back in chat',
  // Checked every minute; the gate runs due tasks through Aura's agent loop itself
  event: '* * * * *',
  agent: 'autopilot',
  when: gate({ trigger: 'task-runner', runTasks: true }),
  goal: 'Not used: due tasks are run by Aura\'s agent loop from the trigger gate.',
  priority: 'medium',
});
