import { defineAgent } from '@kernova/framework';
import { AURA_MODEL, auraReasoning } from '../lib/model';
import { PERSONA } from '../lib/brain/persona';
import { CORE_TOOLS } from '../lib/brain/tools';
import { availableTools } from '../lib/integrations';

/**
 * Aura in Kernova's agent registry.
 *
 * The chat (web and mobile) doesn't run here any more: /api/agents/assistant and its /stream route
 * are served by Aura's own agent loop (lib/brain), which streams tool use, keeps real conversation
 * turns, the user's profile, rules and day, and loads tools as needed. This definition stays so
 * Kernova's other entry points (the OpenAI-compatible /v1 API, the dashboard) still reach the same
 * Aura, with the same personality and the core tools.
 */
export default defineAgent({
  name: 'Aura',
  description: 'Your personal AI: knows you, remembers, takes care of things, and checks in on your day.',
  model: AURA_MODEL,
  reasoning: auraReasoning('chat'),
  instructions: PERSONA,
  tools: availableTools(CORE_TOOLS),
  loop: { enabled: true, maxIterations: 10, timeout: 120000, completionThreshold: 0.7, streamSteps: true },
  memory: { type: 'persistent', ttl: '365d' },
});
