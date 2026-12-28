import { defineAgent } from '@kernova/framework';
import { AURA_MODEL } from '../lib/model';
import { runAgent } from '../lib/brain/loop';
import { loadHistory } from '../lib/brain/history';
import { AUTONOMOUS_NOTE, PERSONA } from '../lib/brain/persona';

/**
 * Aura on its own: check-ins, briefings, email triage and background tasks (lib/brain/autonomous.ts).
 *
 * It reads the recent main chat, so it continues threads and never repeats itself, and its tools
 * always run as autonomous, so the stricter "on its own" permissions apply however it was started.
 */
export default defineAgent({
  name: 'Aura Autopilot',
  description: 'Aura reaching out on its own: check-ins through the day, briefings, email triage, calendar prep, background tasks.',
  model: AURA_MODEL,
  instructions: `${PERSONA}\n\n${AUTONOMOUS_NOTE}`,
  timeoutMs: 5 * 60_000,
  handler: async ctx => {
    const trigger = String(ctx.data.trigger ?? ctx.trigger ?? 'autopilot');
    const result = await runAgent({
      mode: 'autonomous',
      trigger,
      input: `[${trigger}] ${ctx.input}`,
      history: (await loadHistory('main-chat')).slice(-12),
      extraTools: Array.isArray(ctx.data.tools) ? ctx.data.tools.map(String) : undefined,
      engine: ctx,
      onText: ctx.emit,
      signal: ctx.signal,
    });
    ctx.log(`${trigger} used ${result.tools.map(t => t.name).join(', ') || 'no tools'}`);
    return result.text;
  },
});
