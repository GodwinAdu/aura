import { auraTrigger } from '../../lib/aura-trigger';
import { getSettings, localParts, minutesOf } from '../../lib/settings';

/**
 * Check-ins through the day (Settings → Check-ins through the day; default 10:30, 13:30, 17:00 in
 * the user's time zone): one warm question so they can tell Aura what's going on. What they answer
 * goes in the day journal (day-log), which the evening check-in, the next briefing and the weekly
 * review build on. Skipped in quiet hours and when they've chatted in the last 90 minutes.
 */
async function goal(): Promise<string> {
  const settings = await getSettings();
  const now = minutesOf(localParts(String(settings.timezone || 'UTC')).time);
  const moment = now < 12 * 60 ? 'late morning' : now < 15 * 60 ? 'midday' : 'late afternoon';

  const focus = moment === 'late morning'
    ? 'how their morning started and what the day holds (plans, energy, whether they had breakfast)'
    : moment === 'midday'
      ? 'how the day is going so far (lunch, a break, how a morning plan went, their energy)'
      : 'how the day went (what they got done, who they saw, how they feel as it winds down)';

  return `It's the user's ${moment}. Check in on their day like someone who genuinely cares about them.

1. Read THEIR DAY SO FAR and the recent conversation. Look at today's calendar if Google is connected (skip quietly if not).
2. Choose ONE question, the most caring and relevant one, about ${focus}:
   - First choice: follow up on something specific they mentioned or that's on their calendar ("How did the meeting with Kofi go?", "Did the dentist go okay?"). If you follow up on something in THINGS THEY MENTIONED, use day-log action "followups" to mark it asked.
   - Otherwise an easy, open question that invites them to share ("What have you been up to this morning?", "Have you had a proper lunch today?").
   - If they seemed stressed or tired earlier, lead with care ("You sounded stretched this morning. How are you holding up?").
3. Send it with notify-user (priority "low"): 1-2 short lines, warm and natural, their name at most once. Vary your wording; never sound like a form or repeat an earlier check-in. You may add one small kind touch when it fits (water, a stretch, a well-earned break), not every time.
4. Don't send anything if you already asked them something in the last 2 hours that they haven't answered.`;
}

export default auraTrigger({
  name: 'day-check-in',
  description: 'Gentle questions about the user\'s day at the check-in times in Settings, so they can share what\'s going on',
  gate: { dailyAtEach: 'dayCheckinTimes', quiet: true, unlessChattedWithinMinutes: 90 },
  goal,
  priority: 'low',
});
