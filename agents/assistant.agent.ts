import { defineAgent } from '@kernova/framework';
import { AURA_MODEL } from '../lib/model';
import { runAgent } from '../lib/brain/loop';
import { PERSONA } from '../lib/brain/persona';
import { saveToolNotes, withNotes } from '../lib/brain/history';

/**
 * Aura, the one you talk to: web, mobile and WhatsApp all reach this agent.
 *
 * Kernova gives it the conversation, the model (with the free models behind it), live streaming and
 * budgets. The loop in lib/brain decides what each message needs: which tools, memories and skills.
 */
export default defineAgent({
  name: 'Aura',
  description: 'Your personal AI: knows you, remembers, takes care of things, and checks in on your day.',
  model: AURA_MODEL,
  instructions: PERSONA,
  timeoutMs: 4 * 60_000,
  handler: async ctx => {
    const result = await runAgent({
      mode: 'chat',
      input: ctx.input,
      history: await withNotes(ctx.threadId, ctx.history),
      engine: ctx,
      voice: ctx.data.voice === true,
      onText: ctx.emit,
      onStatus: ctx.status,
      signal: ctx.signal,
    });
    const reply = result.text.trim() || "I'm here. Could you say that another way?";
    // Settings → Store conversations off: nothing of the conversation is kept, lookups included
    if (ctx.data.keep !== false && result.tools.length > 0) await saveToolNotes(ctx.threadId, ctx.input, reply, result.tools).catch(() => {});
    return reply;
  },
});
