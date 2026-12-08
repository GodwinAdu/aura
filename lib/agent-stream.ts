/**
 * Reads a streamed agent reply (Server-Sent Events) in the browser.
 *
 * Events can arrive split across network chunks, so lines are buffered until complete; reading
 * each chunk on its own dropped any piece of text whose event was cut in half. An error the
 * server sends in the stream ({"error": "..."}) is returned so the chat can show it.
 */

export interface AgentStreamResult {
  /** The whole reply */
  text: string;
  /** The server's error message, when the reply failed */
  error?: string;
}

export async function readAgentStream(
  body: ReadableStream<Uint8Array>,
  onText: (textSoFar: string) => void,
  /** What Aura is doing while a tool runs ("Checking your inbox…"); '' when text resumes */
  onStatus?: (status: string) => void,
): Promise<AgentStreamResult> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let error: string | undefined;

  const handleLine = (line: string) => {
    if (!line.startsWith('data:')) return; // comments and ":ping" heartbeats
    const data = line.slice(line.startsWith('data: ') ? 6 : 5).trim();
    if (!data || data === '[DONE]') return;
    try {
      const parsed = JSON.parse(data);
      if (typeof parsed?.status === 'string') {
        onStatus?.(parsed.status);
        return;
      }
      if (parsed?.error) {
        error = typeof parsed.error === 'string' ? parsed.error : JSON.stringify(parsed.error);
        return;
      }
      const piece = parsed?.choices?.[0]?.delta?.content ?? parsed?.content;
      if (typeof piece === 'string' && piece) {
        onStatus?.('');
        text += piece;
        onText(text);
      }
    } catch {
      // Not JSON: ignore it rather than show raw protocol text
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      lines.forEach(handleLine);
    }
    buffer += decoder.decode();
    if (buffer) handleLine(buffer);
  } finally {
    reader.releaseLock();
  }
  return { text, error };
}

/** What the chat shows when a reply failed */
export function replyErrorMessage(error: string): string {
  return `Sorry, I couldn't answer that just now.\n\n> ${error.replace(/\s+/g, ' ').slice(0, 300)}`;
}
