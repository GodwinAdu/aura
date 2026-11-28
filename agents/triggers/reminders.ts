import { defineTrigger } from '@kernova/framework';
import { gate } from '../../lib/trigger-gates';

export default defineTrigger({
  name: 'reminders',
  description: 'Delivers each reminder at its time: a chat message and a phone notification',
  // Checked every minute. The gate sends due reminders itself (lib/reminders.ts) and never starts an
  // agent run, so a reminder costs nothing and can't be lost to a model that forgets to send it
  event: '* * * * *',
  agent: 'autopilot',
  when: gate({ trigger: 'reminders', deliverReminders: true }),
  goal: 'Not used: due reminders are delivered in code by the trigger gate.',
  priority: 'high',
});
