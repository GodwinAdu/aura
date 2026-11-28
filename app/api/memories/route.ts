import { NextRequest, NextResponse } from 'next/server';
import { categoryOf, cleanupCandidates, searchMemories, visibleMemories, type MemoryWithMeta } from '@/lib/memory-categories';

const backendUrl = process.env.KERNOVA_URL || 'http://127.0.0.1:4555';

async function allMemories(): Promise<MemoryWithMeta[]> {
  const res = await fetch(`${backendUrl}/memory/search?q=&limit=500`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Memory backend answered ${res.status}`);
  const data = await res.json() as { entries?: MemoryWithMeta[] };
  return data.entries ?? [];
}

/**
 * GET /api/memories?q=search — everything Aura remembers (minus old bookkeeping notes), each
 * with its section. Search matches every word, in any order.
 */
export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get('q') || '';
  try {
    const all = await allMemories();
    const entries = searchMemories(visibleMemories(all), query)
      .map(m => ({ ...m, category: categoryOf(m) }))
      .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
    const { junk, duplicates } = cleanupCandidates(all);
    return NextResponse.json({ entries, cleanup: { junk: junk.length, duplicates: duplicates.length } });
  } catch {
    return NextResponse.json({ entries: [], error: 'Aura\'s memory isn\'t reachable right now.' }, { status: 502 });
  }
}

/**
 * PATCH /api/memories?id=… { content } — correct a memory. The backend keeps memories
 * immutable, so the corrected one is saved (with the same tags) and the old one removed.
 */
export async function PATCH(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id');
  const { content } = await req.json().catch(() => ({}));
  if (!id || typeof content !== 'string' || !content.trim()) {
    return NextResponse.json({ error: 'id and content are required' }, { status: 400 });
  }

  try {
    const original = (await allMemories()).find(m => m.id === id);
    if (!original) return NextResponse.json({ error: 'Memory not found' }, { status: 404 });

    const created = await fetch(`${backendUrl}/memory`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: content.trim(),
        tags: original.tags ?? [],
        metadata: { ...(original.metadata ?? {}), editedAt: new Date().toISOString(), editedFrom: id },
      }),
    });
    if (!created.ok) return NextResponse.json({ error: 'Could not save the change' }, { status: 502 });

    await fetch(`${backendUrl}/memory/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const saved = await created.json().catch(() => ({}));
    return NextResponse.json({ updated: true, id: saved.id ?? null });
  } catch {
    return NextResponse.json({ error: 'Aura\'s memory isn\'t reachable right now.' }, { status: 502 });
  }
}

/**
 * POST /api/memories { action: 'cleanup' } — remove entries that aren't facts (bookkeeping
 * notes, saved search queries) and extra copies of the same memory. Only when the user asks.
 */
export async function POST(req: NextRequest) {
  const { action } = await req.json().catch(() => ({}));
  if (action !== 'cleanup') return NextResponse.json({ error: 'action must be "cleanup"' }, { status: 400 });
  try {
    const { junk, duplicates } = cleanupCandidates(await allMemories());
    let removed = 0;
    for (const m of [...junk, ...duplicates]) {
      if (!m.id) continue;
      const res = await fetch(`${backendUrl}/memory/${encodeURIComponent(m.id)}`, { method: 'DELETE' });
      if (res.ok) removed++;
    }
    return NextResponse.json({ removed });
  } catch {
    return NextResponse.json({ error: 'Aura\'s memory isn\'t reachable right now.' }, { status: 502 });
  }
}

/** DELETE /api/memories?id=… — forget a memory */
export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing memory id' }, { status: 400 });

  try {
    const res = await fetch(`${backendUrl}/memory/${encodeURIComponent(id)}`, { method: 'DELETE' });
    return res.ok
      ? NextResponse.json({ deleted: true })
      : NextResponse.json({ error: 'Failed to delete' }, { status: res.status });
  } catch {
    return NextResponse.json({ error: 'Backend unreachable' }, { status: 502 });
  }
}
