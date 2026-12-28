/** Stand-ins for Kernova in tests: the engine the loop gets, and the helper agent's answers */

import type { AgentModelReply, AgentModelRequest } from '@kernova/framework';
import type { Engine } from '../lib/brain/model';

type Step = Partial<AgentModelReply> | Error;

/** An engine whose model answers with `steps` in order, streaming each answer word by word. Records what it was asked */
export function fakeEngine(...steps: Step[]) {
  const requests: AgentModelRequest[] = [];
  const used: Array<{ name: string; params: Record<string, unknown> }> = [];
  const engine: Engine = {
    async model(request) {
      // The loop adds to its list of messages as it goes: keep what was sent this time
      requests.push({ ...request, messages: [...request.messages] });
      const step = steps[Math.min(requests.length, steps.length) - 1];
      if (step instanceof Error) throw step;
      const content = step.content ?? '';
      for (const piece of content.match(/\S+\s*|\s+/g) ?? []) request.onText?.(piece);
      return { usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 }, ...step, content };
    },
    async useTool(name, params) {
      used.push({ name, params });
      return { results: [{ title: 'Source', url: 'https://example.org/a' }] };
    },
  };
  return { engine, requests, used };
}

/** What `/agents/<name>/stream` answers: the reply in two pieces, or an error */
export function agentReply(text: string | { error: string }): Response {
  const half = typeof text === 'string' ? Math.ceil(text.length / 2) : 0;
  const events = typeof text === 'string'
    ? [text.slice(0, half), text.slice(half)].map(content => ({ choices: [{ delta: { content } }] }))
    : [text];
  return new Response(`${events.map(e => `data: ${JSON.stringify(e)}\n\n`).join('')}data: [DONE]\n\n`, { headers: { 'Content-Type': 'text/event-stream' } });
}

export const isHelper = (url: unknown) => String(url).endsWith('/agents/helper/stream');
