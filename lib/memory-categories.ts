/**
 * Groups what Aura remembers into sections people recognize ("About you", "People", "Goals"...),
 * from the tags and namespace memories are saved with. Pure functions (used by the API and tests).
 */

import { isBookkeeping, isRule, uniqueMemories, type Memory } from './memory-rank';

export type CategoryId = 'about' | 'people' | 'goals' | 'preferences' | 'health' | 'work' | 'money' | 'rules' | 'other';

export const CATEGORIES: Array<{ id: CategoryId; label: string; icon: string }> = [
  { id: 'about', label: 'About you', icon: '🙂' },
  { id: 'people', label: 'People', icon: '👥' },
  { id: 'goals', label: 'Goals & plans', icon: '🎯' },
  { id: 'preferences', label: 'Preferences', icon: '✨' },
  { id: 'health', label: 'Health & habits', icon: '💪' },
  { id: 'work', label: 'Work', icon: '💼' },
  { id: 'money', label: 'Money', icon: '💰' },
  { id: 'rules', label: 'Your rules for Aura', icon: '📏' },
  { id: 'other', label: 'Other', icon: '🗂️' },
];

const TAG_CATEGORIES: Array<[CategoryId, string[]]> = [
  ['people', ['people', 'person', 'contact', 'contacts', 'family', 'friend', 'relationship', 'social']],
  ['goals', ['goal', 'goals', 'task', 'plan', 'plans', 'todo', 'deadline', 'schedule']],
  ['preferences', ['preference', 'preferences', 'style', 'likes', 'dislikes']],
  ['health', ['health', 'habit', 'habits', 'fitness', 'exercise', 'sleep', 'mood', 'energy', 'nutrition']],
  ['work', ['work', 'career', 'job', 'project', 'projects', 'business']],
  ['money', ['finance', 'money', 'expense', 'expenses', 'budget', 'income']],
  ['about', ['personal', 'identity', 'name', 'location', 'profile', 'about', 'user-info', 'general']],
];

export interface MemoryWithMeta extends Memory {
  id?: string;
  metadata?: Record<string, unknown>;
}

/** The section a memory belongs in */
export function categoryOf(memory: MemoryWithMeta): CategoryId {
  if (isRule(memory)) return 'rules';
  const labels = [...(memory.tags ?? []), String(memory.metadata?.category ?? '')].map(t => t.toLowerCase());
  for (const [category, words] of TAG_CATEGORIES) {
    if (labels.some(l => words.includes(l))) return category;
  }
  return 'other';
}

/** Memories worth showing the user: no bookkeeping notes, one copy of each */
export function visibleMemories<T extends Memory>(memories: T[]): T[] {
  return uniqueMemories(memories.filter(m => m.content && !isBookkeeping(m)));
}

/** Entries a cleanup removes: bookkeeping notes and extra copies of the same memory */
export function cleanupCandidates<T extends Memory & { id?: string }>(memories: T[]): { junk: T[]; duplicates: T[] } {
  const junk = memories.filter(m => !m.content || isBookkeeping(m));
  const kept = new Set(visibleMemories(memories));
  const duplicates = memories.filter(m => m.content && !isBookkeeping(m) && !kept.has(m));
  return { junk, duplicates };
}

/** Memories containing every word of the search (any order, case-insensitive) */
export function searchMemories<T extends Memory>(memories: T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return memories;
  return memories.filter(m => {
    const text = `${m.content ?? ''} ${(m.tags ?? []).join(' ')}`.toLowerCase();
    return words.every(w => text.includes(w));
  });
}
