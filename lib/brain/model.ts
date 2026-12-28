/**
 * How the agent loop reaches a model: through Kernova (an agent's `ctx.model`), which picks the
 * provider (kernova.config.ts), falls back to the free models, retries, counts tokens in budgets
 * and shows every call in Studio. The loop only knows this shape, so tests can give it a fake one.
 */

import type { AgentContext } from '@kernova/framework';

export interface Turn {
  role: 'user' | 'assistant';
  content: string;
}

/** What the loop needs from Kernova: `ctx` of an agent's handler has all of it */
export type Engine = Pick<AgentContext, 'model' | 'useTool'>;
