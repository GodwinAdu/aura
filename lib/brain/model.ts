/**
 * One step of Aura's agent loop on a model: stream the text, collect the tool calls.
 *
 * OpenAI runs on the Responses API (the only OpenAI API where gpt-5.4+ can reason while using
 * tools), with reasoning carried between steps. FreeLLMAPI (free models) runs on Chat Completions.
 * The order follows lib/llm.ts: OpenAI first, then FreeLLMAPI; reversed with
 * AURA_MODEL_PROVIDER=freellmapi. A session that fails before saying anything moves to the next one.
 */

import { chatTargets, type ChatTarget } from '../llm';
import { DEFAULT_OPENAI_MODEL } from '../model';
import type { ToolSpec } from './tools';

export interface Turn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ToolCall {
  id: string;
  name: string;
  /** Parsed arguments ({} when the model sent invalid JSON; `argumentsError` says so) */
  args: Record<string, unknown>;
  argumentsError?: string;
}

export interface StepResult {
  text: string;
  calls: ToolCall[];
  usage?: { input: number; output: number };
}

export interface ModelSession {
  readonly provider: string;
  step(tools: ToolSpec[], onText: (piece: string) => void, signal?: AbortSignal): Promise<StepResult>;
  addToolResults(results: Array<{ call: ToolCall; output: string }>): void;
}

export type Effort = 'none' | 'low' | 'medium' | 'high';

export interface SessionOptions {
  system: string;
  turns: Turn[];
  effort?: Effort;
}

/** Lines of a Server-Sent Events body, as parsed JSON `data:` payloads */
async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<any> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        try { yield JSON.parse(data); } catch { /* skip partial or non-JSON lines */ }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function parseArgs(raw: string): { args: Record<string, unknown>; error?: string } {
  if (!raw?.trim()) return { args: {} };
  try {
    const parsed = JSON.parse(raw);
    return { args: parsed && typeof parsed === 'object' ? parsed : {} };
  } catch {
    return { args: {}, error: 'The arguments were not valid JSON; send them again.' };
  }
}

async function failure(res: Response, label: string): Promise<Error> {
  let detail = '';
  try {
    const body = await res.json() as { error?: { message?: string } };
    detail = body?.error?.message ? `: ${body.error.message}` : '';
  } catch { /* no JSON body */ }
  return new Error(`${label} answered ${res.status}${detail}`);
}

/** OpenAI Responses API, stateless (store: false), reasoning passed back as encrypted content */
class OpenAIResponsesSession implements ModelSession {
  readonly provider = 'openai';
  private input: any[];

  constructor(private target: ChatTarget, private options: SessionOptions) {
    this.input = options.turns.map(t => ({ role: t.role, content: t.content }));
  }

  async step(tools: ToolSpec[], onText: (piece: string) => void, signal?: AbortSignal): Promise<StepResult> {
    const res = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.target.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.target.model,
        instructions: this.options.system,
        input: this.input,
        tools: tools.map(t => ({ type: 'function', name: t.name, description: t.description, parameters: t.parameters, strict: false })),
        ...(this.options.effort && { reasoning: { effort: this.options.effort } }),
        store: false,
        include: ['reasoning.encrypted_content'],
        stream: true,
      }),
      signal,
    });
    if (!res.ok || !res.body) throw await failure(res, 'OpenAI');

    let text = '';
    const output: any[] = [];
    let usage: StepResult['usage'];
    for await (const event of sseData(res.body)) {
      if (event.type === 'response.output_text.delta' && event.delta) {
        text += event.delta;
        onText(event.delta);
      } else if (event.type === 'response.output_item.done' && event.item) {
        output.push(event.item);
      } else if (event.type === 'response.completed') {
        const u = event.response?.usage;
        if (u) usage = { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0 };
      } else if (event.type === 'response.failed' || event.type === 'error') {
        // The reason is under error (newer streams), response.error, or message
        throw new Error(`OpenAI: ${event.error?.message ?? event.response?.error?.message ?? event.message ?? 'the response failed'}`);
      }
    }

    // Everything the model produced goes back in next time (reasoning included), as the API expects
    for (const item of output) {
      if (item.type === 'reasoning' || item.type === 'function_call') this.input.push(item);
      else if (item.type === 'message') {
        const said = (item.content ?? []).map((c: any) => c.text ?? '').join('');
        if (said) this.input.push({ role: 'assistant', content: said });
      }
    }
    const calls = output.filter(i => i.type === 'function_call').map((i): ToolCall => {
      const { args, error } = parseArgs(i.arguments);
      return { id: i.call_id, name: i.name, args, ...(error && { argumentsError: error }) };
    });
    return { text, calls, usage };
  }

  addToolResults(results: Array<{ call: ToolCall; output: string }>): void {
    for (const r of results) this.input.push({ type: 'function_call_output', call_id: r.call.id, output: r.output });
  }
}

/** Chat Completions (FreeLLMAPI and other OpenAI-compatible servers) */
class ChatCompletionsSession implements ModelSession {
  readonly provider: string;
  private messages: any[];

  constructor(private target: ChatTarget, options: SessionOptions) {
    this.provider = target.name;
    this.messages = [{ role: 'system', content: options.system }, ...options.turns.map(t => ({ role: t.role, content: t.content }))];
  }

  async step(tools: ToolSpec[], onText: (piece: string) => void, signal?: AbortSignal): Promise<StepResult> {
    const res = await fetch(this.target.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.target.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.target.model,
        messages: this.messages,
        ...(tools.length > 0 && { tools: tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })) }),
        stream: true,
      }),
      signal,
    });
    if (!res.ok || !res.body) throw await failure(res, this.target.name === 'freellmapi' ? 'FreeLLMAPI' : this.target.name);

    let text = '';
    const pending = new Map<number, { id: string; name: string; arguments: string }>();
    for await (const chunk of sseData(res.body)) {
      const delta = chunk.choices?.[0]?.delta;
      if (!delta) continue;
      if (typeof delta.content === 'string' && delta.content) {
        text += delta.content;
        onText(delta.content);
      }
      for (const tc of delta.tool_calls ?? []) {
        const index = tc.index ?? 0;
        const current = pending.get(index) ?? { id: '', name: '', arguments: '' };
        if (tc.id) current.id = tc.id;
        if (tc.function?.name) current.name += tc.function.name;
        if (tc.function?.arguments) current.arguments += tc.function.arguments;
        pending.set(index, current);
      }
    }
    const raw = [...pending.values()].filter(c => c.name).map((c, i) => ({ ...c, id: c.id || `call_${Date.now()}_${i}` }));
    this.messages.push({
      role: 'assistant',
      content: text || null,
      ...(raw.length > 0 && { tool_calls: raw.map(c => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.arguments || '{}' } })) }),
    });
    const calls = raw.map((c): ToolCall => {
      const { args, error } = parseArgs(c.arguments);
      return { id: c.id, name: c.name, args, ...(error && { argumentsError: error }) };
    });
    return { text, calls };
  }

  addToolResults(results: Array<{ call: ToolCall; output: string }>): void {
    for (const r of results) this.messages.push({ role: 'tool', tool_call_id: r.call.id, content: r.output });
  }
}

/** The model sessions to try, in order */
export function createSessions(options: SessionOptions): ModelSession[] {
  const model = process.env.AURA_OPENAI_MODEL || DEFAULT_OPENAI_MODEL;
  return chatTargets({ openaiModel: model }).map(target =>
    target.name === 'openai'
      ? new OpenAIResponsesSession(target, options)
      : new ChatCompletionsSession(target, { ...options, effort: undefined }));
}
