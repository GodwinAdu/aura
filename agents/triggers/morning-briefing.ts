import { defineTrigger } from '@kernova/framework';
import { gate } from '../../lib/trigger-gates';

export default defineTrigger({
  name: 'morning-briefing',
  description: 'Good-morning message at the time set in Settings (Morning briefing), in the user\'s time zone',
  // Checked every minute; the gate lets it run once a day at the user's local briefing time
  event: '* * * * *',
  agent: 'autopilot',
  when: gate({ trigger: 'morning-briefing', dailyAt: 'morningBriefing' }),
  goal: `It's the user's morning. Write their morning briefing.

1. companion-context with focus "today's plans, goals, habits, location".
2. Gather what matters today:
   - google-calendar action "today" (if Google is connected; skip quietly if not). Leave out events that
     have already ended: compare with the local time from companion-context
   - goals and reminders due today (manage-goals action "list")
   - weather for where they live, if you know it
3. Send ONE notify-user message, like a friend texting:
   "Morning, [name]! ☀️ [the 2-4 things that matter today, most important first].
   [one personal line: encouragement tied to something they're working on, or a question about something
   from recent conversation]"
   Skip empty sections instead of saying "no events". 4-7 lines.
4. If the user has Email notifications on (send-email works when it's allowed), also email the same briefing
   to them: send-email to "user", subject "Your day — [weekday, date]", isReport true.`,
  priority: 'medium',
  cooldown: 6 * 3600_000,
});
