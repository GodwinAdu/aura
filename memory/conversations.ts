import { defineMemory } from '@kernova/framework';

export default defineMemory({
  name: 'life-memory',
  schema: {
    content: { type: 'text', indexed: true },
    category: { type: 'text', indexed: true },
    userId: { type: 'text', indexed: true, required: true },
    tags: { type: 'json' },
    sentiment: { type: 'text' },
    importance: { type: 'text' }, // low, medium, high, critical
    domain: { type: 'text', indexed: true }, // personal, finance, health, productivity, social, lifestyle, knowledge
  },
  ttl: '365d',
  autoSummarize: true,
});
