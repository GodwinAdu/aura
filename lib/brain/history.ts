/**
 * Conversations for the agent loop: earlier messages as real turns (not pasted into the new
 * message), and short notes of what Aura looked up for its recent replies, so "reply to the second
 * one" still knows which emails "the second one" was.
 *
 * Messages stay in Kernova's thread store (the chat page, the mobile app and Aura's own proactive
 * messages all use it); the notes are kept next to them in Aura's storage.
 */

import { createHash } from 'node:crypto';
import { storageGet, storageSet } from '../storage';
import type { Turn } from './model';
import type { ToolUse } from './loop';

const BACKEND = () => process.env.KERNOVA_URL || 'http://127.0.0.1:4555';

interface StoredMessage {
  id: string;
  role: string;
  content: string;
}

interface ToolNotes {
  /** The turn the notes belong to (a hash of the message and its reply: "Done." may answer many) */
  reply: string;
  notes: string;
}

const notesKey = (threadId: string) => `brain_notes:${threadId}`;
/** Only the last few replies keep notes: older lookups are stale anyway */
const KEEP_NOTES = 4;
const MAX_HISTORY_MESSAGES = 30;
const turnKey = (message: string, reply: string) => createHash('sha256').update(`${message.trim()}\0${reply.trim()}`).digest('hex').slice(0, 24);
const MAX_HISTORY_CHARS = 30_000;

export async function loadMessages(threadId: string, limit = MAX_HISTORY_MESSAGES): Promise<StoredMessage[]> {
  try {
    const res = await fetch(`${BACKEND()}/threads/${encodeURIComponent(threadId)}/messages?limit=${limit}`, { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return [];
    const data = await res.json() as { messages?: StoredMessage[] };
    return (data.messages ?? []).filter(m => typeof m.content === 'string' && (m.role === 'user' || m.role === 'assistant'));
  } catch {
    return [];
  }
}

/** Earlier messages as turns, newest kept when trimming, with lookup notes on recent replies */
export async function loadHistory(threadId: string): Promise<Turn[]> {
  return withNotes(threadId, await loadMessages(threadId));
}

/** The same, for messages Kernova already gave (an agent's `ctx.history`) */
export async function withNotes(threadId: string, messages: Array<{ role: string; content: string }>): Promise<Turn[]> {
  const notes = await storageGet<ToolNotes[]>(notesKey(threadId)).then(n => n ?? []).catch(() => [] as ToolNotes[]);
  const byReply = new Map(notes.map(n => [n.reply, n.notes]));

  const turns: Turn[] = [];
  let total = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    const asked = messages[i - 1];
    const note = m.role === 'assistant' && asked?.role === 'user' ? byReply.get(turnKey(asked.content, m.content)) : undefined;
    const content = note ? `${m.content}\n\n(Private notes, not shown to the user: ${note})` : m.content;
    total += content.length;
    if (total > MAX_HISTORY_CHARS && turns.length > 0) break;
    turns.unshift({ role: m.role as Turn['role'], content });
  }
  // Models expect a conversation to start with the user
  while (turns.length > 0 && turns[0].role !== 'user') turns.shift();
  return turns;
}

/** One line per lookup, for the next turns ("gmail inbox → [{id: 18f…, from: Ama…}]") */
export function summarizeTools(tools: ToolUse[]): string {
  const interesting = tools.filter(t => !['save-note', 'day-log', 'manage-rules'].includes(t.name) || t.args.action === 'today');
  return interesting
    .map(t => `${t.name}${t.args.action ? ` ${t.args.action}` : ''} → ${t.output.slice(0, 600)}`)
    .join(' | ')
    .slice(0, 2_500);
}

export async function saveToolNotes(threadId: string, message: string, reply: string, tools: ToolUse[]): Promise<void> {
  const notes = summarizeTools(tools);
  if (!notes) return;
  const current = await storageGet<ToolNotes[]>(notesKey(threadId)) ?? [];
  await storageSet(notesKey(threadId), [...current, { reply: turnKey(message, reply), notes }].slice(-KEEP_NOTES));
}
