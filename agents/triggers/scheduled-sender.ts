/**
 * Scheduled Message Sender Trigger
 * 
 * Checks for scheduled messages that are due and sends them to the assistant.
 * Runs every minute to ensure timely delivery.
 */

import { defineTrigger } from '@kernova/framework';
import { storageGet, storageSet } from '../../lib/storage';
import { gate } from '../../lib/trigger-gates';

interface ScheduledMessage {
  id: string;
  content: string;
  threadId: string;
  scheduledFor: string;
  createdAt: string;
  status: 'pending' | 'sent' | 'cancelled' | 'failed';
}

const STORAGE_KEY = 'scheduled_messages';

export default defineTrigger({
  name: 'scheduled-sender',
  description: 'Sends scheduled messages when their time arrives',
  // Checked every minute in code; the agent only runs when a scheduled message is due
  event: '* * * * *',
  agent: 'autopilot',
  when: gate({ trigger: 'scheduled-sender', dueScheduledMessages: true }),
  goal: `Check for scheduled messages that are due to be sent.

1. Read the scheduled messages from storage key "${STORAGE_KEY}"
2. Find messages where:
   - status is "pending"
   - scheduledFor time is now or in the past
3. For each due message:
   - Process it as if the user just sent it
   - The message content is what they wanted to say
   - Use the threadId specified
4. After processing each message, mark it as "sent" in storage
5. Notify the user that their scheduled message was delivered
6. If no messages are due, do nothing silently

Example scheduled message format:
{
  "id": "sched_123",
  "content": "Remind me to call mom",
  "threadId": "main-chat",
  "scheduledFor": "2024-01-15T09:00:00Z",
  "status": "pending"
}`,
  priority: 'high',
  cooldown: 30_000, // 30 second cooldown
});
