import { defineTrigger } from '@kernova/framework';
import { gate } from '../../lib/trigger-gates';

export default defineTrigger({
  name: 'calendar-prep',
  description: 'A heads-up before each upcoming event, with context about the people and topic',
  // The calendar is checked every 15 minutes without the model (counted across restarts); the agent
  // only runs for events it hasn't prepared the user for yet, starting within 90 minutes
  event: '* * * * *',
  agent: 'autopilot',
  when: gate({ trigger: 'calendar-prep', everyMinutes: 15, autonomy: true, upcomingWithinMinutes: 90, quiet: true }),
  goal: `An event is coming up soon. Give the user a useful heads-up.

1. companion-context with focus "people they meet, projects, meetings".
2. google-calendar action "upcoming" to see what starts in the next 90 minutes.
3. For an event you haven't already mentioned in the recent conversation:
   - Meeting with people: one line on when, plus what's useful to know: last thing discussed with them,
     an open question, or a recent email from them (gmail search "from:[their email]" if allowed).
   - Personal event: a short friendly reminder.
4. Send ONE short notify-user message (2-4 lines). If you already reminded them about it, send nothing.`,
  priority: 'medium',
  cooldown: 10 * 60_000,
});
