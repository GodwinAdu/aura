/**
 * The model Aura's agents run on, chosen in one place.
 *
 * Agents ask for the named model AURA_MODEL ('aura'); kernova.config.ts maps that name to a real
 * provider and model:
 *   - default: OpenAI's AURA_OPENAI_MODEL (default gpt-5.5), a reasoning model
 *   - AURA_MODEL_PROVIDER=freellmapi: free models through FreeLLMAPI
 *
 * AURA_REASONING_EFFORT (none | low | medium | high) sets how hard chat agents think before they
 * answer. Higher is smarter but slower and costs more; background jobs think one level less.
 *
 * gpt-5.4 and later can only reason while using tools on OpenAI's Responses API; Kernova 2.1
 * sends those requests there by itself.
 */

export const AURA_MODEL = 'aura';

/** The OpenAI model when AURA_OPENAI_MODEL isn't set (kernova.config.ts uses the same default) */
export const DEFAULT_OPENAI_MODEL = 'gpt-5.5';

const EFFORTS = ['none', 'low', 'medium', 'high'] as const;
type Effort = (typeof EFFORTS)[number];

export function usesFreeModels(): boolean {
  return process.env.AURA_MODEL_PROVIDER === 'freellmapi';
}

function chatEffort(): Effort {
  const wanted = process.env.AURA_REASONING_EFFORT?.trim().toLowerCase();
  return (EFFORTS as readonly string[]).includes(wanted ?? '') ? wanted as Effort : 'medium';
}

/**
 * Reasoning settings for an agent. Chat agents use AURA_REASONING_EFFORT; `background` agents
 * (scheduled jobs nobody waits on) use one level less, to save time and cost.
 * Free models get none: not every free provider accepts reasoning settings.
 */
export function auraReasoning(kind: 'chat' | 'background' = 'chat'): { effort: Effort } | undefined {
  if (usesFreeModels()) return undefined;
  const effort = chatEffort();
  if (kind === 'chat') return { effort };
  return { effort: EFFORTS[Math.max(0, EFFORTS.indexOf(effort) - 1)] };
}
