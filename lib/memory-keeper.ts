/**
 * Aura learns about the user from what they write in chat. Lasting facts (people, work, goals,
 * preferences, routines, health, money) are pulled out of new messages with one model call (gpt-4o,
 * or free models through FreeLLMAPI; see lib/llm.ts) and saved to memory, where the Memory page
 * shows them and the user can correct or forget each one.
 *
 * Runs in code from the `memory-keeper` trigger's gate every 10 minutes, and only calls the model
 * when the user has written something new. Settings → "Learn about me from our chats" turns it off.
 */

import { storageGet, storageSet } from './storage';
import { getSettings, localParts } from './settings';
import { chatJson, hasChatModel } from './llm';
import { isRule, uniqueMemories } from './memory-rank';
import { visibleMemories } from './memory-categories';

const STATE_KEY = 'memory_keeper_state';
/** On the first run, look back this far */
const FIRST_LOOKBACK_DAYS = 14;
const MAX_MESSAGES = 60;

export const FACT_CATEGORIES = ['about', 'people', 'goals', 'preferences', 'health', 'work', 'money'] as const;
export type FactCategory = typeof FACT_CATEGORIES[number];

export interface LearnedFact {
  content: string;
  category: FactCategory;
  /** Id of a known fact this one updates */
  replaces: string | null;
}

export interface ChatLine {
  threadId: string;
  role: string;
  content: string;
  createdAt: string;
}

interface KnownFact { id: string; content: string }

const backendUrl = () => process.env.KERNOVA_URL || 'http://127.0.0.1:4555';

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${backendUrl()}${path}`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
  return res.json() as Promise<T>;
}

/** Chat messages (user and assistant) written after `since`, oldest first; trigger threads are skipped */
export async function messagesSince(since: string): Promise<ChatLine[]> {
  const { threads = [] } = await getJson<{ threads?: Array<{ id: string; updatedAt?: string }> }>('/threads');
  const lines: ChatLine[] = [];
  for (const thread of threads) {
    if (thread.id.startsWith('trigger_')) continue;
    if (thread.updatedAt && thread.updatedAt <= since) continue;
    const { messages = [] } = await getJson<{ messages?: Array<{ role: string; content: string; createdAt?: string }> }>(
      `/threads/${encodeURIComponent(thread.id)}/messages?limit=40`,
    );
    for (const m of messages) {
      if (m.createdAt && m.createdAt > since && m.content?.trim()) {
        lines.push({ threadId: thread.id, role: m.role, content: m.content, createdAt: m.createdAt });
      }
    }
  }
  return lines.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-MAX_MESSAGES);
}

const INSTRUCTIONS = `You keep the long-term memory of Aura, a personal AI assistant, about its user.

From NEW MESSAGES, list lasting facts about the user worth remembering for months: who they are and where they live, what they like to be called and how they like Aura to talk to them, the people in their life (names and relationships), their work and projects, goals and plans (with dates), preferences and dislikes, routines, health and habits, and money matters.

