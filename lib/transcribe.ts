/**
 * Speech to text with Whisper: OpenAI's, then Groq's (free, with GROQ_API_KEY), then FreeLLMAPI's free
 * transcription models. AURA_MODEL_PROVIDER=freellmapi tries FreeLLMAPI first, and `free` leaves OpenAI
 * out (lib/llm.ts). Used by the chat's microphone (/api/transcribe) and by WhatsApp voice notes.
 */

import { isRealValue } from './integrations';
import { chatTargets } from './llm';

interface Service { name: string; url: string; key: string; model: string }

/** The services set up, in the order to try them */
function services(): Service[] {
  const list: Service[] = chatTargets({ openaiModel: 'whisper-1' }).map(t => ({
    name: t.name, key: t.key, url: t.url.replace(/chat\/completions$/, 'audio/transcriptions'), model: t.name === 'openai' ? 'whisper-1' : 'auto',
  }));
  const groqKey = [process.env.GROQ_API_KEY, ...(process.env.GROQ_API_KEYS ?? '').split(',')].map(key => key?.trim()).find(isRealValue);
  if (groqKey) list.push({ name: 'groq', key: groqKey, url: 'https://api.groq.com/openai/v1/audio/transcriptions', model: 'whisper-large-v3-turbo' });
  // FreeLLMAPI last unless it's asked for: its free models may only take WAV files, and browsers record WebM
  const order = process.env.AURA_MODEL_PROVIDER === 'freellmapi' ? ['freellmapi', 'openai', 'groq'] : ['openai', 'groq', 'freellmapi'];
  return list.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
}

export function canTranscribe(): boolean {
  return services().length > 0;
}

/** The text of a recording; throws with the last service's error when none could do it */
export async function transcribeAudio(audio: Blob, filename = 'audio.webm'): Promise<{ text: string; duration?: number }> {
  const targets = services();
  if (targets.length === 0) throw new Error('Voice transcription is not configured: add GROQ_API_KEY (free), OPENAI_API_KEY or FREELLMAPI_API_KEY.');

  let lastError = 'Unknown error';
  for (const target of targets) {
    const form = new FormData();
    form.append('file', audio, filename);
    form.append('model', target.model);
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
    return { text: result.text?.trim() || '', duration: result.duration };
  }
  throw new Error(lastError);
}
