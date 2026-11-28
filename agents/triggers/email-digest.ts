import { defineTrigger } from '@kernova/framework';
import { gate } from '../../lib/trigger-gates';

export default defineTrigger({
  name: 'email-digest',
  description: 'Every 6 hours, when there was new mail: a short digest of what still needs the user',
  // Checked every minute; the gate runs it every 6 hours (counted across restarts)
  event: '* * * * *',
  agent: 'autopilot',
  when: gate({ trigger: 'email-digest', everyMinutes: 360, autonomy: true, newMail: true, quiet: true }),
  goal: `Write a short email digest of the last 6 hours.

1. companion-context with focus "people they work with, current projects".
2. gmail action "search" with query "newer_than:6h in:inbox".
3. Group what you find: needs their reply or decision, FYI worth knowing, and the rest (just count it).
4. Only if something still needs them (a reply or decision you haven't already raised in the recent
   conversation), send ONE notify-user message:
   "📬 Since this morning: [what needs them, one line each]. [N] other emails, nothing urgent."
   Otherwise send nothing.`,
  priority: 'low',
  cooldown: 3 * 3600_000,
});
