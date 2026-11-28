import { defineTool } from '@kernova/framework';
import { getSettings, inQuietHours, localParts } from '../../lib/settings';
import { isBookkeeping, isRule, rankMemories, uniqueMemories, type Memory } from '../../lib/memory-rank';

/**
 * Everything Aura needs to sound like itself when it reaches out on its own: who the user is,
 * their local time, what it knows about them, their standing rules, and the recent conversation
 * (so it continues threads naturally and never repeats itself).
 *
 * Chat requests get memories and history automatically; autonomous runs (triggers) don't, so
 * the autopilot agent calls this first.
 */

const BACKEND = process.env.KERNOVA_URL || 'http://127.0.0.1:4555';

async function getJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${BACKEND}${path}`, { signal: AbortSignal.timeout(10_000) });
    return res.ok ? await res.json() as T : null;
  } catch {
    return null;
  }
}

export default defineTool({
  name: 'companion-context',
  description: 'Get the context for a message you send on your own: the user\'s name and local time, what you remember about them (most relevant to `focus`), their standing rules, and the recent conversation in their chat. Call this FIRST in every autonomous run.',
  parameters: {
    focus: {
      type: 'string',
      description: 'What this run is about, to find the most relevant memories (e.g. "goals, habits, today\'s plans", "people they email", "health and sleep")',
      required: false,
    },
  },
  execute: async ({ focus }, ctx) => {
    const settings = await getSettings();
    const zone = String(settings.timezone || 'UTC');
    const local = localParts(zone);

    const topic = String(focus || 'name, work, goals, habits, preferences, people, plans');
    // The whole (small) store, ranked here: the backend's keyword search needs every word to match
    const [stored, chat] = await Promise.all([
      getJson<{ entries?: Memory[] }>('/memory/search?q=&limit=500'),
      getJson<{ messages?: Array<{ role: string; content: string; createdAt?: string }> }>('/threads/main-chat/messages?limit=16'),
    ]);

    const entries = (stored?.entries ?? []).filter(e => e.content);
    const facts = rankMemories(uniqueMemories(entries.filter(e => !isRule(e) && !isBookkeeping(e))), topic)
      .map(e => e.content!.slice(0, 300));
    const standingRules = entries.filter(isRule)
      .map(e => e.content!.replace(/^\[RULE\]\s*/, '').slice(0, 300));
    const recent = (chat?.messages ?? []).map(m => ({
      from: m.role === 'user' ? 'user' : 'aura',
      at: m.createdAt,
      text: m.content.length > 400 ? `${m.content.slice(0, 400)}…` : m.content,
    }));

    ctx.log(`🧭 Context: ${facts.length} memories, ${standingRules.length} rules, ${recent.length} recent messages`);

    return {
      now: {
        date: local.date,
        weekday: local.weekdayName,
        time: local.time,
        timeZone: zone,
        quietHours: inQuietHours(settings),
      },
      user: {
        name: settings.userName || null,
        email: settings.userEmail || null,
        style: settings.responseStyle,
        length: settings.maxResponseLength,
        language: settings.language,
      },
      memories: facts,
      rules: standingRules,
      recentConversation: recent,
      guidance: 'Use their name if known. Continue threads from the recent conversation instead of starting over, and never repeat something you already told them there. Follow every rule.',
    };
  },
});
