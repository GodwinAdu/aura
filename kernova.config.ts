import { defineConfig } from '@kernova/framework/config';

export default defineConfig({
  name: 'aura',
  model: {
    provider: 'openai',
    model: 'gpt-4o',
  },
  memory: {
    provider: process.env.DATABASE_URL ? 'postgres' : 'sqlite',
    url: process.env.DATABASE_URL,
    embeddingModel: 'text-embedding-3-small',
    vectorSearch: true,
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
