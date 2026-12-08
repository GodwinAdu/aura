/**
 * Aura's voice: what gets read aloud (no Markdown, card markers, links or emoji), and /api/speak
 * (OpenAI text to speech, a classic-model retry, 501 without OpenAI so the browser speaks instead).
 */

import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { speechText, MAX_SPOKEN } from '../lib/speech-text';
import { POST } from '../app/api/speak/route';

const ENV_KEYS = ['OPENAI_API_KEY', 'AURA_TTS_MODEL', 'FREELLMAPI_API_KEY', 'FREELLMAPI_BASE_URL', 'AURA_MODEL_PROVIDER'];
const savedEnv = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]));

afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

beforeEach(() => {
  for (const k of ENV_KEYS) delete process.env[k];
});

const request = (text: string) => new NextRequest('http://aura.test/api/speak', { method: 'POST', body: JSON.stringify({ text }) });

describe('speechText', () => {
  it('reads like speech', () => {
    expect(speechText('## Today 🌞\n**Gym** at 6, then *rest*.\n- Call [Ama](https://x.test)\n\n[[draft:abc123]]'))
      .toBe('Today\nGym at 6, then rest.\nCall Ama');
  });

  it('leaves out code and bare links, keeps names with underscores', () => {
    expect(speechText('Run `npm test`:\n```\nnpm test\n```\nSee https://x.test/a for my_file_name'))
      .toBe('Run npm test:\n(code left out)\nSee a link for my_file_name');
  });

  it('caps very long replies', () => {
    expect(speechText('word '.repeat(2000)).length).toBeLessThanOrEqual(MAX_SPOKEN);
  });
});

describe('/api/speak', () => {
  it('asks the browser to speak when no voice service is set up', async () => {
    expect((await POST(request('Hello'))).status).toBe(501);
  });

  it("uses FreeLLMAPI's free voices (WAV) when OpenAI isn't set up", async () => {
    process.env.FREELLMAPI_API_KEY = 'freellmapi-test-0123456789';
    process.env.FREELLMAPI_BASE_URL = 'http://127.0.0.1:31415/v1';
    const fetchMock = vi.fn(async () => new Response(new Uint8Array([82, 73, 70, 70]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await POST(request('Good evening'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/wav');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:31415/v1/audio/speech');
    expect(JSON.parse(String(init.body))).toMatchObject({ model: 'auto', response_format: 'wav', input: 'Good evening' });
  });

  it('tries FreeLLMAPI first when it is the main provider, then OpenAI', async () => {
    process.env.OPENAI_API_KEY = 'sk-test-0123456789';
    process.env.FREELLMAPI_API_KEY = 'freellmapi-test-0123456789';
    process.env.AURA_MODEL_PROVIDER = 'freellmapi';
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'rate limited' } }), { status: 429 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await POST(request('Hi'));
    expect(res.status).toBe(200);
    expect(String(fetchMock.mock.calls[0][0])).toContain('31415');
    expect(String(fetchMock.mock.calls[1][0])).toBe('https://api.openai.com/v1/audio/speech');
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
  });

  it('lets the browser speak when every service fails', async () => {
    process.env.FREELLMAPI_API_KEY = 'freellmapi-test-0123456789';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: 'All audio providers failed' } }), { status: 400 })));
    const res = await POST(request('Hi'));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe('All audio providers failed');
  });

  it('returns audio in a warm voice, without Markdown', async () => {
    process.env.OPENAI_API_KEY = 'sk-test-0123456789';
    const fetchMock = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'Content-Type': 'audio/mpeg' } }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await POST(request('**Good morning**, Godwin ☀️'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body).toMatchObject({ model: 'gpt-4o-mini-tts', voice: 'coral', input: 'Good morning, Godwin' });
    expect(body.instructions).toMatch(/warmly/);
  });

  it('falls back to the classic model when the newer one is refused', async () => {
    process.env.OPENAI_API_KEY = 'sk-test-0123456789';
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'model not found' } }), { status: 404 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    expect((await POST(request('Hi'))).status).toBe(200);
    const second = JSON.parse(String(fetchMock.mock.calls[1][1].body));
    expect(second).toMatchObject({ model: 'tts-1', voice: 'nova' });
    expect(second).not.toHaveProperty('instructions');
  });

  it('refuses an empty message', async () => {
    process.env.OPENAI_API_KEY = 'sk-test-0123456789';
    expect((await POST(request('[[approval:abcdef]]'))).status).toBe(400);
  });
});
