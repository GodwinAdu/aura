/**
 * Asks one of Aura's agents, on Kernova's agent server (this machine only). The chat pages, WhatsApp
 * and the triggers all come through here, so every run has the same engine and shows in Studio.
 */

const BACKEND = () => process.env.KERNOVA_URL || 'http://127.0.0.1:4555';

export interface AskOptions {
  input: string;
  threadId?: string;
  /** Save the messages in the thread (default: no) */
  store?: boolean;
  /** What the agent's handler gets as `ctx.data` */
  context?: Record<string, unknown>;
  onText?: (piece: string) => void;
  onStatus?: (status: string) => void;
  signal?: AbortSignal;
}

/** The whole reply; text and status arrive as they're written. Throws with the agent's own error */
export async function askAgent(agent: 'assistant' | 'autopilot' | 'helper', options: AskOptions): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${BACKEND()}/agents/${agent}/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.KERNOVA_API_KEY && { Authorization: `Bearer ${process.env.KERNOVA_API_KEY}` }),
      },
      body: JSON.stringify({ input: options.input, threadId: options.threadId, store: options.store === true, context: options.context }),
      signal: options.signal,
    });
  } catch (err) {
    if (options.signal?.aborted) throw err;
    throw new Error("Aura's agents aren't running. Start Aura with `npm run dev`.");
  }
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(body.error || `Aura's agents answered ${res.status}`);
  }

  let reply = '';
  let buffer = '';
  const decoder = new TextDecoder();
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = done ? '' : lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      const event = JSON.parse(data) as { error?: string; status?: string; choices?: Array<{ delta?: { content?: string } }> };
      if (event.error) throw new Error(event.error);
      if (event.status) options.onStatus?.(event.status);
      const piece = event.choices?.[0]?.delta?.content;
      if (piece) {
        reply += piece;
        options.onText?.(piece);
      }
    }
    if (done) return reply;
  }
}
