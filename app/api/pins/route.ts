import { NextRequest, NextResponse } from 'next/server';
import { storageGet, storageSet } from '@/lib/storage';

interface PinnedMessage {
  id: string;
  messageId: string;
  content: string;
  role: 'user' | 'assistant';
  threadId: string;
  pinnedAt: string;
}

const STORAGE_KEY = 'pinned_messages';

async function getPinnedMessages(): Promise<PinnedMessage[]> {
  return (await storageGet<PinnedMessage[]>(STORAGE_KEY)) || [];
}

async function savePinnedMessages(messages: PinnedMessage[]): Promise<void> {
  await storageSet(STORAGE_KEY, messages);
}

/**
 * GET /api/pins?threadId=... - Get pinned messages for a thread (or all)
 */
export async function GET(req: NextRequest) {
  const threadId = req.nextUrl.searchParams.get('threadId');
  const messages = await getPinnedMessages();
  
  const filtered = threadId 
    ? messages.filter(m => m.threadId === threadId)
    : messages;
  
  return NextResponse.json({ 
    pins: filtered.sort((a, b) => 
      new Date(b.pinnedAt).getTime() - new Date(a.pinnedAt).getTime()
    )
  });
}

/**
 * POST /api/pins - Pin a message
 */
export async function POST(req: NextRequest) {
  try {
    const { messageId, content, role, threadId } = await req.json();
    
    if (!messageId || !content || !role) {
      return NextResponse.json({ error: 'messageId, content, and role required' }, { status: 400 });
    }

    const messages = await getPinnedMessages();
    
    // Check if already pinned
    if (messages.some(m => m.messageId === messageId)) {
      return NextResponse.json({ error: 'Message already pinned' }, { status: 400 });
    }

    const pin: PinnedMessage = {
      id: `pin_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      messageId,
      content: content.slice(0, 1000), // Limit content size
      role,
      threadId: threadId || 'main-chat',
      pinnedAt: new Date().toISOString(),
    };

    messages.push(pin);
    await savePinnedMessages(messages);

    return NextResponse.json({ pinned: true, pin });
  } catch {
    return NextResponse.json({ error: 'Failed to pin message' }, { status: 500 });
  }
}

/**
 * DELETE /api/pins?messageId=... - Unpin a message
 */
export async function DELETE(req: NextRequest) {
  const messageId = req.nextUrl.searchParams.get('messageId');
  
  if (!messageId) {
    return NextResponse.json({ error: 'messageId required' }, { status: 400 });
  }

  const messages = await getPinnedMessages();
  const filtered = messages.filter(m => m.messageId !== messageId);
  
  if (filtered.length === messages.length) {
    return NextResponse.json({ error: 'Pin not found' }, { status: 404 });
  }

  await savePinnedMessages(filtered);
  return NextResponse.json({ unpinned: true });
}
