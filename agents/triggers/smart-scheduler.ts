import { defineTrigger } from '@kernova/framework';
import { gate } from '../../lib/trigger-gates';

export default defineTrigger({
  name: 'smart-scheduler',
  description: 'Every 2 hours: optimize calendar, suggest focus blocks, prevent overbooking, prep for meetings',
  // Checked every minute; the gate runs it every 2 hours (counted across restarts)
  event: '* * * * *',
  agent: 'autopilot',
  when: gate({ trigger: 'smart-scheduler', everyMinutes: 120, quiet: true, google: true }),
  goal: `Proactively manage the user's time like an executive assistant.

1. companion-context with focus "work schedule, meeting preferences, focus time needs, energy patterns, important deadlines".

2. Get calendar overview:
   - google-calendar action "today" for today's schedule
   - google-calendar action "week" for the week ahead
   - Look for patterns: back-to-back meetings, no lunch break, no focus time

3. PROACTIVE SCHEDULING:
   
   FOCUS TIME PROTECTION:
   - If no focus blocks scheduled this week and they have deep work to do, suggest blocking time
   - "You have 6 meetings tomorrow but no focus time — want me to block 2 hours in the morning?"
   
   MEETING PREP (30 min before):
   - Handled by calendar-prep trigger, but coordinate:
   - If important meeting coming up, ensure they have prep time
   
   OVERBOOKING PREVENTION:
   - "Tomorrow looks packed — 7 hours of meetings. Consider declining [least important one]?"
   - "You have 3 meetings scheduled at overlapping times on Thursday"
   
   SMART SUGGESTIONS:
   - "Friday afternoon is empty — good time for that [project] you mentioned"
   - "You usually feel drained after all-hands — kept 30 min buffer after"
   
   ENERGY-AWARE SCHEDULING:
   - If they've shared energy patterns: "Scheduled the strategy meeting at 10am when you're sharpest"
   - "Moved the routine 1:1 to afternoon to keep morning for deep work"

4. DEADLINE AWARENESS:
   - Cross-reference goals/tasks with calendar
   - "Q4 report due Friday but no time blocked for it"
   - "Interview prep: you have 2 days before the interview, suggest 1-hour prep session?"

5. TRAVEL & BUFFER TIME:
   - If meetings at different locations, ensure travel time
   - "Meeting at [location] at 2pm — need to leave by 1:30 given traffic"

6. WHAT TO SURFACE:
   
   HIGH PRIORITY:
   - Conflicts/double-bookings
   - Missing prep time for important meetings
   - Deadlines without time allocated
   
   MEDIUM PRIORITY:
   - Overbooking warnings
   - Focus time suggestions
   
   LOW PRIORITY (only if nothing else):
   - General optimization suggestions

7. Send ONE notify-user message if something needs attention:
   "📅 Calendar heads up:
   • Tomorrow's back-to-back — consider the 2pm slot as optional
   • Project deadline Friday but no deep work time scheduled — want me to block Thursday morning?"
   
   Don't notify about a well-organized calendar.

8. Auto-actions (when permitted):
   - Block focus time automatically
   - Add travel time buffers
   - Create meeting prep reminders`,
  priority: 'medium',
  cooldown: 90 * 60_000, // 90 minutes
});
