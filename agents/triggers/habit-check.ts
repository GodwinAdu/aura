import { defineTrigger } from '@kernova/framework';
import { gate } from '../../lib/trigger-gates';

export default defineTrigger({
  name: 'evening-checkin',
  description: 'Evening check-in at the time set in Settings (Evening check-in), in the user\'s time zone',
  event: '* * * * *',
  agent: 'autopilot',
  when: gate({ trigger: 'evening-checkin', dailyAt: 'eveningCheckin', quiet: true }),
  goal: `It's the user's evening. Check in on their day, like a friend who cares.

1. companion-context with focus "today, mood, habits they're building, goals".
2. Look at the recent conversation: did they mention plans, worries, or something important today?
3. Send ONE short notify-user message with ONE question, the most meaningful one:
   - about something specific from today ("How did the client demo go?"), or
   - about a habit they're building ("Did you get your run in?"), or
   - a simple reflection ("What was the best part of today?") when nothing specific stands out.
   Warm, 1-3 lines. Not a list of questions.
When they answer later, the main assistant will log habits and mood.`,
  priority: 'low',
  cooldown: 6 * 3600_000,
});
