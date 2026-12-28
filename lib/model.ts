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

/** The name agents ask for; kernova.config.ts maps it to a real model */
export const AURA_MODEL = 'aura';

export const DEFAULT_OPENAI_MODEL = 'gpt-5.5';

const EFFORTS = ['none', 'low', 'medium', 'high'] as const;
type Effort = (typeof EFFORTS)[number];

type Env = Record<string, string | undefined>;

export function modelProvider(env: Env = process.env): 'openai' | 'freellmapi' | 'free' {
  const wanted = env.AURA_MODEL_PROVIDER?.trim().toLowerCase();
  if (wanted === 'freellmapi' && isRealValue(env.FREELLMAPI_API_KEY)) return 'freellmapi';
  if (wanted === 'free' || wanted === 'freellmapi') return 'free';
  return isRealValue(env.OPENAI_API_KEY) ? 'openai' : 'free';
}

/** Kernova's model settings: `aura` for thinking, `aura-small` for quick background jobs */
export function auraModels(env: Env = process.env) {
  const provider = modelProvider(env);
  if (provider === 'openai') {
    return {
      aura: { provider: 'openai', model: env.AURA_OPENAI_MODEL || DEFAULT_OPENAI_MODEL, fallbacks: ['free'] },
      'aura-small': { provider: 'openai', model: 'gpt-4o-mini', fallbacks: ['free:fast'] },
    };
  }
  if (provider === 'freellmapi') {
    const server = {
      provider: 'freellmapi',
      model: env.FREELLMAPI_MODEL || 'auto',
      baseUrl: env.FREELLMAPI_BASE_URL || 'http://localhost:31415/v1',
      apiKeyEnv: 'FREELLMAPI_API_KEY',
      fallbacks: ['free'],
    };
    return { aura: server, 'aura-small': server };
  }
  return { aura: { provider: 'free', model: 'smart' }, 'aura-small': { provider: 'free', model: 'fast' } };
}

/** Keys that give a model for background work. Without one Aura doesn't read your chats or inbox in the background */
const MODEL_KEYS = [
  'OPENAI_API_KEY', 'FREELLMAPI_API_KEY', 'GROQ_API_KEY', 'GEMINI_API_KEY', 'OPENROUTER_API_KEY', 'CEREBRAS_API_KEY',
  'CLOUDFLARE_AI_API_TOKEN', 'COHERE_API_KEY', 'ZAI_API_KEY', 'SAMBANOVA_API_KEY',
];

/** Kernova also takes several keys of one provider: GROQ_API_KEYS=key1,key2 */
export function hasModelKey(env: Env = process.env): boolean {
  return MODEL_KEYS.some(name => isRealValue(env[name]) || isRealValue(env[`${name}S`]));
}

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
