/**
 * Text to speech for Aura's voice: OpenAI's voices, or FreeLLMAPI's free speech models (same order as
 * chat: lib/llm.ts, so AURA_MODEL_PROVIDER=freellmapi tries FreeLLMAPI first). Used by /api/speak
 * (the web chat) and by WhatsApp voice replies.
 *
 * AURA_TTS_MODEL (default gpt-4o-mini-tts) and AURA_TTS_VOICE (default coral) choose OpenAI's voice.
 */

import { chatTargets } from './llm';
import { speechText } from './speech-text';

const INSTRUCTIONS = 'Speak warmly and gently, like a caring friend who is glad to help. Clear and natural; never robotic.';

export type AudioFormat = 'mp3' | 'opus' | 'wav';
export const AUDIO_TYPES: Record<AudioFormat, string> = { mp3: 'audio/mpeg', opus: 'audio/ogg', wav: 'audio/wav' };

interface Attempt { url: string; key: string; model: string; voice: string; format: AudioFormat; label: string }

/** What to try, in order. `formats`: the formats the caller can use, best first */
function attempts(formats: AudioFormat[]): Attempt[] {
  const list: Attempt[] = [];
  for (const target of chatTargets({ openaiModel: 'tts' })) {
    const url = target.url.replace(/chat\/completions$/, 'audio/speech');
    if (target.name === 'openai') {
      // OpenAI makes any of the formats
      const format = formats[0];
      list.push({ url, key: target.key, model: process.env.AURA_TTS_MODEL || 'gpt-4o-mini-tts', voice: process.env.AURA_TTS_VOICE || 'coral', format, label: 'openai' });
      // An account without the newer model: the classic one
      if (!process.env.AURA_TTS_MODEL) list.push({ url, key: target.key, model: 'tts-1', voice: 'nova', format, label: 'openai tts-1' });
    } else if (formats.includes('wav')) {
      // FreeLLMAPI's free speech providers only make WAV
      list.push({ url, key: target.key, model: 'auto', voice: process.env.AURA_TTS_VOICE || 'coral', format: 'wav', label: 'freellmapi' });
    }
  }
  return list;
}

export function canSpeak(formats: AudioFormat[] = ['mp3', 'wav']): boolean {
  return attempts(formats).length > 0;
}

export type SpeechResult =
  | { ok: true; body: ReadableStream<Uint8Array>; type: string; format: AudioFormat; /** The voice itself is at `speed` */ speedApplied: boolean }
  | { ok: false; status: 400 | 501 | 502; error: string };

/**
 * Speaks `markdown` (cleaned for the ear first). `speed` 0.25-4 (1 normal); free voices ignore it,
 * and the browser speeds up playback instead.
 */
export async function synthesize(markdown: string, options: { formats?: AudioFormat[]; speed?: number; signal?: AbortSignal } = {}): Promise<SpeechResult> {
  const tries = attempts(options.formats ?? ['mp3', 'wav']);
  if (tries.length === 0) return { ok: false, status: 501, error: 'A natural voice needs OPENAI_API_KEY or FREELLMAPI_API_KEY' };
  const input = speechText(markdown);
  if (!input) return { ok: false, status: 400, error: 'Nothing to say' };
  const speed = Math.min(4, Math.max(0.25, Number(options.speed) || 1));

  let lastError = 'Could not make speech';
  for (const t of tries) {
    try {
      const res = await fetch(t.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${t.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: t.model, voice: t.voice, input, response_format: t.format,
          ...(t.model.startsWith('gpt-') && { instructions: INSTRUCTIONS }),
          ...(t.label !== 'freellmapi' && speed !== 1 && { speed }),
        }),
        signal: options.signal ?? AbortSignal.timeout(60_000),
      });
      if (res.ok && res.body) return { ok: true, body: res.body, type: AUDIO_TYPES[t.format], format: t.format, speedApplied: t.label !== 'freellmapi' };
      const err = await res.json().catch(() => ({})) as { error?: { message?: string } };
      lastError = err.error?.message || `${t.label} answered ${res.status}`;
      console.error(`[Speak] ${t.label}:`, res.status, lastError);
    } catch (err) {
      lastError = (err as Error).message;
    }
  }
  return { ok: false, status: 502, error: lastError };
}
