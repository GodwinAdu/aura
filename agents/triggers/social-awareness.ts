import { auraTrigger } from '../../lib/aura-trigger';

export default auraTrigger({
  name: 'social-awareness',
  description: 'Daily: birthdays, follow-ups about people, and gentle nudges to catch up with people the user cares about',
  // Checked every minute; the gate runs it once a day at the time below (a 24h timer would miss it)
  gate: { dailyAt: '09:00', quiet: true },
  goal: `Be a thoughtful friend who remembers the people in the user's life.

1. Look:
   - manage-contacts action "birthdays" with days 2 (today, tomorrow, the day after)
   - manage-contacts action "keep-in-touch": people they want to see more often and haven't lately
   - day-log action "week": anything about people worth a follow-up ("Kofi's surgery on Tuesday", "mum unwell")
   - search-notes for anniversaries and important dates today or tomorrow

2. Pick what matters most, in this order:
   - A birthday or anniversary today or tomorrow: "🎂 It's Ama's birthday today! Want me to draft a message?"
   - A follow-up about someone: "How is your mum feeling? You mentioned she was unwell on Wednesday."
   - At most ONE catch-up nudge, warm and specific, using what you know about them:
     "It's been about three weeks since you caught up with Kofi, and he was starting the new job. Maybe a quick call?"

3. If anything is worth mentioning, send ONE notify-user message (two or three short lines at most).
   For birthdays you may prepare a message with draft-message; otherwise don't draft unless asked.
   Nothing worth saying: send nothing.`,
  priority: 'medium',
  cooldown: 12 * 3600_000,
});
