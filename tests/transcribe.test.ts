/**
 * Speech to text (lib/transcribe.ts): which service hears the recording, and what happens when one can't.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { canTranscribe, transcribeAudio } from '../lib/transcribe';

const originalEnv = { ...process.env };
const KEYS = {
  OPENAI_API_KEY: 'sk-real-openai-key-123',
  GROQ_API_KEY: 'test-groq-key-0123456789',
  FREELLMAPI_API_KEY: 'freellmapi-0123456789abcdef',
};
const recording = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' });

beforeEach(() => {
  for (const name of [...Object.keys(KEYS), 'GROQ_API_KEYS', 'FREELLMAPI_BASE_URL', 'AURA_MODEL_PROVIDER']) delete process.env[name];
});
afterEach(() => {
  process.env = { ...originalEnv };
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Answers each service in turn; returns "host model" of every request made */
function listen(answer: (host: string) => Response) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const { host } = new URL(url);
    asked.push(`${host} ${(init.body as FormData).get('model')}`);
    return answer(host);
  }));
  return asked;
}
const heard = () => Response.json({ text: ' Hello there. ' });
const failed = () => Response.json({ error: { message: 'needs a WAV file' } }, { status: 400 });

describe('speech to text', () => {
  it("uses Groq's free Whisper without OpenAI, before FreeLLMAPI", async () => {
    Object.assign(process.env, { ...KEYS, AURA_MODEL_PROVIDER: 'free' });
    const asked = listen(heard);
    expect((await transcribeAudio(recording)).text).toBe('Hello there.');
    expect(asked).toEqual(['api.groq.com whisper-large-v3-turbo']);
  });

  it('tries the next service when one fails, OpenAI first when it has a key', async () => {
    Object.assign(process.env, KEYS);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const asked = listen(host => (host === 'localhost:31415' ? heard() : failed()));
    expect((await transcribeAudio(recording)).text).toBe('Hello there.');
    expect(asked).toEqual(['api.openai.com whisper-1', 'api.groq.com whisper-large-v3-turbo', 'localhost:31415 auto']);
  });

  it('tries FreeLLMAPI first when Aura is set to use it, with or without an OpenAI key', async () => {
    Object.assign(process.env, { ...KEYS, AURA_MODEL_PROVIDER: 'freellmapi' });
    const asked = listen(heard);
    await transcribeAudio(recording);
    delete process.env.OPENAI_API_KEY;
    await transcribeAudio(recording);
    expect(asked).toEqual(['localhost:31415 auto', 'localhost:31415 auto']);
  });

  it('takes the first of several Groq keys, and says what to add when there are none', async () => {
    process.env.GROQ_API_KEY = 'your-groq-api-key';
    expect(canTranscribe()).toBe(false);
    await expect(transcribeAudio(recording)).rejects.toThrow('GROQ_API_KEY');
    process.env.GROQ_API_KEYS = `${KEYS.GROQ_API_KEY}, second-groq-key-0123456789`;
    expect(canTranscribe()).toBe(true);
  });
});
