/**
 * Aura's voice: what gets read aloud (no Markdown, card markers, links or emoji), and /api/speak
 * (OpenAI text to speech, a classic-model retry, 501 without OpenAI so the browser speaks instead).
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { speechText, MAX_SPOKEN } from '../lib/speech-text';
import { POST } from '../app/api/speak/route';

const savedKey = process.env.OPENAI_API_KEY;
const savedModel = process.env.AURA_TTS_MODEL;

afterEach(() => {
  vi.unstubAllGlobals();
  if (savedKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = savedKey;
  if (savedModel === undefined) delete process.env.AURA_TTS_MODEL;
  else process.env.AURA_TTS_MODEL = savedModel;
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
  it('asks the browser to speak when OpenAI is not set up', async () => {
    delete process.env.OPENAI_API_KEY;
    expect((await POST(request('Hello'))).status).toBe(501);
  });

  it('returns audio in a warm voice, without Markdown', async () => {
    process.env.OPENAI_API_KEY = 'sk-test-0123456789';
    delete process.env.AURA_TTS_MODEL;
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
    delete process.env.AURA_TTS_MODEL;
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
