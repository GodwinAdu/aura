import { defineAgent } from '@kernova/framework';

/**
 * Small background jobs that need an answer as JSON (lib/llm.ts): learning facts from chats and
 * sorting the inbox. One model call, no tools and no memory of the user.
 */
export default defineAgent({
  name: 'Aura Helper',
  description: 'Answers small background questions with JSON.',
  model: 'aura-small',
  instructions: 'Answer with JSON.',
  timeoutMs: 2 * 60_000,
  handler: async ctx => {
    const { system, schemaName, schema } = ctx.data as { system?: string; schemaName?: string; schema?: Record<string, unknown> };
    const reply = await ctx.model({
      temperature: 0,
      messages: [
        // Not every free model enforces a schema, so it's shown too
        { role: 'system', content: `${system ?? ''}\n\nAnswer with only JSON matching this JSON Schema:\n${JSON.stringify(schema)}` },
        { role: 'user', content: ctx.input },
      ],
      responseFormat: { type: 'json_schema', name: schemaName ?? 'answer', schema: schema ?? {} },
    });
    return reply.content;
  },
});
