/**
 * A trigger whose work Aura's own agent loop does (lib/brain), with the gate deciding when.
 *
 * Kernova still schedules it (checked every minute) and needs an agent name, but the gate runs the
 * goal itself and tells Kernova not to: so trigger runs get the same loop, tools, profile, user
 * time zone and recent chat as a conversation does.
 */

import { defineTrigger } from '@kernova/framework';
import { gate, type GateOptions } from './trigger-gates';

export interface AuraTriggerDefinition {
  name: string;
  description: string;
  /** When Kernova checks the gate (default every minute) */
  event?: string;
  /** When it runs (everything but `trigger` and `run`) */
  gate: Omit<GateOptions, 'trigger' | 'run'>;
  /** What Aura does: text, or a function giving it (null to skip this time) */
  goal: string | (() => Promise<string | null>);
  /** Tools beyond the usual set for runs on its own */
  tools?: string[];
  priority?: 'critical' | 'high' | 'medium' | 'low';
  cooldown?: number;
}

export function auraTrigger(def: AuraTriggerDefinition) {
  return defineTrigger({
    name: def.name,
    description: def.description,
    event: def.event ?? '* * * * *',
    agent: 'autopilot',
    when: gate({ ...def.gate, trigger: def.name, run: { goal: def.goal, tools: def.tools } }),
    goal: typeof def.goal === 'string' ? def.goal : 'Run by Aura\'s agent loop from the trigger gate.',
    priority: def.priority ?? 'medium',
    ...(def.cooldown !== undefined && { cooldown: def.cooldown }),
  });
}
