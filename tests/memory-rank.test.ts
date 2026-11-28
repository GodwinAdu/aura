/**
 * Choosing which memories the autopilot sees.
 */

import { describe, it, expect } from 'vitest';
import { isBookkeeping, isRule, rankMemories } from '../lib/memory-rank';

const memories = [
  { content: 'Lives in Kumasi, Ghana', createdAt: '2026-07-01T00:00:00Z' },
  { content: 'Training for a 10k run in December; runs on Tuesdays and Saturdays', createdAt: '2026-08-01T00:00:00Z' },
  { content: 'Goal: launch Kernova 2.0 this month', createdAt: '2026-10-20T00:00:00Z' },
  { content: 'Prefers short, casual messages', createdAt: '2026-09-01T00:00:00Z' },
];

describe('rankMemories', () => {
  it('puts memories that share words with the topic first, matching word forms', () => {
    const ranked = rankMemories(memories, 'habits: running, goals for launch', 2).map(m => m.content);
    expect(ranked).toEqual([
      'Goal: launch Kernova 2.0 this month',
      'Training for a 10k run in December; runs on Tuesdays and Saturdays',
    ]);
  });

  it('falls back to the newest memories when nothing matches', () => {
    expect(rankMemories(memories, 'weather', 2).map(m => m.content)).toEqual([
      'Goal: launch Kernova 2.0 this month',
      'Prefers short, casual messages',
    ]);
  });

  it('tells rules and old bookkeeping notes apart from facts', () => {
    expect(isRule({ content: '[RULE] Never email my boss on weekends' })).toBe(true);
    expect(isRule({ content: 'x', tags: ['rule'] })).toBe(true);
    expect(isRule(memories[0])).toBe(false);
    expect(isBookkeeping({ content: 'ids 1,2,3', tags: ['processed-emails'] })).toBe(true);
    expect(isBookkeeping(memories[0])).toBe(false);
  });
});
