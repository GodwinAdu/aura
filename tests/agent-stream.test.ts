/**
 * The chat's stream reader: text from events split across network chunks, heartbeats skipped,
 * and the server's error message returned so the chat can show it instead of nothing.
 */

import { describe, it, expect } from 'vitest';
import { readAgentStream, replyErrorMessage } from '../lib/agent-stream';

function body(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

const event = (content: string) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;

describe('readAgentStream', () => {
  it('keeps every piece of text when events are cut between chunks', async () => {
    const whole = `:ping\n\n${event('Your 9am ')}${event('moved to 10. ')}${event('Café at 1.')}data: [DONE]\n\n`;
    const seen: string[] = [];
    const result = await readAgentStream(body([whole.slice(0, 20), whole.slice(20, 61), whole.slice(61, 90), whole.slice(90)]), t => seen.push(t));
    expect(result).toEqual({ text: 'Your 9am moved to 10. Café at 1.', error: undefined });
    expect(seen.at(-1)).toBe(result.text);
  });

  it('returns the error the server sends in the stream', async () => {
    const error = 'OpenAI API error (400): Function tools with reasoning_effort are not supported for gpt-5.5';
    const result = await readAgentStream(body([`data: ${JSON.stringify({ error })}\n\ndata: [DONE]\n\n`]), () => {});
    expect(result).toEqual({ text: '', error });
    expect(replyErrorMessage(error)).toContain('Function tools with reasoning_effort');
  });
});
