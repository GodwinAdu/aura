/**
 * POST /api/agents/assistant: chat with Aura, the whole reply at once ({ content, threadId }).
 * Same agent loop as the streaming route; used for the first greeting and by clients that can't stream.
 */

import { chatTurn, threadIdFrom } from '@/lib/brain/chat';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(req: Request) {
  let body: { input?: unknown; message?: unknown; threadId?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Send JSON: {"input": "...", "threadId": "..."}' }, { status: 400 });
  }
  const input = String(body.input ?? body.message ?? '').trim();
  if (!input) return Response.json({ error: 'Missing "input"' }, { status: 400 });
  const threadId = threadIdFrom(body.threadId);
  const started = Date.now();
  try {
    const result = await chatTurn({ threadId, input, signal: AbortSignal.any([req.signal, AbortSignal.timeout(4 * 60_000)]) });
    return Response.json({
      content: result.reply,
      threadId,
      metadata: { durationMs: Date.now() - started, tools: result.tools.map(t => t.name), provider: result.provider },
    });
  } catch (err) {
    console.error('[aura chat]', (err as Error).message);
    return Response.json({ error: (err as Error).message }, { status: 502 });
  }
}
