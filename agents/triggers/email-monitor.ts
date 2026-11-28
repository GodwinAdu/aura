import { defineTrigger } from '@kernova/framework';
import { gate } from '../../lib/trigger-gates';

export default defineTrigger({
  name: 'email-monitor',
  description: 'Every 5 minutes: intelligent email triage — categorize, notify about important ones, draft replies, auto-organize when allowed',
  // Gmail is checked every 5 minutes without the model (counted across restarts); the agent only
  // runs when there's new mail
  event: '* * * * *',
  agent: 'autopilot',
  when: gate({ trigger: 'email-monitor', everyMinutes: 5, autonomy: true, newMail: true }),
  goal: `New email arrived. Triage it intelligently like a personal assistant.

1. companion-context with focus "people they work with, contacts, current projects, VIP contacts, email preferences".

2. gmail action "newUnread": returns only email you haven't reported before.
   If it returns nothing, stop: send no message.

3. Each email comes with its Gmail category (primary, updates, forums), and Primary or important
   email with its text: read it to judge what it is and whether it needs the user. Use gmail action
   "categorize" only when you're unsure. For an older backlog, the user can ask for an inbox catch-up.

4. Based on categorization:
   
   URGENT (priority: high):
   - Notify the user immediately via notify-user
   - If it needs a reply, prepare one with draft-reply
   
   NEEDS_REPLY (category: needs_reply):
   - Prepare a reply with draft-reply (short, in the user's voice)
   - Include in the notification
   
   PERSONAL (category: personal):
   - Notify the user about it
   - Mention who it's from and the gist
   
   RECEIPTS/NEWSLETTERS/PROMOTIONS/NOTIFICATIONS (low priority):
   - If auto-organizing email is allowed (check permissions), archive them silently
   - If not allowed, batch them: "Also got 3 newsletters and 2 receipts, nothing urgent"
   - Never notify about each one individually

5. AUTO-ACTIONS (only when permissions allow):
   - Mark receipts as read and archive
   - Archive old newsletters (>1 day old)
   - Label important emails from VIP contacts
   - Use gmail "smartCleanup" weekly to tidy old low-priority emails

6. FINAL MESSAGE:
   Send ONE notify-user message covering everything important, structured like:
   
   "📬 New email:
   • [URGENT if applicable] Sarah Chen asked about the Q4 budget — sounds like she needs it today. I drafted a reply below.
   • Mike confirmed the meeting for Thursday 3pm.
   [If auto-organized]: Archived 5 newsletters and 2 receipts."
   
   Most important first. Never more than 5-6 items. If only low-priority stuff, send nothing.

7. LEARNING:
   If you notice patterns (e.g., they always archive emails from a sender), save a note:
   "User typically archives emails from [sender]" — this helps future runs.`,
  priority: 'medium',
  cooldown: 2 * 60_000, // 2 minutes cooldown (trigger runs every 5m)
});
