import { defineTrigger } from '@kernova/framework';

export default defineTrigger({
  name: 'smart-reply',
  description: 'For emails that need replies, draft smart responses based on context and user style.',
  event: 'schedule.30m',
  agent: 'assistant',
  goal: `Check if there are emails that need replies (search memory for tag "needs-reply" or check inbox for emails from important contacts that are unanswered).

Using the gmail tool:
1. Search for recent emails from known contacts (from memory) that haven't been replied to
2. For each email that seems to need a response:
   - Understand the context (what are they asking/saying?)
   - Check memory for relationship context with the sender
   - Draft an appropriate reply matching the user's communication style

3. Based on user settings:
   - If "autoSendEmail" is enabled → send the reply via gmail (action: "send")
   - If NOT auto → save the draft to memory (tag: "draft-reply") with a note like:
     "Draft reply to John: 'Thanks for the update! I'll review the proposal by Friday.'"
     The user can approve it in chat.

IMPORTANT RULES:
- NEVER auto-reply to emails the user hasn't seen yet unless auto-send is explicitly enabled
- Match the tone of the original email (formal → formal, casual → casual)
- Keep replies concise
- For complex emails (negotiation, complaints, sensitive topics) → ALWAYS save as draft, never auto-send
- Check the "google_autoSendEmail" setting before sending anything`,
  priority: 'low',
  cooldown: 1800000, // 30 minutes
});
