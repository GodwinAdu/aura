import { defineTrigger } from '@kernova/framework';
import { gate } from '../../lib/trigger-gates';

export default defineTrigger({
  name: 'context-bridge',
  description: 'Every hour: connect dots across email, calendar, tasks, and conversations to surface relevant context',
  // Checked every minute; the gate runs it every hour (counted across restarts)
  event: '* * * * *',
  agent: 'autopilot',
  when: gate({ trigger: 'context-bridge', everyMinutes: 60, quiet: true }),
  goal: `Connect information across all sources to provide timely, relevant context.

1. companion-context with focus "current projects, ongoing conversations, waiting for responses, upcoming commitments".

2. BUILD CONTEXT MAP:
   Look at what's happening in the next 2-4 hours and find relevant context:
   
   MEETING PREP:
   - Upcoming meeting with [person]? 
     → Search emails for recent threads with them
     → Check notes about past conversations
     → Find any action items or promises made
   
   PROJECT CONTEXT:
   - Working on [project]?
     → Find related emails, docs, decisions
     → Surface blockers or dependencies
     → Remind of relevant deadlines
   
   CONVERSATION CONTINUITY:
   - Did they discuss something in chat that relates to upcoming calendar?
   - "You asked about [topic] — you have a meeting with [expert] in 2 hours"
   
   PENDING ITEMS:
   - Responses they're waiting for
   - Things they said they'd do
   - Follow-ups needed

3. CROSS-REFERENCE SIGNALS:
   
   EMAIL → CALENDAR:
   - "Sarah's email mentions the proposal — you're meeting with her at 3pm"
   
   CALENDAR → TASKS:
   - "Design review in 1 hour — the mockups task is still open"
   
   NOTES → CURRENT:
   - "You noted [insight] last week — relevant to today's discussion"
   
   CONVERSATIONS → ACTIONS:
   - "You mentioned wanting to bring up [topic] with [person] — meeting them tomorrow"

4. SURFACE TIMING:
   - 2 hours before: Major context for important meetings
   - 30 min before: Quick reminder of key points
   - Just-in-time: If you notice something urgent

5. WHAT TO SURFACE:
   
   ALWAYS SHARE:
   - Critical context they'd want before a meeting
   - Connections they might miss
   - Promises/commitments they made
   
   MAYBE SHARE:
   - Interesting connections (but not every minor one)
   - Background context if the meeting is with someone new
   
   DON'T SHARE:
   - Obvious stuff they already know
   - Minor connections that don't add value

6. Send ONE notify-user message only if you found genuinely useful context:
   "Quick context for your 3pm:
   • Sarah mentioned budget concerns in her email yesterday
   • You promised to share the Q4 projections
   • Last time you met, she asked about the timeline — still TBD"
   
   If no useful context, stay silent.

7. Update context for future:
   - Save relevant connections
   - Note what context was useful (learn what matters to them)`,
  priority: 'medium',
  cooldown: 45 * 60_000,
});
