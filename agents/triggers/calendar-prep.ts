import { defineTrigger } from '@kernova/framework';

export default defineTrigger({
  name: 'calendar-prep',
  description: 'Check upcoming calendar events and prepare the user — research attendees, prep notes, send reminders.',
  event: 'schedule.1h',
  agent: 'assistant',
  goal: `Check the user's Google Calendar for events happening in the next 2 hours using google-calendar tool (action: "upcoming", days: 1).

For each upcoming event (within 2 hours):
1. If it's a meeting with other people:
   - Note who's attending (if available)
   - Check memory for any context about those people
   - Prepare a brief: "In 1 hour: Meeting with John (your manager). Last time you discussed the Q2 roadmap."
   
2. If it's a personal event (gym, doctor, etc.):
   - Send a gentle reminder: "Don't forget: Gym session in 45 minutes"

3. Save any prep notes to memory (tag: "calendar-prep") so they show in chat.

4. If the user has "notify before meetings" enabled, and there's a meeting in 15-30 minutes, save an urgent note.

If no upcoming events in the next 2 hours, do nothing.

IMPORTANT: Only prep for events that haven't been prepped already (check memory for recent "calendar-prep" entries to avoid duplicates).`,
  priority: 'medium',
  cooldown: 3600000, // 1 hour
});
