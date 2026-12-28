/**
 * What kernova.config.ts sets up besides the models: how memories are saved, and which backend Aura's
 * tools call.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const originalEnv = { ...process.env };
beforeEach(() => {
  vi.resetModules();
  for (const name of ['OPENAI_API_KEY', 'GEMINI_API_KEY', 'DATABASE_URL', 'KERNOVA_EMBEDDING_PROVIDER', 'KERNOVA_PORT', 'KERNOVA_URL', 'AURA_MODEL_PROVIDER']) delete process.env[name];
});
afterEach(() => { process.env = { ...originalEnv }; });

async function config(env: Record<string, string>) {
  Object.assign(process.env, env);
  return (await import('../kernova.config')).default;
}

describe('saved memories', () => {
  it("never mix another model's vectors with OpenAI's", async () => {
    await config({ GEMINI_API_KEY: 'test-gemini-key-0123456789' });
    expect(process.env.KERNOVA_EMBEDDING_PROVIDER).toBe('none');
  });

  it("keep OpenAI's vectors when there is an OpenAI key", async () => {
    await config({ OPENAI_API_KEY: 'sk-real-openai-key-123', GEMINI_API_KEY: 'test-gemini-key-0123456789' });
    expect(process.env.KERNOVA_EMBEDDING_PROVIDER).toBe('openai');
  });

  it('are saved where they are searched', async () => {
    const { memory } = await config({ DATABASE_URL: 'postgres://localhost/none' });
    expect(memory).toMatchObject({ provider: 'postgres' });
    // Version 2 of Kernova 2.8.0 saves in one table and searches another
    expect((memory as { version?: number }).version).toBeUndefined();
  });
});

describe("the backend Aura's tools call", () => {
  it("is Aura's own, also when another app has port 4555", async () => {
    await config({ KERNOVA_PORT: '4556' });
    expect(process.env.KERNOVA_URL).toBe('http://127.0.0.1:4556');
  });

  it('is the one you set, when you set one', async () => {
    await config({ KERNOVA_PORT: '4556', KERNOVA_URL: 'https://aura.example.com' });
    expect(process.env.KERNOVA_URL).toBe('https://aura.example.com');
  });
});
