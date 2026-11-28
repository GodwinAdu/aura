import { NextResponse } from 'next/server';
import { storageGet, storageKeys } from '@/lib/storage';
import { CONNECTIONS } from '@/lib/reset';

const backendUrl = process.env.KERNOVA_URL || 'http://127.0.0.1:4555';

/** Not exported: sign-in tokens and keys */
const SECRET_KEYS = new Set([...CONNECTIONS, 'vapid_keys']);

async function getJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${backendUrl}${path}`, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
    return res.ok ? await res.json() as T : null;
  } catch {
    return null;
  }
}

/**
 * GET /api/export — everything Aura knows, as one JSON file: chats, memories, and saved data
 * (habits, goals, money, contacts, documents, reminders, settings). Tokens and keys are left out.
 */
export async function GET() {
  const threads = (await getJson<{ threads?: Array<{ id: string; title?: string; createdAt?: string }> }>('/threads'))?.threads ?? [];
  const chats = await Promise.all(threads.map(async t => ({
    ...t,
    messages: (await getJson<{ messages?: unknown[] }>(`/threads/${encodeURIComponent(t.id)}/messages?limit=1000`))?.messages ?? [],
  })));
  const memories = (await getJson<{ entries?: unknown[] }>('/memory/search?q=&limit=500'))?.entries ?? [];
  const data: Record<string, unknown> = {};
  for (const key of await storageKeys()) {
    if (!SECRET_KEYS.has(key)) data[key] = await storageGet(key);
  }

  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify({ exportedAt: new Date().toISOString(), chats, memories, data }, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="aura-export-${date}.json"`,
    },
  });
}
