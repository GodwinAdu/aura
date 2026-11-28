/**
 * Model calls for Aura's background work (learning facts from chats, sorting the inbox): a JSON
 * answer from the first model that gives one.
 *
 * Order: OpenAI (when OPENAI_API_KEY is real), then FreeLLMAPI (when FREELLMAPI_API_KEY is set);
 * with AURA_MODEL_PROVIDER=freellmapi, FreeLLMAPI first. So these features keep working without
 * an OpenAI key, and when OpenAI is down or out of quota.
 */

import { isRealValue } from './integrations';

export interface ChatTarget {
  name: 'openai' | 'freellmapi';
  url: string;
  key: string;
  model: string;
}

/** The models background work can use, in the order to try them */
export function chatTargets(options: { openaiModel: string; openaiKey?: string; env?: NodeJS.ProcessEnv } = { openaiModel: 'gpt-4o-mini' }): ChatTarget[] {
  const env = options.env ?? process.env;
  const targets: ChatTarget[] = [];
  const openaiKey = options.openaiKey ?? env.OPENAI_API_KEY;
  if (isRealValue(openaiKey)) {
    targets.push({ name: 'openai', url: 'https://api.openai.com/v1/chat/completions', key: openaiKey!, model: options.openaiModel });
  }
  if (isRealValue(env.FREELLMAPI_API_KEY)) {
    const base = (env.FREELLMAPI_BASE_URL || 'http://localhost:31415/v1').replace(/\/+$/, '');
    targets.push({ name: 'freellmapi', url: `${base}/chat/completions`, key: env.FREELLMAPI_API_KEY!, model: env.FREELLMAPI_MODEL || 'auto' });
  }
  return env.AURA_MODEL_PROVIDER === 'freellmapi' ? targets.reverse() : targets;
}

/** Whether any model is set up for background work */
export function hasChatModel(env: NodeJS.ProcessEnv = process.env): boolean {
  return chatTargets({ openaiModel: 'gpt-4o-mini', env }).length > 0;
}

export interface ChatJsonOptions {
  system: string;
  user: string;
  /** Name and JSON Schema of the answer (OpenAI enforces it; other models are shown it) */
  schemaName: string;
  schema: Record<string, unknown>;
  /** OpenAI model (default gpt-4o-mini) */
  openaiModel?: string;
  /** OpenAI key to use instead of OPENAI_API_KEY */
  openaiKey?: string;
  timeoutMs?: number;
}

/** A JSON answer that matches `schema`, from the first model that gives one */
export async function chatJson<T>(options: ChatJsonOptions): Promise<T> {
  const targets = chatTargets({ openaiModel: options.openaiModel ?? 'gpt-4o-mini', openaiKey: options.openaiKey });
  if (targets.length === 0) throw new Error('No AI model is set up (OPENAI_API_KEY or FREELLMAPI_API_KEY)');

  let lastError: Error | undefined;
  for (const target of targets) {
    try {
      return await askFor<T>(target, options);
    } catch (err) {
      lastError = err as Error;
    }
  }
  throw lastError ?? new Error('No model answered');
}

async function askFor<T>(target: ChatTarget, options: ChatJsonOptions): Promise<T> {
  const strict = target.name === 'openai';
  const res = await fetch(target.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${target.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: target.model,
      temperature: 0,
      messages: [
        // Free models may not enforce a schema, so they're shown it
        { role: 'system', content: strict ? options.system : `${options.system}\n\nAnswer with only JSON matching this JSON Schema:\n${JSON.stringify(options.schema)}` },
        { role: 'user', content: options.user },
      ],
      response_format: strict
        ? { type: 'json_schema', json_schema: { name: options.schemaName, strict: true, schema: options.schema } }
        : { type: 'json_object' },
    }),
    signal: AbortSignal.timeout(options.timeoutMs ?? 60_000),
  });
  if (!res.ok) throw new Error(`${target.name === 'openai' ? 'OpenAI' : 'FreeLLMAPI'} answered ${res.status}`);
  const data = await res.json() as { choices?: Array<{ message?: { content?: string } }> };
  return parseJson<T>(data.choices?.[0]?.message?.content ?? '');
}

/** Parses JSON, tolerating a code fence or text around the object */
function parseJson<T>(text: string): T {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)?.[1] ?? trimmed;
  try {
    return JSON.parse(fenced) as T;
  } catch {
    const start = fenced.indexOf('{');
    const end = fenced.lastIndexOf('}');
    if (start !== -1 && end > start) return JSON.parse(fenced.slice(start, end + 1)) as T;
    throw new Error('The model did not answer with JSON');
  }
}
