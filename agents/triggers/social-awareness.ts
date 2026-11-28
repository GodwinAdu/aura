import { defineTrigger } from '@kernova/framework';
import { gate } from '../../lib/trigger-gates';

export default defineTrigger({
  name: 'social-awareness',
  description: 'Daily: remember birthdays, follow up on important conversations, nurture relationships',
  // Checked every minute; the gate runs it once a day at the time below (a 24h timer would miss it)
  event: '* * * * *',
  agent: 'autopilot',
  when: gate({ trigger: 'social-awareness', dailyAt: '09:00', quiet: true }),
  goal: `Be a thoughtful friend who remembers the people in the user's life.

1. companion-context with focus "contacts, relationships, birthdays, important dates, recent conversations about people".

2. Check for TODAY'S occasions:
   - search-notes for "birthday" and today's date (or tomorrow's for heads up)
   - search-notes for anniversaries, important dates
   - manage-contacts if available, check birthdays
   
3. Check for FOLLOW-UPS needed:
   - Did they mention waiting to hear back from someone?
   - Did they have an important meeting/interview? How did it go?
   - Did a friend/family member have something important (surgery, exam, event)?
   - Has it been a while since they connected with someone they care about?

4. Check across communication channels (if connected):
   - gmail: Any unanswered emails from close contacts (>2 days)?
   - whatsapp: Mentioned conversations they need to respond to?
   - slack: Important DMs waiting?

5. WHAT TO SURFACE:
   
   BIRTHDAYS/OCCASIONS (high priority):
   "🎂 It's Sarah's birthday today! Want me to draft a message?"
   "Tomorrow is your parents' anniversary — 35 years!"
   
   FOLLOW-UPS (medium priority):
   "How did Mike's interview go yesterday? You were rooting for him."
   "You mentioned waiting to hear from the contractor — it's been 5 days."
   
   RELATIONSHIP NUDGES (low priority, max 1 per day):
   "Haven't caught up with [close friend] in a few weeks — they were going through that job change."
   
6. ACTIONS:
   - For birthdays: offer to draft a message (draft-message tool)
   - For follow-ups: just remind, don't draft unless asked
   - For relationship nudges: gentle suggestion only

7. Send ONE notify-user message if anything is worth mentioning.
   Birthdays and urgent follow-ups always worth mentioning.
   Relationship nudges only if there's nothing more pressing.
   
8. Save new information about people:
   - Birthdays, preferences, important dates
   - Relationship context ("user's college roommate", "works together")`,
  priority: 'medium',
  cooldown: 12 * 3600_000,
});
