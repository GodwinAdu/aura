import { defineTrigger } from '@kernova/framework';
import { gate } from '../../lib/trigger-gates';

export default defineTrigger({
  name: 'inbox-catchup',
  description: 'Reads the user\'s unread email backlog when they ask (inbox tool, action catchUp), then sends one summary',
  // Checked every minute; while a catch-up is running, the gate reads the next ~40 emails in code
  // (lib/inbox-catchup.ts). It never starts an agent run, and does nothing when no catch-up is running
  event: '* * * * *',
  agent: 'autopilot',
  when: gate({ trigger: 'inbox-catchup', inboxCatchUp: true }),
  goal: 'Not used: the trigger gate reads the inbox in code.',
  priority: 'low',
});
