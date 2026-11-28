import { NextRequest, NextResponse } from 'next/server';
import { storageGet, storageSet } from '@/lib/storage';

interface ScheduledMessage {
  id: string;
  content: string;
  threadId: string;
  scheduledFor: string;
  createdAt: string;
  status: 'pending' | 'sent' | 'cancelled';
}

const STORAGE_KEY = 'scheduled_messages';

async function getScheduledMessages(): Promise<ScheduledMessage[]> {
  return (await storageGet<ScheduledMessage[]>(STORAGE_KEY)) || [];
}

async function saveScheduledMessages(messages: ScheduledMessage[]): Promise<void> {
  await storageSet(STORAGE_KEY, messages);
}

/**
 * GET /api/scheduled - List all scheduled messages
 */
export async function GET() {
  const messages = await getScheduledMessages();
  const pending = messages
    .filter(m => m.status === 'pending' && new Date(m.scheduledFor) > new Date())
    .sort((a, b) => new Date(a.scheduledFor).getTime() - new Date(b.scheduledFor).getTime());
  
  return NextResponse.json({ scheduled: pending });
}

/**
 * POST /api/scheduled - Schedule a new message
 */
export async function POST(req: NextRequest) {
  try {
    const { content, threadId, scheduledFor } = await req.json();
    
    if (!content?.trim() || !scheduledFor) {
      return NextResponse.json({ error: 'content and scheduledFor required' }, { status: 400 });
    }

    const scheduledDate = new Date(scheduledFor);
    if (scheduledDate <= new Date()) {
      return NextResponse.json({ error: 'Scheduled time must be in the future' }, { status: 400 });
    }

    const messages = await getScheduledMessages();
    const scheduled: ScheduledMessage = {
      id: `sched_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      content: content.trim(),
      threadId: threadId || 'main-chat',
      scheduledFor,
      createdAt: new Date().toISOString(),
      status: 'pending',
    };

    messages.push(scheduled);
    await saveScheduledMessages(messages);

    return NextResponse.json({ scheduled, message: `Message scheduled for ${scheduledDate.toLocaleString()}` });
  } catch {
    return NextResponse.json({ error: 'Failed to schedule message' }, { status: 500 });
  }
}

/**
 * DELETE /api/scheduled?id=... - Cancel a scheduled message
 */
export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id');
  
  if (!id) {
    return NextResponse.json({ error: 'id required' }, { status: 400 });
  }

  const messages = await getScheduledMessages();
  const index = messages.findIndex(m => m.id === id);
  
  if (index === -1) {
    return NextResponse.json({ error: 'Scheduled message not found' }, { status: 404 });
  }

  messages[index].status = 'cancelled';
  await saveScheduledMessages(messages);
  
  return NextResponse.json({ deleted: true });
}
