import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'draft-message',
  description: 'Draft an email, text message, or professional communication. Use when the user asks to write, compose, or draft any message.',
  parameters: {
    type: {
      type: 'string',
      description: 'Message type: "email", "text", "linkedin", "professional", "casual"',
      required: true,
    },
    recipient: {
      type: 'string',
      description: 'Who the message is for (name, role, or relationship)',
      required: true,
    },
    purpose: {
      type: 'string',
      description: 'What the message should accomplish (e.g., "follow up on meeting", "ask for a raise", "birthday wishes")',
      required: true,
    },
    tone: {
      type: 'string',
      description: 'Desired tone: formal, casual, friendly, assertive, apologetic, grateful',
      required: false,
    },
    context: {
      type: 'string',
      description: 'Any additional context (e.g., "we discussed the project timeline last week")',
      required: false,
    },
  },
  execute: async ({ type, recipient, purpose, tone, context }, ctx) => {
    ctx.log(`✉️ Drafting ${type} to ${recipient}: ${purpose}`);

    return {
      drafted: true,
      type,
      recipient,
      purpose,
      tone: tone || 'professional',
      context: context || null,
      message: `Draft created for ${recipient}. The AI will compose the full message based on the purpose and tone.`,
      note: 'The agent will write the actual draft in its response using this context.',
    };
  },
});
