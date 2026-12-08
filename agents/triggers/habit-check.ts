import { auraTrigger } from '../../lib/aura-trigger';

export default auraTrigger({
  name: 'evening-checkin',
  description: 'Evening check-in at the time set in Settings (Evening check-in), in the user\'s time zone',
  gate: { dailyAt: 'eveningCheckin', quiet: true },
  goal: `It's the user's evening. Check in on their day, like someone who loves them and wants to hear about it.

1. Read THEIR DAY SO FAR (the day journal) and the recent conversation. Use day-log action "followups" to see plans they mentioned that you haven't asked about.
2. Send ONE short notify-user message (2-4 lines):
   - If they shared things today, reflect one back warmly (a win to celebrate, a hard moment to acknowledge) so they feel heard.
   - Then ask ONE question: how something specific went, a habit they're building ("Did you get your walk in?"), or, when nothing stands out, a gentle reflection ("What was the best part of today?").
   - If the day looked heavy, end with care: encourage rest, and remind them they did enough.
   Not a list of questions. Warm, specific, never a form.
When they answer, you'll add it to the day journal and log habits and mood.`,
  priority: 'low',
  cooldown: 6 * 3600_000,
});
