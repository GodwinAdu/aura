import { defineConfig } from '@kernova/framework/config';
import { keyedFreeModels } from './lib/free-models';
import { auraModels } from './lib/model';

// OpenAI when it has a key, with Kernova's free models behind it, or free models only (lib/model.ts)
const models = auraModels(process.env, keyedFreeModels());

export default defineConfig({
  name: 'aura',
  model: models.aura,
  // The names agents ask for
  models,
  memory: {
    // Memory System v2 — three-layer architecture with scoring
    version: 2,
    // Without a database, everything stays in files in kernova-data/: enough to try Aura
    ...(process.env.DATABASE_URL ? { provider: 'postgres' as const, url: process.env.DATABASE_URL } : { provider: 'sqlite' as const }),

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
    // Off: Aura puts what it knows about you in front of the model itself (lib/brain/profile.ts)
    autoRecall: false,
    // Off: Aura saves facts itself with save-note. Kernova's autoSave stored every search-notes
    // query as a "memory", saved each save-note twice, and saved raw messages like "I am tired"
    autoSave: false,
    contextMessages: 30,   // The conversation each reply sees
    defaultNamespace: 'default',
  },
  gateway: {
    openaiCompat: true,
    cors: ['*'],
    rateLimit: { requests: 100, window: '1m' },
    websocket: true, // Enable real-time WebSocket alongside HTTP
  },
  app: {
    framework: 'next',
    port: 3000,
  },
});
