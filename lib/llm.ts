/**
 * Model calls for Aura's background work (learning facts from chats, sorting the inbox): a JSON
 * answer from the helper agent (agents/helper.agent.ts), on the model kernova.config.ts calls
 * 'aura-small', with the free models behind it.
 *
 * chatTargets() is for voice only (lib/speech.ts, lib/transcribe.ts): which services can speak and listen.
 */

import { askAgent } from './brain/client';
import { isRealValue } from './integrations';

export interface ChatTarget {
  name: 'openai' | 'freellmapi';
  url: string;
  key: string;
  model: string;
}

/** The voice services set up, in the order to try them */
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

export interface ChatJsonOptions {
  system: string;
  user: string;
  /** Name and JSON Schema of the answer */
  schemaName: string;
  schema: Record<string, unknown>;
  timeoutMs?: number;
}

/** A JSON answer that matches `schema` */
export async function chatJson<T>(options: ChatJsonOptions): Promise<T> {
  return parseJson<T>(await askAgent('helper', {
    input: options.user,
    context: { system: options.system, schemaName: options.schemaName, schema: options.schema },
    signal: AbortSignal.timeout(options.timeoutMs ?? 90_000),
  }));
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
