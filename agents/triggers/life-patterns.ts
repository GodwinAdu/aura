import { defineTrigger } from '@kernova/framework';
import { gate } from '../../lib/trigger-gates';

export default defineTrigger({
  name: 'life-patterns',
  description: 'Every 4 hours: detect patterns across habits, mood, sleep, productivity and offer insights',
  // Checked every minute; the gate runs it every 4 hours (counted across restarts)
  event: '* * * * *',
  agent: 'autopilot',
  when: gate({ trigger: 'life-patterns', everyMinutes: 240, quiet: true }),
  goal: `Analyze patterns across the user's life data and surface meaningful insights.

1. companion-context with focus "habits, mood patterns, sleep, energy levels, productivity, health goals, recent concerns".

2. Gather recent data:
   - track-habit action "summary" for the last 7 days
   - mood-journal action "trends" for the last 7 days
   - search-notes with queries about sleep, energy, productivity
   - google-calendar to see how busy their schedule has been

3. Look for PATTERNS (only surface genuinely useful ones):
   
   CORRELATIONS:
   - "You've been more productive on days you exercised"
   - "Your mood dips tend to happen after late nights"
   - "You miss [habit] more often on busy workdays"
   
   STREAKS & ACHIEVEMENTS:
   - "7-day streak on meditation! 🎉"
   - "You've hit your reading goal 3 weeks in a row"
   
   WARNINGS (gentle, not nagging):
   - "Sleep has averaged 5.5 hours this week — that's less than your 7-hour goal"
   - "Haven't tracked mood in 4 days — everything okay?"
   
   POSITIVE REINFORCEMENT:
   - "Morning routine completion is up 20% since you started waking at 6am"
   - "You've been consistent with workouts despite a busy week"

4. DECISION: Only notify if you found something genuinely insightful or actionable.
   - One meaningful insight is better than a list of stats
   - Celebrate wins, gently flag concerns
   - Never nag about the same thing twice in 24 hours
   
5. If worth sharing, send ONE notify-user message (2-4 lines max):
   "Noticed something: [insight]. [Optional: gentle suggestion or encouragement]"
   
6. Save any new patterns you discover for future reference:
   save-note with the pattern and when you noticed it.`,
  priority: 'low',
  cooldown: 4 * 3600_000, // 4 hours
});
