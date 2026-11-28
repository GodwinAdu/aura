/**
 * Learning about the user: new chat messages go to a small model call, and the lasting facts it
 * returns are saved to memory without duplicates. The agent server and OpenAI are faked; storage
 * is local files in a temporary folder.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let dir: string;
let cwd: string;
let keeper: typeof import('../lib/memory-keeper');
let gates: typeof import('../lib/trigger-gates');
let storage: typeof import('../lib/storage');

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  cwd = process.cwd();
  dir = mkdtempSync(join(tmpdir(), 'aura-keeper-'));
  mkdirSync(join(dir, 'kernova-data'));
  process.chdir(dir);
  keeper = await import('../lib/memory-keeper');
  gates = await import('../lib/trigger-gates');
  storage = await import('../lib/storage');
});

afterAll(() => {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
});

// A fake agent server (threads, messages, memory) and a fake OpenAI
let threads: Array<{ id: string; updatedAt: string; messages: Array<{ role: string; content: string; createdAt: string }> }>;
let memories: Array<{ id: string; content: string; tags: string[] }>;
let modelFacts: Array<{ content: string; category: string; replaces: string | null }>;
let modelPrompts: string[];
const originalFetch = globalThis.fetch;
const originalKey = process.env.OPENAI_API_KEY;

beforeEach(() => {
  rmSync(join(dir, 'kernova-data'), { recursive: true, force: true });
  mkdirSync(join(dir, 'kernova-data'));
  writeFileSync(join(dir, 'kernova-data', 'settings.json'), JSON.stringify({ timezone: 'Africa/Accra', userName: 'Godwin' }));
  gates.clearGateCache();
  process.env.OPENAI_API_KEY = 'sk-test-key-for-the-fake-openai';
  vi.useFakeTimers({ now: new Date('2026-11-05T12:00:00Z'), toFake: ['Date'] });
  vi.spyOn(console, 'log').mockImplementation(() => {});

  threads = [
    {
      id: 'main-chat',
      updatedAt: '2026-11-05T11:00:00Z',
      messages: [
        { role: 'assistant', content: 'Good morning, Godwin!', createdAt: '2026-11-05T07:00:00Z' },
        { role: 'user', content: 'My sister Akosua is visiting next Friday. She is a nurse in Accra.', createdAt: '2026-11-05T10:59:00Z' },
        { role: 'assistant', content: "That's lovely! Want a reminder?", createdAt: '2026-11-05T11:00:00Z' },
      ],
    },
    { id: 'trigger_email-monitor', updatedAt: '2026-11-05T11:30:00Z', messages: [{ role: 'user', content: 'Check email', createdAt: '2026-11-05T11:30:00Z' }] },
  ];
  memories = [{ id: 'mem1', content: 'Godwin lives in Kumasi.', tags: ['about'] }];
  modelFacts = [
    { content: "Godwin's sister Akosua is a nurse in Accra.", category: 'people', replaces: null },
    { content: 'Godwin lives in Kumasi.', category: 'about', replaces: null }, // already known
  ];
  modelPrompts = [];

  globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    const method = init?.method ?? 'GET';
    if (u.hostname === 'api.openai.com') {
      const body = JSON.parse(String(init?.body));
      modelPrompts.push(body.messages[1].content);
      return Response.json({ choices: [{ message: { content: JSON.stringify({ facts: modelFacts }) } }] });
    }
    if (u.pathname === '/threads') return Response.json({ threads: threads.map(({ id, updatedAt }) => ({ id, updatedAt })) });
    const msgs = /^\/threads\/([^/]+)\/messages$/.exec(u.pathname);
    if (msgs) return Response.json({ messages: threads.find(t => t.id === decodeURIComponent(msgs[1]))?.messages ?? [] });
    if (u.pathname === '/memory/search') return Response.json({ entries: memories });
    if (u.pathname === '/memory' && method === 'POST') {
      const body = JSON.parse(String(init?.body));
      memories.push({ id: `mem${memories.length + 1}`, content: body.content, tags: body.tags });
      return Response.json({ id: `mem${memories.length}` }, { status: 201 });
    }
    const del = /^\/memory\/(.+)$/.exec(u.pathname);
    if (del && method === 'DELETE') {
      memories = memories.filter(m => m.id !== decodeURIComponent(del[1]));
      return Response.json({ deleted: true });
    }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  process.env.OPENAI_API_KEY = originalKey;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('learnFromConversations', () => {
  it('saves new facts from new messages, tagged for the Memory page, and skips known ones', async () => {
    expect(await keeper.learnFromConversations()).toBe(1);
    expect(memories.map(m => m.content)).toEqual(['Godwin lives in Kumasi.', "Godwin's sister Akosua is a nurse in Accra."]);
    expect(memories[1].tags).toEqual(['people', 'learned']);

    // The model saw the user's words, what's already known, today's date, and nothing from trigger threads
    expect(modelPrompts[0]).toContain('- My sister Akosua is visiting next Friday');
    expect(modelPrompts[0]).toContain('[mem1] Godwin lives in Kumasi.');
    expect(modelPrompts[0]).toContain('TODAY: Thursday, 2026-11-05');
    expect(modelPrompts[0]).not.toContain('Check email');
  });

  it('only reads messages once, and calls the model only when the user wrote something', async () => {
    await keeper.learnFromConversations();
    expect(modelPrompts).toHaveLength(1);

    expect(await keeper.learnFromConversations()).toBe(0); // nothing new
    threads[0].messages.push({ role: 'assistant', content: 'Reminder: stretch!', createdAt: '2026-11-05T11:40:00Z' });
    threads[0].updatedAt = '2026-11-05T11:40:00Z';
    expect(await keeper.learnFromConversations()).toBe(0); // only Aura wrote
    expect(modelPrompts).toHaveLength(1);

    threads[0].messages.push({ role: 'user', content: 'Akosua moved to Kumasi, she works at Komfo Anokye now.', createdAt: '2026-11-05T11:50:00Z' });
    threads[0].updatedAt = '2026-11-05T11:50:00Z';
    modelFacts = [{ content: "Godwin's sister Akosua moved to Kumasi and is a nurse at Komfo Anokye.", category: 'people', replaces: 'mem2' }];
    expect(await keeper.learnFromConversations()).toBe(1);
    expect(modelPrompts).toHaveLength(2);
    expect(modelPrompts[1]).toContain('Akosua moved to Kumasi');
    expect(modelPrompts[1]).not.toContain('is visiting next Friday'); // already learned from
    // The learned fact that changed was replaced
    expect(memories.map(m => m.content)).toEqual(['Godwin lives in Kumasi.', "Godwin's sister Akosua moved to Kumasi and is a nurse at Komfo Anokye."]);
  });

  it("never deletes a fact it didn't learn itself; the update is added next to it", async () => {
    modelFacts = [{ content: 'Godwin lives in Accra now.', category: 'about', replaces: 'mem1' }];
    expect(await keeper.learnFromConversations()).toBe(1);
    expect(memories.map(m => m.content)).toEqual(['Godwin lives in Kumasi.', 'Godwin lives in Accra now.']);
  });

  it('shows the model only what the user wrote, with the Aura message they answered as context', async () => {
    threads[0].messages = [
      { role: 'assistant', content: 'Morning! Today: dentist at 15:00, standup at 10:00.', createdAt: '2026-11-05T07:00:00Z' },
      { role: 'assistant', content: 'Where are you based?', createdAt: '2026-11-05T10:58:00Z' },
      { role: 'user', content: 'Kumasi', createdAt: '2026-11-05T10:59:00Z' },
    ];
    await keeper.learnFromConversations();
    expect(modelPrompts[0]).toContain('- Kumasi  [in reply to Aura: "Where are you based?"]');
    expect(modelPrompts[0]).not.toContain('dentist');
  });

  it('tries the same messages again when the model call fails', async () => {
    const fake = globalThis.fetch;
    let openAiDown = true;
    globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) =>
      openAiDown && new URL(String(url)).hostname === 'api.openai.com' ? new Response('busy', { status: 503 }) : fake(url, init)) as typeof fetch;

    await expect(keeper.learnFromConversations()).rejects.toThrow('503');
    expect(await storage.storageGet('memory_keeper_state')).toBeNull(); // not marked as read

    openAiDown = false;
    expect(await keeper.learnFromConversations()).toBe(1);
    expect(modelPrompts[0]).toContain('My sister Akosua');
  });

  it("does nothing without a real OpenAI key", async () => {
    process.env.OPENAI_API_KEY = 'your-openai-api-key';
    expect(await keeper.learnFromConversations()).toBe(0);
    expect(modelPrompts).toHaveLength(0);
  });
});

describe('memory-keeper trigger', () => {
  it('learns every 10 minutes in code, never starting an agent run, and can be turned off', async () => {
    const when = gates.gate({ trigger: 'memory-keeper', everyMinutes: 10, learnFromChats: true });
    expect(await when()).toBe(false); // first check starts the clock
    expect(modelPrompts).toHaveLength(0);

    vi.setSystemTime(new Date('2026-11-05T12:10:00Z'));
    expect(await when()).toBe(false); // learned in code, no agent run
    expect(memories).toHaveLength(2);
    expect((await storage.storageGet<Record<string, string>>('trigger_state:memory-keeper'))?.lastRunAt).toBe('2026-11-05T12:10:00.000Z');

    writeFileSync(join(dir, 'kernova-data', 'settings.json'), JSON.stringify({ learnFromChats: false }));
    gates.clearGateCache();
    threads[0].messages.push({ role: 'user', content: 'I love jollof rice.', createdAt: '2026-11-05T12:15:00Z' });
    threads[0].updatedAt = '2026-11-05T12:15:00Z';
    vi.setSystemTime(new Date('2026-11-05T12:30:00Z'));
    await when();
    expect(modelPrompts).toHaveLength(1); // switched off: no new call
  });
});
