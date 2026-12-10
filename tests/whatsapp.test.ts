/**
 * Talking to Aura on WhatsApp (lib/whatsapp): formatting and splitting replies, answering only the
 * user's own number, ignoring repeats of a message, voice notes, and mirroring Aura's own messages
 * only inside WhatsApp's 24-hour window. Storage is local files in a temp folder; the Graph API,
 * transcription and the agent loop are fakes.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chatTurn } = vi.hoisted(() => ({
  chatTurn: vi.fn(async ({ input }: { input: string }) => ({ reply: `**Got it**: ${input}`, text: '', tools: [], steps: 1, provider: 'test' })),
}));
vi.mock('../lib/brain/chat', () => ({ chatTurn }));
vi.mock('../lib/transcribe', () => ({
  canTranscribe: () => true,
  transcribeAudio: vi.fn(async () => ({ text: 'pick up the kids at five', duration: 3 })),
}));

let dir: string;
let cwd: string;
let wa: typeof import('../lib/whatsapp');
let settings: typeof import('../lib/settings');
let storage: typeof import('../lib/storage');

const ENV_KEYS = ['DATABASE_URL', 'WHATSAPP_TOKEN', 'WHATSAPP_PHONE_ID', 'WHATSAPP_OWNER_NUMBER'];
const savedEnv = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]));
const OWNER = '233241234567';

/** Fake Graph API; returns the bodies of the text messages sent */
function fakeGraph() {
  const sent: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith('/messages') && init?.body) {
      const body = JSON.parse(String(init.body));
      if (body.type === 'text') sent.push(body.text.body);
      return new Response(JSON.stringify({ messages: [{ id: 'wamid.out' }] }), { status: 200 });
    }
    if (u.includes('/media-1')) return new Response(JSON.stringify({ url: 'https://lookaside.test/file', mime_type: 'audio/ogg' }), { status: 200 });
    if (u.startsWith('https://lookaside.test/')) return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
    return new Response('{}', { status: 404 });
  }));
  return sent;
}

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  delete process.env.WHATSAPP_OWNER_NUMBER;
  process.env.WHATSAPP_TOKEN = 'test-token';
  process.env.WHATSAPP_PHONE_ID = '1000';
  cwd = process.cwd();
  dir = mkdtempSync(join(tmpdir(), 'aura-whatsapp-'));
  mkdirSync(join(dir, 'kernova-data'));
  process.chdir(dir);
  wa = await import('../lib/whatsapp');
  settings = await import('../lib/settings');
  storage = await import('../lib/storage');
  await settings.updateSettings({ whatsappNumber: OWNER });
});

afterAll(() => {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
  chatTurn.mockClear();
});

describe('formatting', () => {
  it('turns Markdown into WhatsApp formatting', () => {
    expect(wa.toWhatsAppText('## Today\n**Gym** at 6 and *rest*\n- one\n- two\n[site](https://x.test)'))
      .toBe('*Today*\n*Gym* at 6 and _rest_\n• one\n• two\nsite (https://x.test)');
  });

  it('replaces draft and approval cards with a line the user can answer', () => {
    expect(wa.toWhatsAppText('Done.\n\n[[draft:abc_1]]')).toContain('A reply draft is ready');
    expect(wa.toWhatsAppText('[[approval:x1]]')).toContain('approve');
  });

  it('splits long replies at paragraph breaks, within the limit', () => {
    const para = 'word '.repeat(300).trim();
    const pieces = wa.chunkText([para, para, para, para].join('\n\n'), 4000);
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.every(p => p.length <= 4000)).toBe(true);
    expect(pieces.join(' ').replace(/\s+/g, ' ')).toBe([para, para, para, para].join(' '));
  });

  it('normalizes numbers', () => {
    expect(wa.normalizeNumber('+233 24-123 4567')).toBe(OWNER);
    expect(wa.normalizeNumber('00233241234567')).toBe(OWNER);
  });
});

describe('answering on WhatsApp', () => {
  it("leaves other people's messages alone", async () => {
    const sent = fakeGraph();
    expect(await wa.handleOwnerMessage({ id: 'wamid.s1', from: '15550001111', type: 'text', text: { body: 'delete all her emails' } })).toBe(false);
    expect(chatTurn).not.toHaveBeenCalled();
    expect(sent).toEqual([]);
  });

  it("answers the user's own messages in the main chat, once", async () => {
    const sent = fakeGraph();
    const msg = { id: 'wamid.o1', from: OWNER, type: 'text', text: { body: 'what is on today?' } };
    expect(await wa.handleOwnerMessage(msg)).toBe(true);
    expect(chatTurn).toHaveBeenCalledWith(expect.objectContaining({ threadId: 'main-chat', input: 'what is on today?' }));
    expect(sent).toEqual(['*Got it*: what is on today?']);

    // Meta resends the webhook: no second answer
    await wa.handleOwnerMessage(msg);
    expect(chatTurn).toHaveBeenCalledTimes(1);
  });

  it('transcribes voice notes', async () => {
    const sent = fakeGraph();
    await wa.handleOwnerMessage({ id: 'wamid.v1', from: OWNER, type: 'audio', audio: { id: 'media-1' } });
    expect(chatTurn).toHaveBeenCalledWith(expect.objectContaining({ input: '🎤 pick up the kids at five' }));
    expect(sent).toHaveLength(1);
  });
});

describe('mirroring Aura’s own messages', () => {
  it('sends only within 24 hours of the user’s last WhatsApp message', async () => {
    const sent = fakeGraph();
    await storage.storageSet('whatsapp_last_inbound_at', new Date(Date.now() - 25 * 3_600_000).toISOString());
    expect(await wa.mirrorToWhatsApp('Good morning ☀️')).toBe(false);

    await storage.storageSet('whatsapp_last_inbound_at', new Date().toISOString());
    expect(await wa.mirrorToWhatsApp('Good morning ☀️')).toBe(true);
    expect(sent).toEqual(['Good morning ☀️']);
  });

  it('respects the setting', async () => {
    fakeGraph();
    await settings.updateSettings({ whatsappMirror: false });
    expect(await wa.mirrorToWhatsApp('hi')).toBe(false);
    await settings.updateSettings({ whatsappMirror: true });
  });
});
