/**
 * POST /api/agents/assistant/stream: chat with Aura, the reply streamed as it's written.
 *
 * Runs Aura's own agent loop (lib/brain). This route is the same address the web chat and the
 * mobile app (Kernova's client) already use, and the same event format: `data: {"choices":[{"delta":
 * {"content": "..."}}]}` for text, `data: {"status": "..."}` while a tool runs, `data: {"error": ...}`
 * on failure, `data: [DONE]` at the end. Next serves this file before next.config.ts's rewrite of
 * /api/agents/* to Kernova.
 *
 * Sign-in is checked by proxy.ts, like every API route.
 */

import { chatTurn, threadIdFrom } from '@/lib/brain/chat';

export const runtime = 'nodejs';
export const maxDuration = 300;

/** A whole chat request, tools included, gives up after this */
const TIMEOUT_MS = 4 * 60_000;

export async function POST(req: Request) {
  let body: { input?: unknown; message?: unknown; threadId?: unknown; voice?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Send JSON: {"input": "...", "threadId": "..."}' }, { status: 400 });
  }
  const input = String(body.input ?? body.message ?? '').trim();
  if (!input) return Response.json({ error: 'Missing "input"' }, { status: 400 });
  const threadId = threadIdFrom(body.threadId);

  const encoder = new TextEncoder();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  req.signal.addEventListener('abort', () => controller.abort());

  const stream = new ReadableStream<Uint8Array>({
    async start(out) {
      let open = true;
      const write = (line: string) => {
        if (!open) return;
        try {
          out.enqueue(encoder.encode(line));
        } catch {
          open = false;
        }
      };
      const send = (data: unknown) => write(`data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`);
      // Keeps proxies from closing a quiet connection while tools run
      const heartbeat = setInterval(() => write(':ping\n\n'), 15_000);

      try {
        await chatTurn({
          threadId,
          input,
          signal: controller.signal,
          // The reply will be read aloud (hands-free): written for the ear
          voice: body.voice === true,
          onText: piece => send({ choices: [{ delta: { content: piece } }] }),
          onStatus: status => send({ status }),
        });
        send({ done: true, threadId });
      } catch (err) {
        const message = controller.signal.aborted && !req.signal.aborted
          ? 'That took too long, so I stopped. Try asking for a smaller piece, or ask me to do it in the background.'
          : (err as Error).message;
        if (!req.signal.aborted) console.error('[aura chat]', (err as Error).message);
        send({ error: message });
      } finally {
        clearInterval(heartbeat);
        clearTimeout(timeout);
        send('[DONE]');
        if (open) try { out.close(); } catch { /* already closed */ }
        open = false;
      }
    },
    cancel() {
      controller.abort();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
