/**
 * "What Aura knows about you": sections, search, and correcting or forgetting a memory.
 * The Kernova memory backend is faked.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { categoryOf, cleanupCandidates, searchMemories, visibleMemories } from '../lib/memory-categories';
import { uniqueMemories } from '../lib/memory-rank';
import { GET, PATCH, POST } from '../app/api/memories/route';

describe('sections', () => {
  it('sorts memories by their tags, with rules on their own', () => {
    expect(categoryOf({ content: 'Sister is Akosua', tags: ['family', 'user-info'] })).toBe('people');
    expect(categoryOf({ content: 'Wants to run a 10k', tags: ['goal', 'user-info'] })).toBe('goals');
    expect(categoryOf({ content: 'Lives in Kumasi', tags: ['personal', 'user-info'] })).toBe('about');
    expect(categoryOf({ content: '[RULE] Never email my boss on weekends', tags: ['rule'] })).toBe('rules');
    expect(categoryOf({ content: 'x', tags: ['misc'], metadata: { category: 'finance' } } as any)).toBe('money');
    expect(categoryOf({ content: 'x', tags: [] })).toBe('other');
  });

  it('hides bookkeeping notes and searches every word in any order', () => {
    const memories = [
      { content: 'Training for a 10k in December', tags: ['habit'] },
      { content: 'email ids 1,2,3', tags: ['processed-emails'] },
      { content: 'Works on Kernova, an AI runtime', tags: ['work'] },
    ];
    expect(visibleMemories(memories).map(m => m.content)).toEqual(['Training for a 10k in December', 'Works on Kernova, an AI runtime']);
    expect(searchMemories(memories, 'december 10K').map(m => m.content)).toEqual(['Training for a 10k in December']);
    expect(searchMemories(memories, 'kernova runtime')).toHaveLength(1);
    expect(searchMemories(memories, 'kernova december')).toHaveLength(0);
  });
});

describe('autoSave leftovers', () => {
  // What Kernova's memory.autoSave left behind in a real store
  const memories = [
    { id: 'a', content: 'Sister is Akosua', tags: ['family', 'save-note'], metadata: { tool: 'save-note' } },
    { id: 'b', content: 'Sister is Akosua', tags: ['family'] },
    { id: 'c', content: '{"query":"sister"}', tags: ['search-notes'], metadata: { tool: 'search-notes' } },
    { id: 'd', content: 'Lives in Accra', tags: ['personal'] },
    { id: 'e', content: 'lives in accra ', tags: ['personal'] },
  ];

  it('shows one copy of each memory, preferring the one Aura saved on purpose', () => {
    expect(uniqueMemories(memories).map(m => m.id)).toEqual(['b', 'c', 'd']);
    expect(visibleMemories(memories).map(m => m.id)).toEqual(['b', 'd']);
  });

  it('marks saved searches and extra copies for cleanup, and nothing else', () => {
    const { junk, duplicates } = cleanupCandidates(memories);
    expect(junk.map(m => m.id)).toEqual(['c']);
    expect(duplicates.map(m => m.id)).toEqual(['a', 'e']);
  });
});

describe('memories API', () => {
  const originalFetch = globalThis.fetch;
  let store: Array<{ id: string; content: string; tags: string[]; createdAt: string; metadata?: Record<string, unknown> }>;
  const calls: Array<{ method: string; url: string; body?: any }> = [];

  beforeEach(() => {
    calls.length = 0;
    store = [
      { id: 'mem1', content: 'Lives in Accra', tags: ['personal', 'user-info'], createdAt: '2026-10-01T00:00:00Z' },
      { id: 'mem2', content: 'checked inbox', tags: ['processed-emails'], createdAt: '2026-10-02T00:00:00Z' },
    ];
    globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, url: u, body });
      if (u.includes('/memory/search')) return Response.json({ entries: store });
      if (method === 'POST' && u.endsWith('/memory')) {
        store.push({ id: 'mem3', content: body.content, tags: body.tags, createdAt: '2026-11-04T00:00:00Z' });
        return Response.json({ id: 'mem3' }, { status: 201 });
      }
      if (method === 'DELETE') {
        store = store.filter(m => !u.endsWith(`/memory/${m.id}`));
        return Response.json({ deleted: true });
      }
      return new Response('not found', { status: 404 });
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('lists what Aura knows, with sections and without bookkeeping', async () => {
    const res = await GET(new NextRequest('http://localhost/api/memories'));
    expect((await res.json()).entries).toEqual([expect.objectContaining({ id: 'mem1', category: 'about' })]);
  });

  it('corrects a memory, keeping its tags', async () => {
    const res = await PATCH(new NextRequest('http://localhost/api/memories?id=mem1', {
      method: 'PATCH', body: JSON.stringify({ content: 'Lives in Kumasi (moved in October)' }),
    }));
    expect(await res.json()).toEqual({ updated: true, id: 'mem3' });
    expect(store.map(m => m.content)).toEqual(['checked inbox', 'Lives in Kumasi (moved in October)']);
    expect(calls.find(c => c.method === 'POST')!.body.tags).toEqual(['personal', 'user-info']);
  });

  it('reports how much could be cleaned up, and cleans up only when asked', async () => {
    store.push({ id: 'mem4', content: 'Lives in Accra', tags: ['personal', 'save-note'], createdAt: '2026-10-03T00:00:00Z', metadata: { tool: 'save-note' } });
    const listed = await (await GET(new NextRequest('http://localhost/api/memories'))).json();
    expect(listed.entries.map((e: any) => e.id)).toEqual(['mem1']);
    expect(listed.cleanup).toEqual({ junk: 1, duplicates: 1 });
    expect(calls.some(c => c.method === 'DELETE')).toBe(false);

    const bad = await POST(new NextRequest('http://localhost/api/memories', { method: 'POST', body: JSON.stringify({}) }));
    expect(bad.status).toBe(400);
    expect(store).toHaveLength(3);

    const res = await POST(new NextRequest('http://localhost/api/memories', { method: 'POST', body: JSON.stringify({ action: 'cleanup' }) }));
    expect(await res.json()).toEqual({ removed: 2 });
    expect(store.map(m => m.id)).toEqual(['mem1']);
  });

  it('refuses empty corrections and unknown memories', async () => {
    expect((await PATCH(new NextRequest('http://localhost/api/memories?id=mem1', { method: 'PATCH', body: JSON.stringify({ content: ' ' }) }))).status).toBe(400);
    expect((await PATCH(new NextRequest('http://localhost/api/memories?id=nope', { method: 'PATCH', body: JSON.stringify({ content: 'x' }) }))).status).toBe(404);
  });
});