Rules:
- Only facts in the user's own words. The Aura text in brackets is only there to show what a short answer means ("Ghana" in reply to "where are you located?"); never take facts from it.
- Skip passing states ("I'm tired", "I'm hungry"), questions, small talk, and requests to Aura ("remind me to…", "check my email").
- Skip one-off schedule items (today's meetings, events, appointments). Keep plans the user states themselves only when they matter beyond today ("I'm getting married in June").
- Skip anything KNOWN FACTS already says, fully or partly, even in other words. A message that agrees with a known fact adds nothing ("Ghana" when a known fact says Kumasi). Add only what's genuinely new.
- Use "replaces" only when the new fact makes a known fact wrong (they moved away, changed jobs, a date changed): return the new fact, written to say what changed ("Godwin left Hapaspace and now works at MTN"), with the known fact's id in "replaces". Never replace a fact with a vaguer one. Otherwise "replaces" is null.
- One fact per item: a short standalone sentence in the third person, using the user's name if you know it, else "The user". For example: "Godwin's sister Akosua is a nurse in Accra."
- Turn relative dates into absolute ones using TODAY.
- Return an empty list when there's nothing worth keeping. Most messages have nothing.`;

/** Asks the model which lasting facts the new messages contain */
export async function extractFacts(
  lines: ChatLine[],
  known: KnownFact[],
  options: { apiKey?: string; today: string; userName?: string; model?: string },
): Promise<LearnedFact[]> {
  // Only the user's messages, each with the Aura message it answered (if any) as context. Aura's
  // own messages (briefings, calendar lists) would otherwise be mistaken for facts about the user
  const userMessages = lines.flatMap((line, i) => {
    if (line.role !== 'user') return [];
    const before = lines.slice(0, i).reverse().find(l => l.threadId === line.threadId);
    const context = before && before.role !== 'user' ? `  [in reply to Aura: "${before.content.replace(/\s+/g, ' ').slice(0, 200)}"]` : '';
    return [`- ${line.content.slice(0, 600)}${context}`];
  });

  const prompt = [
    `TODAY: ${options.today}`,
    options.userName ? `USER'S NAME: ${options.userName}` : '',
    `KNOWN FACTS:\n${known.length ? known.map(k => `[${k.id}] ${k.content}`).join('\n') : '(none)'}`,
    `NEW MESSAGES FROM THE USER:\n${userMessages.join('\n')}`,
  ].filter(Boolean).join('\n\n');

  // OpenAI first, then FreeLLMAPI (see lib/llm.ts)
  const parsed = await chatJson<{ facts?: LearnedFact[] }>({
    system: INSTRUCTIONS,
    user: prompt,
    openaiModel: options.model ?? 'gpt-4o',
    ...(options.apiKey && { openaiKey: options.apiKey }),
    schemaName: 'facts',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['facts'],
      properties: {
        facts: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['content', 'category', 'replaces'],
            properties: {
              content: { type: 'string' },
              category: { type: 'string', enum: [...FACT_CATEGORIES] },
              replaces: { type: ['string', 'null'] },
            },
          },
        },
      },
    },
  });
  return (parsed.facts ?? []).filter(f => f.content?.trim() && FACT_CATEGORIES.includes(f.category));
}

/**
 * Learns from messages written since the last run and saves new facts. Returns how many it saved.
 * When the model call fails, the messages are tried again next time.
 */
export async function learnFromConversations(now = new Date()): Promise<number> {
  // Any model will do: OpenAI, or free models through FreeLLMAPI
  if (!hasChatModel()) return 0;

  const state = await storageGet<{ lastSeenAt?: string }>(STATE_KEY);
  const since = state?.lastSeenAt ?? new Date(now.getTime() - FIRST_LOOKBACK_DAYS * 86_400_000).toISOString();
  const lines = await messagesSince(since);
  if (lines.length === 0) return 0;
  const newest = lines[lines.length - 1].createdAt;

  if (!lines.some(l => l.role === 'user')) {
    await storageSet(STATE_KEY, { lastSeenAt: newest });
    return 0;
  }

  const { entries = [] } = await getJson<{ entries?: Array<{ id: string; content: string; tags?: string[] }> }>('/memory/search?q=&limit=500');
  const known = uniqueMemories(visibleMemories(entries).filter(e => !isRule(e))).map(e => ({ id: e.id, content: e.content }));
  const settings = await getSettings();
  const facts = await extractFacts(lines, known, {
    today: `${localParts(String(settings.timezone || 'UTC'), now).weekdayName}, ${localParts(String(settings.timezone || 'UTC'), now).date}`,
    userName: String(settings.userName || '') || undefined,
  });

  const knownText = new Set(known.map(k => k.content.trim().toLowerCase()));
  // Only facts learned here are removed when a newer one replaces them. Facts the user or Aura
  // saved some other way are never deleted automatically: the update is added next to them, and
  // the user can tidy up on the Memory page
  const replaceable = new Set(entries.filter(e => e.tags?.includes('learned')).map(e => e.id));
  let saved = 0;
  for (const fact of facts) {
    const content = fact.content.trim();
    if (knownText.has(content.toLowerCase())) continue;
    const res = await fetch(`${backendUrl()}/memory`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content,
        tags: [fact.category, 'learned'],
        metadata: { category: fact.category, source: 'learned-from-chat', learnedAt: now.toISOString() },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) continue;
    saved++;
    knownText.add(content.toLowerCase());
    if (fact.replaces && replaceable.has(fact.replaces)) {
      await fetch(`${backendUrl()}/memory/${encodeURIComponent(fact.replaces)}`, { method: 'DELETE', signal: AbortSignal.timeout(15_000) });
      replaceable.delete(fact.replaces);
    }
  }

  await storageSet(STATE_KEY, { lastSeenAt: newest });
  if (saved > 0) console.log(`  [memory-keeper] Learned ${saved} new fact${saved === 1 ? '' : 's'} from chat`);
  return saved;
}
