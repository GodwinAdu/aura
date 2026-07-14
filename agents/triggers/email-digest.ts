import { defineTrigger } from '@kernova/framework';

export default defineTrigger({
  name: 'email-digest',
  description: 'Every 6 hours, compile an email digest — what came in, what was handled, what needs attention.',
  event: 'schedule.6h',
  agent: 'assistant',
  goal: `Generate an email digest for the user. Use the gmail tool to:

1. Search inbox for emails from the last 6 hours (action: "search", query: "newer_than:6h")
2. For each email, classify:
   - ✅ Handled (auto-archived, auto-replied)
   - ⚠️ Needs attention (requires user response)
   - 📋 FYI (informational, no action needed)

3. Create a brief digest:
   "📧 Email Digest (last 6h):
   - 3 new emails received
   - 1 auto-archived (newsletter)
   - 1 needs your reply (from John about the meeting)
   - 1 FYI (shipping notification)"

4. Save this digest to memory (tag: "email-digest") so it appears when the user opens chat.

5. If the user has email notifications enabled AND there are urgent items, send them a notification email with the digest using send-email tool.

Keep it concise. Don't include full email content — just summaries.`,
  priority: 'low',
  cooldown: 21600000, // 6 hours
});
