/**
 * A list of records saved under one storage key (habits, goals, expenses, contacts, documents),
 * in the database when DATABASE_URL is set. Personal data is small enough to load whole.
 */

import { storageGet, storageSet } from './storage';

export interface Collection<T extends { id: string }> {
  all(): Promise<T[]>;
  save(items: T[]): Promise<void>;
  add(item: Omit<T, 'id'>): Promise<T>;
  update(id: string, changes: Partial<T>): Promise<T | null>;
  remove(id: string): Promise<boolean>;
}

/** The records under `key`, with ids starting with `prefix`; keeps at most `max` (the newest) */
export function collection<T extends { id: string }>(key: string, prefix: string, max = 5000): Collection<T> {
  const all = async () => (await storageGet<T[]>(key)) ?? [];
  const save = async (items: T[]) => storageSet(key, items.slice(-max));
  return {
    all,
    save,
    async add(item) {
      const record = { id: `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, ...item } as T;
      await save([...(await all()), record]);
      return record;
    },
    async update(id, changes) {
      const items = await all();
      const index = items.findIndex(i => i.id === id);
      if (index < 0) return null;
      items[index] = { ...items[index], ...changes, id };
      await save(items);
      return items[index];
    },
    async remove(id) {
      const items = await all();
      const kept = items.filter(i => i.id !== id);
      if (kept.length === items.length) return false;
      await save(kept);
      return true;
    },
  };
}

/** Lowercase words of 2+ letters, for simple search */
export function words(text: string): string[] {
  return String(text ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 2);
}

/** Whether every word of `query` appears in `text` */
export function matches(text: string, query: string): boolean {
  const haystack = String(text ?? '').toLowerCase();
  return words(query).every(w => haystack.includes(w));
}
