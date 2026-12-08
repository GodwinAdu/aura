/**
 * POST /api/speak { text } → audio: Aura's reply in a natural voice.
 *
 * OpenAI text to speech, or FreeLLMAPI's free speech models (same order as chat: lib/llm.ts, so
 * AURA_MODEL_PROVIDER=freellmapi tries FreeLLMAPI first). 501 when neither is set up, and 502 when
 * both fail, so the browser uses its own voice instead.
 *
 * AURA_TTS_MODEL (default gpt-4o-mini-tts) and AURA_TTS_VOICE (default coral) choose OpenAI's voice.
 */

import { NextRequest, NextResponse } from 'next/server';
import { speechText } from '@/lib/speech-text';
import { chatTargets } from '@/lib/llm';

const INSTRUCTIONS = 'Speak warmly and gently, like a caring friend who is glad to help. Natural, unhurried pace; never robotic.';

interface Attempt { url: string; key: string; model: string; voice: string; format: 'mp3' | 'wav'; label: string }

/** What to try, in order */
function attempts(): Attempt[] {
  const list: Attempt[] = [];
  for (const target of chatTargets({ openaiModel: 'tts' })) {
    const url = target.url.replace(/chat\/completions$/, 'audio/speech');
    if (target.name === 'openai') {
      list.push({ url, key: target.key, model: process.env.AURA_TTS_MODEL || 'gpt-4o-mini-tts', voice: process.env.AURA_TTS_VOICE || 'coral', format: 'mp3', label: 'openai' });
      // An account without the newer model: the classic one
      if (!process.env.AURA_TTS_MODEL) list.push({ url, key: target.key, model: 'tts-1', voice: 'nova', format: 'mp3', label: 'openai tts-1' });
    } else {
      // FreeLLMAPI's free speech providers return WAV
      list.push({ url, key: target.key, model: 'auto', voice: process.env.AURA_TTS_VOICE || 'coral', format: 'wav', label: 'freellmapi' });
    }
  }
  return list;
}

export async function POST(req: NextRequest) {
  const tries = attempts();
  if (tries.length === 0) return NextResponse.json({ error: 'Natural voice needs OPENAI_API_KEY or FREELLMAPI_API_KEY' }, { status: 501 });

  const { text } = await req.json().catch(() => ({})) as { text?: unknown };
  const input = speechText(String(text ?? ''));
  if (!input) return NextResponse.json({ error: 'Nothing to say' }, { status: 400 });

  let lastError = 'Could not make speech';
  for (const t of tries) {
    try {
      const res = await fetch(t.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${t.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: t.model, voice: t.voice, input, response_format: t.format,
          ...(t.model.startsWith('gpt-') && { instructions: INSTRUCTIONS }),
        }),
        signal: AbortSignal.timeout(60_000),
      });
      if (res.ok && res.body) {
        return new Response(res.body, { headers: { 'Content-Type': t.format === 'wav' ? 'audio/wav' : 'audio/mpeg', 'Cache-Control': 'no-store' } });
      }
      const err = await res.json().catch(() => ({})) as { error?: { message?: string } };
      lastError = err.error?.message || `${t.label} answered ${res.status}`;
      console.error(`[Speak] ${t.label}:`, res.status, lastError);
    } catch (err) {
      lastError = (err as Error).message;
    }
  }
  return NextResponse.json({ error: lastError }, { status: 502 });
}
