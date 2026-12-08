/**
 * What Aura knows about the user, put in front of the model on every run.
 *
 * Before, chat only saw the 15 memories closest to the current message, so the user's name, family
 * or job could drop out mid-conversation, and standing rules only appeared when they happened to
 * match. Now every run gets: their local time, a profile of lasting facts (a few of each kind, newest
 * first), the memories most related to this message, all their rules, and what they've shared today.
 */

import { getSettings, localParts, type Settings } from '../settings';
import { categoryOf, visibleMemories, type MemoryWithMeta } from '../memory-categories';
import { isRule, rankMemories } from '../memory-rank';
import { dayEntries, formatEntries, pendingFollowUps, uncoveredParts } from '../day-log';
import { notConnectedNote } from '../integrations';

const BACKEND = () => process.env.KERNOVA_URL || 'http://127.0.0.1:4555';

/** Memories change rarely; a short cache keeps each message from re-reading the whole store */
let cache: { at: number; entries: MemoryWithMeta[] } | null = null;
const CACHE_MS = 30_000;

export function clearProfileCache(): void {
  cache = null;
}

async function allMemories(): Promise<MemoryWithMeta[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.entries;
  try {
    const res = await fetch(`${BACKEND()}/memory/search?q=&limit=500`, { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return cache?.entries ?? [];
    const data = await res.json() as { entries?: MemoryWithMeta[] };
    cache = { at: Date.now(), entries: (data.entries ?? []).filter(e => e.content) };
    return cache.entries;
  } catch {
    return cache?.entries ?? [];
  }
}

const newestFirst = (a: MemoryWithMeta, b: MemoryWithMeta) => (Date.parse(b.createdAt ?? '') || 0) - (Date.parse(a.createdAt ?? '') || 0);
const clip = (text: string, max = 300) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** How many lasting facts of each kind are always included */
const PER_CATEGORY: Record<string, number> = { about: 15, people: 12, preferences: 10, work: 8, goals: 8, health: 6, money: 5, other: 6 };

export interface ProfileContext {
  text: string;
  settings: Settings;
  /** The user's local date ("YYYY-MM-DD") */
  today: string;
}

/** Everything about the user for a run's system prompt. `topic` picks extra related memories */
export async function buildProfile(topic: string, toolNames: string[] = []): Promise<ProfileContext> {
  const [settings, memories, today, followUps] = await Promise.all([
    getSettings(),
    allMemories(),
    dayEntries().catch(() => []),
    pendingFollowUps().catch(() => []),
  ]);
  const zone = String(settings.timezone || 'UTC');
  const local = localParts(zone);

  const facts = visibleMemories(memories.filter(m => !isRule(m)));
  const rules = memories.filter(isRule).map(m => clip(String(m.content).replace(/^\[RULE\]\s*/, '')));

  // A few of each kind, newest first, then the ones most related to this message
  const included = new Set<MemoryWithMeta>();
  const sections: string[] = [];
  for (const [category, limit] of Object.entries(PER_CATEGORY)) {
    const items = facts.filter(m => categoryOf(m) === category).sort(newestFirst).slice(0, limit);
    items.forEach(m => included.add(m));
    if (items.length > 0) sections.push(`${category.toUpperCase()}:\n${items.map(m => `• ${clip(String(m.content))}`).join('\n')}`);
  }
  const related = rankMemories(facts.filter(m => !included.has(m)), topic, 12) as MemoryWithMeta[];
  if (related.length > 0 && topic.trim()) sections.push(`RELATED TO THIS CONVERSATION:\n${related.map(m => `• ${clip(String(m.content))}`).join('\n')}`);

  const who = [
    settings.userName && `Name: ${settings.userName}`,
    settings.userEmail && `Email: ${settings.userEmail}`,
    settings.language && settings.language !== 'en' && `Preferred language: ${settings.language}`,
    settings.responseStyle && `Tone they like: ${settings.responseStyle}`,
    settings.maxResponseLength && settings.maxResponseLength !== 'medium' && `Answer length they like: ${settings.maxResponseLength}`,
    settings.currency && `Currency: ${settings.currency}`,
  ].filter(Boolean).join('\n');

  const parts = [
    `NOW: ${local.weekdayName} ${local.date}, ${local.time} in their time zone (${zone}). Use this for "today", "tonight", "tomorrow".`,
    `ABOUT THE USER\n${who || '(Their name and details aren\'t saved yet: learn them naturally, one question at a time, and save them.)'}${sections.length ? `\n\n${sections.join('\n\n')}` : ''}`,
    `YOUR STANDING RULES (follow every time)\n${rules.length ? rules.map(r => `• ${r}`).join('\n') : '(none yet)'}`,
    `THEIR DAY SO FAR (from the day journal)\n${today.length ? formatEntries(today) : '(nothing shared yet today)'}`,
  ];
  const gaps = uncoveredParts(today, local.time);
  if (gaps.length > 0) parts.push(`PARTS OF TODAY YOU KNOW NOTHING ABOUT YET: ${gaps.join(', ')}`);
  if (followUps.length > 0) {
    parts.push(`THINGS THEY MENTIONED THAT YOU COULD ASK HOW THEY WENT\n${followUps.map(e => `• ${e.date} ${e.time}: ${e.text}`).join('\n')}`);
  }
  const missing = notConnectedNote(toolNames).trim();
  if (missing) parts.push(missing);

  return { text: parts.join('\n\n'), settings, today: local.date };
}
