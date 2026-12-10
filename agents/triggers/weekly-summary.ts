import { auraTrigger } from '../../lib/aura-trigger';

export default auraTrigger({
  name: 'weekly-summary',
  description: 'Weekly review on Sunday evening (18:00 in the user\'s time zone)',
  gate: { dailyAt: '18:00', weekday: 0 },
  goal: `It's Sunday evening. Write the user's week in review.

1. companion-context with focus "this week: goals, habits, work, wins, struggles".
2. Gather: the week's patterns (day-log action "insights": energy by day, habits, moods, spending, wins, worries),
   what they shared about each day (day-log action "week"), goals progress (manage-goals action "list"),
   memory (search-notes) and the recent conversation.
3. Write a short, warm review, like someone proud of them: 3-5 highlights (wins first, by name), one honest pattern you noticed ("you skipped
   runs on days with late meetings"; only what the insights or the journal show), and one suggestion for next week.
   End with: "See the charts in Insights." No filler, no empty sections.
4. Send it with notify-user. If the user has Email notifications on, also email it: send-email to "user",
   subject "Your week — [date range]", isReport true.`,
  priority: 'low',
  cooldown: 24 * 3600_000,
});
