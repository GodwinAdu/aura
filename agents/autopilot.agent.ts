import { defineAgent } from '@kernova/framework';
import { AURA_MODEL, auraReasoning } from '../lib/model';
import { AUTONOMOUS_NOTE, PERSONA } from '../lib/brain/persona';
import { toolsForAutonomous } from '../lib/brain/tools';

/**
 * The agent Aura's triggers name. Kernova needs one, but the triggers' work is done by Aura's own
 * agent loop from their gates (lib/aura-trigger.ts, lib/trigger-gates.ts): a gate that opens runs
 * the goal itself and tells Kernova not to. This definition is only reached if something asks
 * Kernova to run `autopilot` directly.
 */
export default defineAgent({
  name: 'Aura Autopilot',
  description: 'Aura reaching out on its own: check-ins through the day, briefings, email triage, calendar prep, background tasks.',
  model: AURA_MODEL,
  reasoning: auraReasoning('background'),
  instructions: `${PERSONA}\n\n${AUTONOMOUS_NOTE}`,
  tools: toolsForAutonomous(),
  memory: { type: 'persistent', ttl: '365d' },
});
