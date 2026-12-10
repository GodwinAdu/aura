/**
 * Voice-first Aura, for people who listen instead of read: replies written for the ear (in
 * voice-first mode, hands-free turns and voice notes), spoken commands, speech speed and formats,
 * and WhatsApp voice notes answered with voice notes. Storage is local files; services are fakes.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { voiceCommand } from '../app/chat/voice';

let dir: string;
let cwd: string;
let loop: typeof import('../lib/brain/loop');
let settings: typeof import('../lib/settings');
let speech: typeof import('../lib/speech');
let wa: typeof import('../lib/whatsapp');

const ENV_KEYS = ['DATABASE_URL', 'OPENAI_API_KEY', 'FREELLMAPI_API_KEY', 'AURA_MODEL_PROVIDER', 'AURA_OPENAI_MODEL', 'AURA_TTS_MODEL', 'WHATSAPP_TOKEN', 'WHATSAPP_PHONE_ID'];
const savedEnv = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]));
const OWNER = '233241234567';

beforeAll(async () => {
  for (const k of ENV_KEYS) delete process.env[k];
  process.env.OPENAI_API_KEY = 'sk-test-0123456789';
  process.env.AURA_MODEL_PROVIDER = 'openai';
  process.env.AURA_OPENAI_MODEL = 'gpt-test';
  process.env.WHATSAPP_TOKEN = 'test-token';
  process.env.WHATSAPP_PHONE_ID = '1000';
  cwd = process.cwd();
  dir = mkdtempSync(join(tmpdir(), 'aura-voice-first-'));
  mkdirSync(join(dir, 'kernova-data'));
  process.chdir(dir);
  loop = await import('../lib/brain/loop');
  settings = await import('../lib/settings');
  speech = await import('../lib/speech');
  wa = await import('../lib/whatsapp');
  await settings.updateSettings({ timezone: 'Africa/Accra', whatsappNumber: OWNER });
});

afterAll(() => {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

afterEach(() => vi.unstubAllGlobals());

/** The system prompt the model gets for one run (the fake model refuses, so the run stops there) */
async function systemPrompt(options: { voice?: boolean }): Promise<string> {
  let instructions = '';
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url).includes('api.openai.com')) instructions ||= JSON.parse(String(init?.body)).instructions ?? '';
    return new Response(JSON.stringify({ error: { message: 'stop here' } }), { status: 400 });
  }));
  await loop.runAgent({ mode: 'chat', input: 'What is on my calendar today?', ...options }).catch(() => null);
  vi.unstubAllGlobals();
  return instructions;
}

describe('writing for the ear', () => {
  it('is off for ordinary typed chat', async () => {
    await settings.updateSettings({ voiceFirst: false });
    const prompt = await systemPrompt({});
    expect(prompt).toContain('You are Aura');
    expect(prompt).not.toContain('THE USER WILL HEAR THIS');
  });

  it('is on for a spoken turn, and for everything in voice-first mode', async () => {
    expect(await systemPrompt({ voice: true })).toContain('THE USER WILL HEAR THIS');
    await settings.updateSettings({ voiceFirst: true });
    expect(await systemPrompt({})).toContain('THE USER WILL HEAR THIS');
    await settings.updateSettings({ voiceFirst: false });
  });
});

describe('spoken commands in hands-free', () => {
  it('ends and repeats on natural phrases only', () => {
    expect(voiceCommand('Goodbye.')).toBe('end');
    expect(voiceCommand("That's all, ")).toBe('end');
    expect(voiceCommand('Say that again?')).toBe('repeat');
    expect(voiceCommand('Repeat')).toBe('repeat');
    expect(voiceCommand('Stop the meeting reminder for tomorrow')).toBeNull();
    expect(voiceCommand('Can you repeat my last order from the shop')).toBeNull();
  });
});

describe('speech', () => {
  it('asks OpenAI for the chosen speed and format', async () => {
    const fetchMock = vi.fn(async () => new Response(new Uint8Array([1]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await speech.synthesize('Hello there', { formats: ['opus', 'mp3'], speed: 1.5 });
    expect(result).toMatchObject({ ok: true, format: 'opus', type: 'audio/ogg', speedApplied: true });
    expect(JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toMatchObject({ response_format: 'opus', speed: 1.5 });
  });

  it('skips free voices when the caller cannot use WAV', () => {
    const key = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    process.env.FREELLMAPI_API_KEY = 'freellmapi-test-0123456789';
    expect(speech.canSpeak(['opus', 'mp3'])).toBe(false);
    expect(speech.canSpeak(['mp3', 'wav'])).toBe(true);
    delete process.env.FREELLMAPI_API_KEY;
    process.env.OPENAI_API_KEY = key;
  });
});

describe('WhatsApp voice replies', () => {
  it('uploads the reply as audio and sends it as a voice message', async () => {
    const sent: any[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const u = String(url);
      if (u.includes('audio/speech')) return new Response(new Uint8Array([79, 103, 103, 83]), { status: 200 });
      if (u.endsWith('/media')) return new Response(JSON.stringify({ id: 'media-77' }), { status: 200 });
      if (u.endsWith('/messages')) {
        sent.push(JSON.parse(String(init?.body)));
        return new Response('{}', { status: 200 });
      }
      return new Response('{}', { status: 404 });
    }));
    expect(await wa.sendWhatsAppVoice(OWNER, '**Done.** I moved it to Friday.')).toBe(true);
    expect(sent).toEqual([{ messaging_product: 'whatsapp', recipient_type: 'individual', to: OWNER, type: 'audio', audio: { id: 'media-77' } }]);
  });

  it('reports failure (so text is sent instead) when no voice can be made', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: 'down' } }), { status: 500 })));
    expect(await wa.sendWhatsAppVoice(OWNER, 'Hello')).toBe(false);
  });
});
