/**
 * Background model calls (fact learning, inbox triage): OpenAI first, FreeLLMAPI when OpenAI
 * isn't set up or fails, and the other way round in free mode.
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { chatJson, chatTargets, hasChatModel } from '../lib/llm';

const originalEnv = { ...process.env };
afterEach(() => {
  process.env = { ...originalEnv };
  vi.unstubAllGlobals();
});

const schema = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] };
const reply = (content: string) => Response.json({ choices: [{ message: { content } }] });

function setKeys(keys: Record<string, string | undefined>) {
  for (const name of ['OPENAI_API_KEY', 'FREELLMAPI_API_KEY', 'FREELLMAPI_BASE_URL', 'FREELLMAPI_MODEL', 'AURA_MODEL_PROVIDER']) delete process.env[name];
  Object.assign(process.env, keys);
}

describe('background model calls', () => {
  it('uses FreeLLMAPI when OpenAI fails, showing it the schema it should follow', async () => {
    setKeys({ OPENAI_API_KEY: 'sk-real-openai-key-123', FREELLMAPI_API_KEY: 'freellmapi-0123456789abcdef', FREELLMAPI_BASE_URL: 'http://127.0.0.1:31415/v1/' });
    const calls: Array<{ url: string; body: any }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return url.includes('openai.com') ? new Response('quota exceeded', { status: 429 }) : reply('```json\n{"ok": true}\n```');
    }));

    expect(await chatJson<{ ok: boolean }>({ system: 'Check.', user: 'Is it fine?', schemaName: 'check', schema })).toEqual({ ok: true });
    expect(calls.map(c => c.url)).toEqual(['https://api.openai.com/v1/chat/completions', 'http://127.0.0.1:31415/v1/chat/completions']);
    expect(calls[0].body.response_format).toMatchObject({ type: 'json_schema', json_schema: { name: 'check', strict: true } });
    expect(calls[1].body).toMatchObject({ model: 'auto', response_format: { type: 'json_object' } });
    expect(calls[1].body.messages[0].content).toContain('"required":["ok"]');
  });

  it('tries FreeLLMAPI first in free mode, and needs no OpenAI key', () => {
    setKeys({ OPENAI_API_KEY: 'sk-real-openai-key-123', FREELLMAPI_API_KEY: 'freellmapi-0123456789abcdef', AURA_MODEL_PROVIDER: 'freellmapi' });
    expect(chatTargets({ openaiModel: 'gpt-4o-mini' }).map(t => t.name)).toEqual(['freellmapi', 'openai']);

    setKeys({ FREELLMAPI_API_KEY: 'freellmapi-0123456789abcdef' });
    expect(hasChatModel()).toBe(true);
    setKeys({ OPENAI_API_KEY: 'your-openai-api-key' });
    expect(hasChatModel()).toBe(false);
  });

  it('learns facts with only FreeLLMAPI set up', async () => {
    setKeys({ FREELLMAPI_API_KEY: 'freellmapi-0123456789abcdef' });
    vi.stubGlobal('fetch', vi.fn(async () => reply('{"facts":[{"content":"Runs on Tuesdays","category":"health","replaces":null}]}')));
    const { extractFacts } = await import('../lib/memory-keeper');
    const facts = await extractFacts([{ role: 'user', content: 'I run every Tuesday', threadId: 't', createdAt: '2026-11-28T10:00:00Z' } as never], [], { today: 'Saturday, 2026-11-28' });
    expect(facts.map(f => f.content)).toEqual(['Runs on Tuesdays']);
  });
});
