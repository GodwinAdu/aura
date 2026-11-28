import { NextRequest, NextResponse } from 'next/server';
import { storageGet, storageSet } from '@/lib/storage';

const backendUrl = process.env.KERNOVA_URL || 'http://127.0.0.1:4555';
const FEEDBACK_STORAGE_KEY = 'message_feedback';

interface FeedbackEntry {
  id: string;
  messageId: string;
  messageContent: string;
  feedback: 'positive' | 'negative';
  threadId: string;
  createdAt: string;
}

async function getFeedbackEntries(): Promise<FeedbackEntry[]> {
  return (await storageGet<FeedbackEntry[]>(FEEDBACK_STORAGE_KEY)) || [];
}

async function saveFeedbackEntries(entries: FeedbackEntry[]): Promise<void> {
  await storageSet(FEEDBACK_STORAGE_KEY, entries);
}

/**
 * GET /api/feedback - Get all feedback entries
 */
export async function GET() {
  const entries = await getFeedbackEntries();
  return NextResponse.json({ feedback: entries });
}

/**
 * POST /api/feedback - Save feedback about a message
 * This stores the feedback locally AND as a memory so Aura can learn from it
 */
export async function POST(req: NextRequest) {
  try {
    const { messageId, messageContent, feedback, threadId } = await req.json();
    
    if (!messageId || !feedback || !['positive', 'negative'].includes(feedback)) {
      return NextResponse.json({ error: 'messageId and feedback (positive/negative) required' }, { status: 400 });
    }

    // Save to local storage
    const entries = await getFeedbackEntries();
    const entry: FeedbackEntry = {
      id: `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      messageId,
      messageContent: messageContent?.slice(0, 500) || '',
      feedback,
      threadId: threadId || 'unknown',
      createdAt: new Date().toISOString(),
    };
    entries.push(entry);
    await saveFeedbackEntries(entries);

    // Also store feedback as a memory so Aura learns from it
    try {
      const feedbackText = feedback === 'positive'
        ? `[FEEDBACK] User liked this response: "${messageContent?.slice(0, 200)}..."`
        : `[FEEDBACK] User disliked this response: "${messageContent?.slice(0, 200)}..." - should improve similar responses`;

      await fetch(`${backendUrl}/memory`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: feedbackText,
          tags: ['feedback', feedback, threadId].filter(Boolean),
          metadata: { 
            type: 'feedback',
            messageId,
            feedback,
            threadId,
            createdAt: new Date().toISOString(),
          },
        }),
      });
    } catch {
      // Memory save failed but local save succeeded - that's okay
    }

    return NextResponse.json({ saved: true, id: entry.id });
  } catch {
    return NextResponse.json({ error: 'Failed to process feedback' }, { status: 500 });
  }
}

/**
 * DELETE /api/feedback?id=... - Remove feedback
 */
export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id');
  
  if (!id) {
    return NextResponse.json({ error: 'id required' }, { status: 400 });
  }

  const entries = await getFeedbackEntries();
  const filtered = entries.filter(e => e.id !== id);
  
  if (filtered.length === entries.length) {
    return NextResponse.json({ error: 'Feedback not found' }, { status: 404 });
  }

  await saveFeedbackEntries(filtered);
  return NextResponse.json({ deleted: true });
}
