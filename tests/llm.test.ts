/**
 * The models Aura uses (lib/model.ts), and its JSON answers for background work, which come from the
 * helper agent on Kernova (fact learning, inbox triage).
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { chatJson, chatTargets } from '../lib/llm';
import { auraModels, auraReasoning, hasModelKey, modelProvider } from '../lib/model';
import { agentReply, isHelper } from './fake-kernova';

const originalEnv = { ...process.env };
afterEach(() => {
  process.env = { ...originalEnv };
  vi.unstubAllGlobals();
});

const schema = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] };
const question = { system: 'Check.', user: 'Is it fine?', schemaName: 'check', schema };
const OPENAI = 'sk-real-openai-key-123';
const GROQ = 'test-groq-key-0123456789';

function setKeys(keys: Record<string, string | undefined>) {
  for (const name of ['OPENAI_API_KEY', 'FREELLMAPI_API_KEY', 'FREELLMAPI_BASE_URL', 'FREELLMAPI_MODEL', 'AURA_MODEL_PROVIDER', 'AURA_REASONING_EFFORT']) delete process.env[name];
  Object.assign(process.env, keys);
}

describe('which models Aura uses', () => {
  it('is OpenAI with the free models behind it, when there is an OpenAI key', () => {
    const models = auraModels({ OPENAI_API_KEY: OPENAI });
    expect(models.aura).toMatchObject({ provider: 'openai', model: 'gpt-5.5', fallbacks: ['free'] });
  });

  it('is only free models without one, or when asked for', () => {
    const free = { provider: 'free', model: 'smart' };
    expect(auraModels({ GROQ_API_KEY: GROQ }).aura).toEqual(free);
    expect(auraModels({ OPENAI_API_KEY: 'your-openai-api-key' }).aura).toEqual(free);
    expect(auraModels({ OPENAI_API_KEY: OPENAI, AURA_MODEL_PROVIDER: 'free' }).aura).toEqual(free);
    expect(modelProvider({ OPENAI_API_KEY: OPENAI, AURA_MODEL_PROVIDER: 'freellmapi' })).toBe('free');
  });

  it('reads chats and email in the background only with a real key', () => {
    expect(hasModelKey({ GROQ_API_KEY: GROQ })).toBe(true);
    expect(hasModelKey({ GROQ_API_KEYS: `${GROQ},${GROQ}2` })).toBe(true);
    expect(hasModelKey({ OPENAI_API_KEY: 'your-openai-api-key' })).toBe(false);
    expect(hasModelKey({})).toBe(false);
  });

  it('sets reasoning for OpenAI only', () => {
    setKeys({ OPENAI_API_KEY: OPENAI, AURA_REASONING_EFFORT: 'high' });
    expect([auraReasoning(), auraReasoning('background')]).toEqual([{ effort: 'high' }, { effort: 'medium' }]);
    setKeys({ AURA_MODEL_PROVIDER: 'free' });
    expect(auraReasoning()).toBeUndefined();
  });
});

describe('background answers as JSON', () => {
  it('asks the helper agent, showing it the schema, and saves nothing in a thread', async () => {
    let body: any;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      expect(isHelper(url)).toBe(true);
      body = JSON.parse(String(init.body));
      return agentReply('```json\n{"ok": true}\n```');
    }));
    expect(await chatJson<{ ok: boolean }>(question)).toEqual({ ok: true });
    expect(body).toMatchObject({ input: 'Is it fine?', store: false, context: { system: 'Check.', schemaName: 'check', schema } });
  });

  it('finds the JSON in a chatty answer, and says so when there is none', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => agentReply('Sure! {"ok": false} Hope that helps.')));
    expect(await chatJson(question)).toEqual({ ok: false });
    vi.stubGlobal('fetch', vi.fn(async () => agentReply('I cannot do that.')));
    await expect(chatJson(question)).rejects.toThrow('did not answer with JSON');
  });

  it('passes on why the model refused', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => agentReply({ error: 'You have no credits remaining.' })));
    await expect(chatJson(question)).rejects.toThrow('You have no credits remaining.');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed'); }));
    await expect(chatJson(question)).rejects.toThrow("Aura's agents aren't running");
  });
});

describe('runs with nobody waiting', () => {
  it('never use the public keyless models', async () => {
    const { runAutonomous } = await import('../lib/brain/autonomous');
    const fetchMock = vi.fn(async (_url: string) => agentReply('Nothing to send'));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    for (const name of Object.keys(process.env)) if (/_API_KEYS?$|_API_TOKENS?$/.test(name)) delete process.env[name];
    process.env.DATABASE_URL = '';
    await expect(runAutonomous({ name: 'email-monitor', goal: 'Read the new email' })).rejects.toThrow('needs a model key');
    expect(fetchMock).not.toHaveBeenCalled();

    process.env.GROQ_API_KEY = GROQ;
    expect(await runAutonomous({ name: 'email-monitor', goal: 'Read the new email' })).toEqual({ text: 'Nothing to send' });
    expect(String(fetchMock.mock.calls[0][0])).toContain('/agents/autopilot/stream');
  });
});

describe('voice services', () => {
  it('tries FreeLLMAPI first when Aura is set to use it', () => {
    setKeys({ OPENAI_API_KEY: OPENAI, FREELLMAPI_API_KEY: 'freellmapi-0123456789abcdef', AURA_MODEL_PROVIDER: 'freellmapi' });
    expect(chatTargets({ openaiModel: 'gpt-4o-mini' }).map(t => t.name)).toEqual(['freellmapi', 'openai']);
  });

  it('leaves OpenAI out when Aura is free only, even with an OpenAI key', () => {
    setKeys({ OPENAI_API_KEY: OPENAI, FREELLMAPI_API_KEY: 'freellmapi-0123456789abcdef', AURA_MODEL_PROVIDER: 'free' });
    expect(chatTargets({ openaiModel: 'tts' }).map(t => t.name)).toEqual(['freellmapi']);
  });
});
