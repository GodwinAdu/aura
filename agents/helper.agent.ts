import { defineAgent, type ModelMessage } from '@kernova/framework';
import { parseJson } from '../lib/json';
import { NO_MODEL_KEY, hasModelKey } from '../lib/model';

/**
 * Small background jobs that need an answer as JSON (lib/llm.ts): learning facts from chats and
 * sorting the inbox. No tools and no memory of the user.
 */
export default defineAgent({
  name: 'Aura Helper',
  description: 'Answers small background questions with JSON.',
  model: 'aura-small',
  instructions: 'Answer with JSON.',
  timeoutMs: 2 * 60_000,
  handler: async ctx => {
    if (!hasModelKey()) throw new Error(NO_MODEL_KEY);
    const { system, schemaName, schema } = ctx.data as { system?: string; schemaName?: string; schema?: Record<string, unknown> };
    const messages: ModelMessage[] = [
      // Not every free model enforces a schema, so it's shown too
      { role: 'system', content: `${system ?? ''}\n\nAnswer with only JSON matching this JSON Schema:\n${JSON.stringify(schema)}` },
      { role: 'user', content: ctx.input },
    ];
    const ask = async () => (await ctx.model({
      temperature: 0,
      messages,
      responseFormat: { type: 'json_schema', name: schemaName ?? 'answer', schema: schema ?? {} },
    })).content;

    const reply = await ask();
    try {
      parseJson(reply);
      return reply;
    } catch {
      // Weaker models sometimes chat instead: say so, and ask once more
      messages.push({ role: 'assistant', content: reply || '(nothing)' }, { role: 'user', content: 'That was not JSON. Answer again with only the JSON object.' });
      return ask();
    }
  },
});
