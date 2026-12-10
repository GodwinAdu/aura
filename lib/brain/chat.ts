/**
 * One chat turn: load the conversation, run Aura's agent loop on the new message, save both
 * messages (unless Settings → Store conversations is off) with notes of what Aura looked up.
 * Used by the streaming and the plain chat routes.
 */

import { runAgent, type RunResult } from './loop';
import { loadHistory, saveMessage, saveToolNotes } from './history';
import { getSettings } from '../settings';

export function threadIdFrom(value: unknown): string {
  return typeof value === 'string' && /^[\w.-]{1,120}$/.test(value)
    ? value
    : `thread_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export async function chatTurn(options: {
  threadId: string;
  input: string;
  onText?: (piece: string) => void;
  onStatus?: (status: string) => void;
  signal?: AbortSignal;
  /** The reply will be heard, not read (hands-free, voice notes) */
  voice?: boolean;
}): Promise<RunResult & { reply: string }> {
  const [history, settings] = await Promise.all([loadHistory(options.threadId), getSettings()]);
  const store = settings.storeConversations !== false;
  if (store) await saveMessage(options.threadId, 'user', options.input);

  const result = await runAgent({
    mode: 'chat',
    input: options.input,
    history,
    signal: options.signal,
    onText: options.onText,
    onStatus: options.onStatus,
    voice: options.voice,
  });

  const reply = result.text.trim() || "I'm here. Could you say that another way?";
  if (!result.text.trim()) options.onText?.(reply);
  if (store) {
    const id = await saveMessage(options.threadId, 'assistant', reply);
    if (id && result.tools.length > 0) await saveToolNotes(options.threadId, id, result.tools).catch(() => {});
  }
  return { ...result, reply };
}
