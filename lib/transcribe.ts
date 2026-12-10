/**
 * Speech to text with Whisper: OpenAI's, or FreeLLMAPI's free transcription models when OpenAI isn't
 * set up or fails (same order as lib/llm.ts). Used by the chat's microphone (/api/transcribe) and
 * by WhatsApp voice notes.
 */

import { chatTargets } from './llm';

export function canTranscribe(): boolean {
  return chatTargets({ openaiModel: 'whisper-1' }).length > 0;
}

/** The text of a recording; throws with the last service's error when none could do it */
export async function transcribeAudio(audio: Blob, filename = 'audio.webm'): Promise<{ text: string; duration?: number }> {
  const targets = chatTargets({ openaiModel: 'whisper-1' })
    .map(t => ({ ...t, url: t.url.replace(/chat\/completions$/, 'audio/transcriptions') }));
  if (targets.length === 0) throw new Error('Voice transcription is not configured: add OPENAI_API_KEY or FREELLMAPI_API_KEY.');

  let lastError = 'Unknown error';
  for (const target of targets) {
    const form = new FormData();
    form.append('file', audio, filename);
    form.append('model', target.name === 'openai' ? 'whisper-1' : 'auto');
    form.append('response_format', 'json');
    const response = await fetch(target.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${target.key}` },
      body: form,
      signal: AbortSignal.timeout(120_000),
    }).catch((err: Error) => {
      lastError = err.message;
      return null;
    });
    if (!response) continue;
    if (!response.ok) {
      const error = await response.json().catch(() => ({})) as { error?: { message?: string } };
      lastError = error.error?.message || `${target.name} answered ${response.status}`;
      console.error(`[Transcribe] ${target.name} error:`, lastError);
      continue;
    }
    const result = await response.json() as { text?: string; duration?: number };
    return { text: result.text || '', duration: result.duration };
  }
  throw new Error(lastError);
}
