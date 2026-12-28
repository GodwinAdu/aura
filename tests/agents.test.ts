/**
 * Aura's Kernova agents and what they keep: private work never reaches public keyless models, a
 * reply that isn't JSON is asked for again, and lookup notes stay with their own turn.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FREE_KEYS, auraModels } from '../lib/model';
import { keyedFreeModels } from '../lib/free-models';
import { fakeEngine } from './fake-kernova';

const savedEnv = { ...process.env };
const cwd = process.cwd();
let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'aura-agents-'));
  mkdirSync(join(dir, 'kernova-data'));
  process.chdir(dir);
});
beforeEach(() => {
  process.env = { ...savedEnv };
  for (const name of ['DATABASE_URL', 'OPENAI_API_KEY', 'FREELLMAPI_API_KEY', 'AURA_MODEL_PROVIDER', ...FREE_KEYS, ...FREE_KEYS.map(k => `${k}S`)]) delete process.env[name];
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
});
afterAll(() => {
  vi.unstubAllGlobals();
  process.env = savedEnv;
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
});

const KEY = 'test-free-key-0123456789';
const OPENAI = 'sk-real-openai-key-123';

/** An agent's context around a fake engine */
const context = (engine: object, data: Record<string, unknown> = {}, input = 'Question') =>
  ({ ...engine, input, data, threadId: 't1', history: [], emit: () => {}, status: () => {}, log: () => {}, signal: new AbortController().signal }) as never;

describe('models for background work', () => {
  it('are only free models Aura has a key for', () => {
    expect(keyedFreeModels({})).toEqual([]);
    const models = keyedFreeModels({ GROQ_API_KEYS: `${KEY},${KEY}2`, GEMINI_API_KEY: KEY, CLOUDFLARE_AI_API_TOKEN: KEY });
    // Cloudflare also needs its account ID
    expect(new Set(models.map(m => m.provider))).toEqual(new Set(['groq', 'gemini']));
    // The second choice is another provider's
    expect(models[0].provider).not.toBe(models[1].provider);
  });

  it('never include the public keyless chain, whatever the main model is', () => {
    const keyed = keyedFreeModels({ GROQ_API_KEY: KEY });
    for (const env of [{ OPENAI_API_KEY: OPENAI }, { FREELLMAPI_API_KEY: KEY, AURA_MODEL_PROVIDER: 'freellmapi' }, { GROQ_API_KEY: KEY }]) {
      const models = auraModels(env, keyed);
      expect(JSON.stringify([models['aura-background'], models['aura-small']])).not.toMatch(/"free(:\w+)?"/);
    }
    expect(auraModels({ OPENAI_API_KEY: OPENAI })['aura-background']).toMatchObject({ provider: 'openai', fallbacks: [] });
  });

  it('are required by the agents themselves, however they were started', async () => {
    const autopilot = (await import('../agents/autopilot.agent')).default;
    const helper = (await import('../agents/helper.agent')).default;
    process.env.OPENAI_API_KEY = OPENAI;
    process.env.AURA_MODEL_PROVIDER = 'free'; // a key it doesn't use doesn't count
    const { engine, requests } = fakeEngine({ content: '{}' });
    for (const agent of [autopilot, helper]) await expect(Promise.resolve().then(() => agent.handler!(context(engine)))).rejects.toThrow('needs a model key');
    expect(requests).toHaveLength(0);
    expect(fetch).not.toHaveBeenCalled(); // the main chat wasn't read either
  });
});

describe('the helper', () => {
  it("asks again when the answer isn't JSON", async () => {
    process.env.GROQ_API_KEY = KEY;
    const helper = (await import('../agents/helper.agent')).default;
    const { engine, requests } = fakeEngine({ content: 'I cannot do that.' }, { content: '{"ok":true}' });
    expect(await helper.handler!(context(engine, { system: 'Check.', schema: { type: 'object' } }))).toBe('{"ok":true}');
    expect(requests).toHaveLength(2);

    const good = fakeEngine({ content: '```json\n{"ok":true}\n```' });
    await helper.handler!(context(good.engine, {}));
    expect(good.requests).toHaveLength(1);
  });
});

describe('lookup notes', () => {
  const tool = (output: string) => [{ name: 'gmail', args: { action: 'inbox' }, output }];

  it('stay with their own turn when two replies are the same', async () => {
    const { saveToolNotes, withNotes } = await import('../lib/brain/history');
    await saveToolNotes('same', 'archive the first', 'Done.', tool('FIRST'));
    await saveToolNotes('same', 'archive the second', 'Done.', tool('SECOND'));
    const turns = await withNotes('same', [
      { role: 'user', content: 'archive the first' }, { role: 'assistant', content: 'Done.' },
      { role: 'user', content: 'archive the second' }, { role: 'assistant', content: 'Done.' },
      { role: 'user', content: 'thanks' }, { role: 'assistant', content: 'Done.' },
    ]);
    expect(turns[1].content).toContain('FIRST');
    expect(turns[3].content).toContain('SECOND');
    expect(turns[5].content).toBe('Done.');
  });

  it("aren't kept when conversations aren't stored", async () => {
    const assistant = (await import('../agents/assistant.agent')).default;
    const { storageGet } = await import('../lib/storage');
    const steps = [{ toolCalls: [{ id: 'c', name: 'calculate', arguments: { expression: '1+1' } }] }, { content: 'Two.' }];
    await assistant.handler!(context(fakeEngine(...steps).engine, { keep: false }, 'What is 1 + 1?'));
    expect(await storageGet('brain_notes:t1')).toBeNull();
    await assistant.handler!(context(fakeEngine(...steps).engine, { keep: true }, 'What is 1 + 1?'));
    expect(await storageGet('brain_notes:t1')).toHaveLength(1);
  });
});
