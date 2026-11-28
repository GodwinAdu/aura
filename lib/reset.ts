/**
 * Starting over: deletes everything Aura has learned, saved, and said (chats, memories, habits,
 * goals, money, contacts, documents, reminders, notifications, drafts), so it starts fresh.
 * Settings and connections (Google, push notifications) are kept unless asked for too.
 *
 * Kept always: Aura's bookkeeping of what it already told the user about (trigger state, reported
 * email), so a fresh start doesn't re-announce old email, and the push encryption keys.
 */

import { databaseQuery, storageDel, storageGet, storageKeys } from './storage';

const KEEP_ALWAYS = ['vapid_keys', 'automations', 'gmail_reported_ids'];
const KEEP_PREFIXES = ['trigger_state:'];
const SETTINGS = ['settings'];
export const CONNECTIONS = ['google-tokens', 'spotify-tokens', 'plaid-tokens', 'push_subscriptions'];

/** Kernova's tables with the user's chats and memories (deleted when they exist) */
const KERNOVA_TABLES = ['chat_messages', 'chat_threads', 'agent_memories', 'kernova_memories', 'kernova_tool_store'];

export interface ResetOptions {
  /** Also reset settings to their defaults */
  settings?: boolean;
  /** Also disconnect Google (revoking Aura's access) and push notifications */
  connections?: boolean;
}

export interface ResetReport {
  chats: number;
  memories: number;
  deleted: string[];
  kept: string[];
  problems: string[];
}

const backendUrl = () => process.env.KERNOVA_URL || 'http://127.0.0.1:4555';

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${backendUrl()}${path}`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
  return res.json() as Promise<T>;
}

/** Deletes every item `list` returns, page after page, until none are left; returns how many */
async function deleteAll(list: () => Promise<string[]>, remove: (id: string) => Promise<boolean>): Promise<number> {
  let deleted = 0;
  for (let round = 0; round < 100; round++) {
    const ids = await list();
    if (ids.length === 0) break;
    let progress = 0;
    for (const id of ids) if (await remove(id)) progress++;
    deleted += progress;
    if (progress === 0) break;
  }
  return deleted;
}

const del = (path: string) => fetch(`${backendUrl()}${path}`, { method: 'DELETE', signal: AbortSignal.timeout(15_000) }).then(r => r.ok).catch(() => false);

export async function resetAura(options: ResetOptions = {}): Promise<ResetReport> {
  const report: ResetReport = { chats: 0, memories: 0, deleted: [], kept: [], problems: [] };

  // 1. Chats and memories through the agent server, so its caches forget them too
  try {
    report.chats = await deleteAll(
      async () => (await getJson<{ threads?: Array<{ id: string }> }>('/threads')).threads?.map(t => t.id) ?? [],
      id => del(`/threads/${encodeURIComponent(id)}`),
    );
    report.memories = await deleteAll(
      async () => (await getJson<{ entries?: Array<{ id: string }> }>('/memory/search?q=&limit=500')).entries?.map(e => e.id) ?? [],
      id => del(`/memory/${encodeURIComponent(id)}`),
    );
  } catch {
    report.problems.push("Aura's agent server isn't running, so chats and memories were deleted in the database directly. Restart Aura so it forgets anything it had loaded.");
  }

  // 2. Whatever is left in Kernova's tables (memories the API doesn't list, tool data)
  try {
    for (const table of KERNOVA_TABLES) {
      const exists = await databaseQuery<{ t: string | null }>('SELECT to_regclass($1) AS t', [`public.${table}`]);
      if (exists === null) break; // no database (local files): the agent server handled it
      if (exists[0]?.t) await databaseQuery(`DELETE FROM ${table}`);
    }
  } catch (err) {
    report.problems.push(`Some chats or memories may remain: ${(err as Error).message}`);
  }

  // 3. Everything Aura saved, except what's kept
  const keep = new Set([...KEEP_ALWAYS, ...(options.settings ? [] : SETTINGS), ...(options.connections ? [] : CONNECTIONS)]);
  if (options.connections) {
    // Revoke Aura's Google access, not just forget the token
    const google = await storageGet<{ refresh_token?: string; access_token?: string }>('google-tokens');
    const token = google?.refresh_token ?? google?.access_token;
    if (token) {
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: 'POST', signal: AbortSignal.timeout(15_000) })
        .catch(() => report.problems.push('Google could not be told to revoke access; remove Aura at myaccount.google.com/permissions if you want to be sure.'));
    }
  }
  for (const key of await storageKeys()) {
    if (keep.has(key) || KEEP_PREFIXES.some(p => key.startsWith(p))) {
      report.kept.push(key);
      continue;
    }
    await storageDel(key);
    report.deleted.push(key);
  }
  return report;
}
