/**
 * The models Aura thinks with, chosen in one place (kernova.config.ts uses this).
 *
 * - With an OpenAI key: AURA_OPENAI_MODEL (default gpt-5.5), and Kernova's free models when it
 *   fails or runs out of credit.
 * - Without one, or with AURA_MODEL_PROVIDER=free: only free models. Kernova picks the best one your
 *   free keys allow (GROQ_API_KEY, GEMINI_API_KEY, ...) and moves to the next when one runs out.
 * - AURA_MODEL_PROVIDER=freellmapi: a FreeLLMAPI server first, then the free models.
 *
 * AURA_REASONING_EFFORT (none | low | medium | high) sets how hard OpenAI's model thinks before it
 * answers a chat. Background jobs think one level less.
 */

import { isRealValue } from './integrations';

/** The names agents ask for; kernova.config.ts maps them to real models */
export const AURA_MODEL = 'aura';
export const BACKGROUND_MODEL = 'aura-background';

export const DEFAULT_OPENAI_MODEL = 'gpt-5.5';

const EFFORTS = ['none', 'low', 'medium', 'high'] as const;
type Effort = (typeof EFFORTS)[number];

export type Env = Record<string, string | undefined>;

export function modelProvider(env: Env = process.env): 'openai' | 'freellmapi' | 'free' {
  const wanted = env.AURA_MODEL_PROVIDER?.trim().toLowerCase();
  if (wanted === 'freellmapi' && isRealValue(env.FREELLMAPI_API_KEY)) return 'freellmapi';
  if (wanted === 'free' || wanted === 'freellmapi') return 'free';
  return isRealValue(env.OPENAI_API_KEY) ? 'openai' : 'free';
}

export interface ModelChoice {
  provider: string;
  model: string;
}

/**
 * Kernova's model settings: `aura` for chat, `aura-background` for work Aura does on its own, and
 * `aura-small` for quick background jobs. The background ones read email and chats, so behind them
 * are only `keyed` free models (lib/free-models.ts), never the public keyless ones.
 */
export function auraModels(env: Env = process.env, keyed: ModelChoice[] = []) {
  const provider = modelProvider(env);
  if (provider === 'openai') {
    const aura = { provider: 'openai', model: env.AURA_OPENAI_MODEL || DEFAULT_OPENAI_MODEL };
    return {
      aura: { ...aura, fallbacks: ['free'] },
      'aura-background': { ...aura, fallbacks: keyed },
      'aura-small': { provider: 'openai', model: 'gpt-4o-mini', fallbacks: keyed },
    };
  }
  if (provider === 'freellmapi') {
    const server = {
      provider: 'freellmapi',
      model: env.FREELLMAPI_MODEL || 'auto',
      baseUrl: env.FREELLMAPI_BASE_URL || 'http://localhost:31415/v1',
      apiKeyEnv: 'FREELLMAPI_API_KEY',
    };
    return { aura: { ...server, fallbacks: ['free'] }, 'aura-background': { ...server, fallbacks: keyed }, 'aura-small': { ...server, fallbacks: keyed } };
  }
  const [first, ...rest] = keyed;
  // With no key there is no background work at all (hasModelKey), so this model is never asked
  const background = first ? { ...first, fallbacks: rest } : { provider: 'free', model: 'smart' };
  return { aura: { provider: 'free', model: 'smart' }, 'aura-background': background, 'aura-small': background };
}

/** What makes the vectors of saved memories: OpenAI, or nothing ('none' isn't a provider, so Kernova makes none) */
export function embeddingProvider(env: Env = process.env): 'openai' | 'none' {
  return isRealValue(env.OPENAI_API_KEY) ? 'openai' : 'none';
}

/** Keys of the free providers Aura uses */
export const FREE_KEYS = [
  'GROQ_API_KEY', 'GEMINI_API_KEY', 'OPENROUTER_API_KEY', 'CEREBRAS_API_KEY', 'CLOUDFLARE_AI_API_TOKEN', 'COHERE_API_KEY', 'ZAI_API_KEY',
];

/** Kernova also takes several keys of one free provider: GROQ_API_KEYS=key1,key2 */
export function hasKey(env: Env, name: string): boolean {
  return isRealValue(env[name]) || isRealValue(env[`${name}S`]);
}

/** Whether Aura has a model of its own for background work. Without one it doesn't read your chats or inbox in the background */
export function hasModelKey(env: Env = process.env): boolean {
  return modelProvider(env) !== 'free' || FREE_KEYS.some(name => hasKey(env, name));
}

export const NO_MODEL_KEY = 'Working in the background needs a model key (OPENAI_API_KEY, or a free one such as GROQ_API_KEY)';

function chatEffort(): Effort {
  const wanted = process.env.AURA_REASONING_EFFORT?.trim().toLowerCase();
  return (EFFORTS as readonly string[]).includes(wanted ?? '') ? wanted as Effort : 'medium';
}

/** Reasoning settings for OpenAI's model; free models choose for themselves */
export function auraReasoning(kind: 'chat' | 'background' = 'chat'): { effort: Effort } | undefined {
  if (modelProvider() !== 'openai') return undefined;
  const effort = chatEffort();
  if (kind === 'chat') return { effort };
  return { effort: EFFORTS[Math.max(0, EFFORTS.indexOf(effort) - 1)] };
}
