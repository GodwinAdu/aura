import { defineConfig } from '@kernova/framework/config';

/**
 * AURA_MODEL_PROVIDER=freellmapi runs Aura's agents on free models through FreeLLMAPI
 * (https://github.com/tashfeenahmed/freellmapi). Anything else, or unset, uses OpenAI.
 */
const useFreeModels = process.env.AURA_MODEL_PROVIDER === 'freellmapi';

const freeModel = {
  provider: 'freellmapi',
  // "auto" lets FreeLLMAPI pick a free model; set FREELLMAPI_MODEL to pin one
  model: process.env.FREELLMAPI_MODEL || 'auto',
  baseUrl: process.env.FREELLMAPI_BASE_URL || 'http://localhost:31415/v1',
  apiKeyEnv: 'FREELLMAPI_API_KEY',
};

const openAIModel = {
  provider: 'openai',
  // A reasoning model: it thinks before answering (effort is set per agent, see lib/model.ts,
  // which has the same default). Kernova sends gpt-5.5's tool calls with reasoning to OpenAI's
  // Responses API, the only API that takes both.
  model: process.env.AURA_OPENAI_MODEL || 'gpt-5.5',
};

const auraModel = useFreeModels ? freeModel : openAIModel;

export default defineConfig({
  name: 'aura',
  model: auraModel,
  // Agents ask for the model named 'aura' (lib/model.ts); this is where that name points
  models: { aura: auraModel },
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
    // Off: Aura saves facts itself with save-note. Kernova's autoSave stored every search-notes
    // query as a "memory", saved each save-note twice, and saved raw messages like "I am tired"
    autoSave: false,
    contextMessages: 20,   // Include last 20 messages as context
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
