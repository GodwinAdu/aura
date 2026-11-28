/**
 * Picks the memories most relevant to a topic, without depending on the backend's keyword
 * search (which needs every word of a query to match). A personal memory store is small, so
 * Aura reads it and ranks locally: word overlap with the topic first, newest first on ties.
 */

export interface Memory {
  content?: string;
  tags?: string[];
  createdAt?: string;
}

/**
 * Entries that aren't facts about the user: bookkeeping notes older versions of Aura saved, and
 * search queries Kernova's memory autoSave stored as "memories" (tagged search-notes, content like
 * {"query":"..."})
 */
const BOOKKEEPING_TAGS = ['processed-emails', 'email-digest', 'proactive-check', 'draft-reply', 'search-notes'];

export const isRule = (m: Memory) => Boolean(m.tags?.includes('rule') || m.content?.startsWith('[RULE]'));
export const isBookkeeping = (m: Memory) =>
  Boolean(m.tags?.some(t => BOOKKEEPING_TAGS.includes(t))) || /^\s*\{\s*"query"\s*:/.test(m.content ?? '');

/** Copies Kernova's autoSave made: tagged auto-saved, or recorded as a tool's output */
const isAutoCopy = (m: Memory & { metadata?: Record<string, unknown> }) =>
  Boolean(m.tags?.includes('auto-saved') || m.metadata?.tool);

/**
 * One memory per distinct text (autoSave stored many facts twice). Of the copies, keeps the one
 * Aura saved on purpose rather than an autoSave copy; otherwise the first.
 */
export function uniqueMemories<T extends Memory>(memories: T[]): T[] {
  const best = new Map<string, T>();
  for (const m of memories) {
    const key = (m.content ?? '').trim().toLowerCase();
    const current = best.get(key);
    if (!current || (isAutoCopy(current) && !isAutoCopy(m))) best.set(key, m);
  }
  const keep = new Set(best.values());
  const emitted = new Set<string>();
  return memories.filter(m => {
    const key = (m.content ?? '').trim().toLowerCase();
    if (emitted.has(key) || !keep.has(m)) return false;
    emitted.add(key);
    return true;
  });
}

/** Word stems for matching: lowercase words of 3+ letters, cut to 5 letters ("habits" → "habit") */
function stems(text: string): Set<string> {
  return new Set(
    text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 3).map(w => w.slice(0, 5)),
  );
}

/** The `limit` memories most related to `topic` (newest first on ties) */
export function rankMemories(memories: Memory[], topic: string, limit = 25): Memory[] {
  const wanted = stems(topic);
  return memories
    .map((memory, index) => {
      const words = stems(`${memory.content ?? ''} ${(memory.tags ?? []).join(' ')}`);
      let overlap = 0;
      for (const w of wanted) if (words.has(w)) overlap++;
      return { memory, overlap, time: Date.parse(memory.createdAt ?? '') || 0, index };
    })
    .sort((a, b) => b.overlap - a.overlap || b.time - a.time || a.index - b.index)
    .slice(0, limit)
    .map(r => r.memory);
}
