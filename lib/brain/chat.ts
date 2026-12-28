/**
 * One chat turn, asked of Aura's Kernova agent (agents/assistant.agent.ts), which loads the
 * conversation, thinks, and saves both messages (unless Settings → Store conversations is off).
 * Used by the web and mobile chat routes and by WhatsApp.
 */

import { askAgent } from './client';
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
}): Promise<{ reply: string }> {
  const settings = await getSettings();
  const keep = settings.storeConversations !== false;
  const reply = await askAgent('assistant', {
    input: options.input,
    threadId: options.threadId,
    store: keep,
    context: { voice: options.voice === true, keep },
    onText: options.onText,
    onStatus: options.onStatus,
    signal: options.signal,
  });
  return { reply };
}
