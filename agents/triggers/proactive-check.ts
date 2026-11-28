import { defineTrigger } from '@kernova/framework';
import { gate } from '../../lib/trigger-gates';

export default defineTrigger({
  name: 'proactive-check',
  description: 'Twice a day, a nudge or insight when Aura notices something genuinely useful',
  // Checked every minute; the gate runs it every 12 hours (counted across restarts)
  event: '* * * * *',
  agent: 'autopilot',
  when: gate({ trigger: 'proactive-check', everyMinutes: 720, quiet: true }),
  goal: `Look for one genuinely useful thing to tell the user, like a friend who notices things.

1. companion-context with focus "goals, deadlines, habits, worries, plans".
2. Check goals (manage-goals action "list") and habits (track-habit) for:
   - a deadline coming up they may not be ready for
   - a habit streak about to break, or a goal untouched for a while
   - something they said they'd do, or were worried about, in the recent conversation
   - a pattern worth pointing out ("you've slept under 6 hours three nights running")
3. If you find something worth saying and haven't said it recently, send ONE short notify-user message
   (1-3 lines, specific, kind, never nagging).
   If nothing stands out, send nothing. Most runs should send nothing.`,
  priority: 'low',
  cooldown: 6 * 3600_000,
});
