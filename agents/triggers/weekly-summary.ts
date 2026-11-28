import { defineTrigger } from '@kernova/framework';
import { gate } from '../../lib/trigger-gates';

export default defineTrigger({
  name: 'weekly-summary',
  description: 'Weekly review on Sunday evening (18:00 in the user\'s time zone)',
  event: '* * * * *',
  agent: 'autopilot',
  when: gate({ trigger: 'weekly-summary', dailyAt: '18:00', weekday: 0 }),
  goal: `It's Sunday evening. Write the user's week in review.

1. companion-context with focus "this week: goals, habits, work, wins, struggles".
2. Gather: goals progress (manage-goals action "list"), habit streaks (track-habit), and what happened this
   week from memory (search-notes) and the recent conversation.
3. Write a short, warm review: 3-5 highlights (wins first), one honest pattern you noticed ("you skipped
   runs on days with late meetings"), and one suggestion for next week. No filler, no empty sections.
4. Send it with notify-user. If the user has Email notifications on, also email it: send-email to "user",
   subject "Your week — [date range]", isReport true.`,
  priority: 'low',
  cooldown: 24 * 3600_000,
});
