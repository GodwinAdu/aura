import { defineConfig } from '@kernova/framework/config';
import { keyedFreeModels } from './lib/free-models';
import { auraModels, embeddingProvider } from './lib/model';

// OpenAI when it has a key, with Kernova's free models behind it, or free models only (lib/model.ts)
const models = auraModels(process.env, keyedFreeModels());

// The memories already saved have OpenAI's vectors, and another model's can't be mixed with them. Without
// an OpenAI key Kernova would pick Gemini's, which don't even fit the table, so memories get no vectors:
// Aura reads them all anyway (lib/brain/profile.ts) and searches them by their words
process.env.KERNOVA_EMBEDDING_PROVIDER ||= embeddingProvider(process.env);

// Aura's tools call Aura's own backend. When another app has port 4555, Kernova moves Aura to the next
// one; without this the tools would still call 4555, and save your notes in that other app
if (process.env.KERNOVA_PORT) process.env.KERNOVA_URL ||= `http://127.0.0.1:${process.env.KERNOVA_PORT}`;

export default defineConfig({
  name: 'aura',
  model: models.aura,
  // The names agents ask for
  models,
  memory: {
    // Don't set `version: 2` here: Kernova 2.8.0 then saves memories in one table (kernova_memories) and
    // searches another (agent_memories), so nothing new is ever found
    // Without a database, everything stays in files in kernova-data/: enough to try Aura
    ...(process.env.DATABASE_URL ? { provider: 'postgres' as const, url: process.env.DATABASE_URL } : { provider: 'sqlite' as const }),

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
