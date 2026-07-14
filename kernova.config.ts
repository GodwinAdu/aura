import { defineConfig } from '@kernova/framework/config';

export default defineConfig({
  name: 'aura',
  model: {
    provider: 'openai',
    model: 'gpt-4o',
  },
  memory: {
    // Use PostgreSQL when DATABASE_URL is set, otherwise SQLite
    provider: 'postgres',
    url: process.env.DATABASE_URL,
    embeddingModel: 'text-embedding-3-small',
    vectorSearch: true,

    // Aura-specific: enable all memory features (personal AI needs these)
    autoRecall: true,      // Inject memories into every prompt
    autoSave: true,        // Auto-detect personal info and save
    contextMessages: 20,   // Include last 20 messages as context
  },
  gateway: {
    openaiCompat: true,
    cors: ['*'],
    rateLimit: { requests: 100, window: '1m' },
  },
  app: {
    framework: 'next',
    port: 3000,
  },
});
