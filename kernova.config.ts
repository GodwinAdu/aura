import { defineConfig } from '@kernova/framework/config';

export default defineConfig({
  name: 'aura',
  model: {
    provider: 'openai',
    model: 'gpt-4o',
  },
  memory: {
    // Memory System v2 — three-layer architecture with scoring
    version: 2,
    provider: 'postgres',
    url: process.env.DATABASE_URL,

    // Embedding for vector search
    embedding: {
      model: 'text-embedding-3-small',
      dimensions: 1536,
    },
    vectorSearch: true,

    // Retrieval scoring weights (tuned for personal AI)
    scoring: {
      similarityWeight: 0.45,   // Semantic relevance is most important
      recencyWeight: 0.25,      // Recent memories get a boost
      frequencyWeight: 0.15,    // Frequently accessed memories are important
      relevanceWeight: 0.15,    // Base importance score
      recencyHalfLife: 336,     // 2 weeks — personal facts stay relevant longer
    },

    // Auto-compaction for long conversations
    compaction: {
      enabled: true,
      threshold: 50,    // Compact after 50 messages
      keepRecent: 10,   // Keep last 10 messages intact
    },

    // Aura-specific: enable all memory features (personal AI needs these)
    autoRecall: true,      // Inject memories into every prompt
    autoSave: true,        // Auto-detect personal info and save
    contextMessages: 20,   // Include last 20 messages as context
    defaultNamespace: 'default',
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
