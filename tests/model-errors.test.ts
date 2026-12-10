/**
 * When OpenAI refuses mid-stream (no credits left, for one), the real reason reaches the user
 * instead of "the response failed".
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { createSessions } from '../lib/brain/model';

const ENV_KEYS = ['OPENAI_API_KEY', 'FREELLMAPI_API_KEY', 'AURA_MODEL_PROVIDER'];
const savedEnv = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]));

afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

const sse = (...events: object[]) => new Response(events.map(e => `data: ${JSON.stringify(e)}\n\n`).join(''), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });

describe('OpenAI stream errors', () => {
  it('passes on the reason from the error event', async () => {
    delete process.env.FREELLMAPI_API_KEY;
    process.env.OPENAI_API_KEY = 'sk-test-0123456789';
    process.env.AURA_MODEL_PROVIDER = 'openai';
    vi.stubGlobal('fetch', vi.fn(async () => sse(
      { type: 'response.in_progress' },
      { type: 'error', error: { message: 'You have no credits remaining.', code: 'credit_balance_exhausted' } },
    )));
    const [session] = createSessions({ system: 'test', turns: [{ role: 'user', content: 'hi' }] });
    await expect(session.step([], () => {})).rejects.toThrow('OpenAI: You have no credits remaining.');
  });
});
