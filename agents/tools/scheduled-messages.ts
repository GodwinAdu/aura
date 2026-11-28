/**
 * Scheduled Messages Tool
 * 
 * Allows Aura to read, process, and update scheduled messages.
 */

import { defineTool } from '@kernova/framework';
import { storageGet, storageSet } from '../../lib/storage';

interface ScheduledMessage {
  id: string;
  content: string;
  threadId: string;
  scheduledFor: string;
  createdAt: string;
  status: 'pending' | 'sent' | 'cancelled' | 'failed';
}

const STORAGE_KEY = 'scheduled_messages';

async function getScheduledMessages(): Promise<ScheduledMessage[]> {
  return (await storageGet<ScheduledMessage[]>(STORAGE_KEY)) || [];
}

async function saveScheduledMessages(messages: ScheduledMessage[]): Promise<void> {
  await storageSet(STORAGE_KEY, messages);
}

export default defineTool({
  name: 'scheduled-messages',
  description: 'Manage scheduled messages - list due messages, mark them as sent/failed. Use this to check for and process scheduled messages that need to be delivered.',
  parameters: {
    action: {
      type: 'string',
      description: 'What to do: listDue (get messages ready to send), markSent (mark a message as delivered), markFailed (mark as failed), listAll (get all pending)',
      required: true,
    },
    messageId: {
      type: 'string',
      description: 'Message ID (required for markSent/markFailed actions)',
      required: false,
    },
  },
  execute: async ({ action, messageId }, ctx) => {
    const messages = await getScheduledMessages();
    const now = new Date();

    switch (action) {
      case 'listAll': {
        const pending = messages.filter(m => m.status === 'pending');
        ctx.log(`📋 Found ${pending.length} pending scheduled messages`);
        return {
          messages: pending,
          count: pending.length,
        };
      }

      case 'listDue': {
        const due = messages.filter(m => 
          m.status === 'pending' && 
          new Date(m.scheduledFor) <= now
        );
        
        if (due.length === 0) {
          ctx.log('⏰ No scheduled messages are due right now');
          return { 
            messages: [], 
            count: 0,
            note: 'No scheduled messages are due right now',
          };
        }

        ctx.log(`⏰ ${due.length} scheduled message(s) ready to be sent`);
        return {
          messages: due.map(m => ({
            id: m.id,
            content: m.content,
            threadId: m.threadId,
            scheduledFor: m.scheduledFor,
            wasScheduledAt: m.createdAt,
          })),
          count: due.length,
          note: `${due.length} message(s) ready to be sent`,
        };
      }

      case 'markSent': {
        if (!messageId) {
          return { error: 'messageId is required for markSent' };
        }
        
        const index = messages.findIndex(m => m.id === messageId);
        if (index === -1) {
          return { error: 'Message not found' };
        }
        
        messages[index].status = 'sent';
        await saveScheduledMessages(messages);
        
        ctx.log(`✅ Message ${messageId} marked as sent`);
        return { 
          success: true, 
          message: `Message ${messageId} marked as sent`,
        };
      }

      case 'markFailed': {
        if (!messageId) {
          return { error: 'messageId is required for markFailed' };
        }
        
        const index = messages.findIndex(m => m.id === messageId);
        if (index === -1) {
          return { error: 'Message not found' };
        }
        
        messages[index].status = 'failed';
        await saveScheduledMessages(messages);
        
        ctx.log(`❌ Message ${messageId} marked as failed`);
        return { 
          success: true, 
          message: `Message ${messageId} marked as failed`,
        };
      }

      default:
        return { error: `Unknown action: ${action}. Use listDue, markSent, markFailed, or listAll.` };
    }
  },
});
