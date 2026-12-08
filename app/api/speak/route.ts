/**
 * POST /api/speak { text } → audio/mpeg: Aura's reply in a natural voice (OpenAI text to speech).
 * 501 when OpenAI isn't set up, so the browser uses its own voice instead.
 *
 * AURA_TTS_MODEL (default gpt-4o-mini-tts) and AURA_TTS_VOICE (default coral) choose the voice.
 */

import { NextRequest, NextResponse } from 'next/server';
import { speechText } from '@/lib/speech-text';

const INSTRUCTIONS = 'Speak warmly and gently, like a caring friend who is glad to help. Natural, unhurried pace; never robotic.';

async function synthesize(key: string, model: string, voice: string, input: string): Promise<Response> {
  return fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model, voice, input, response_format: 'mp3',
      ...(model.startsWith('gpt-') && { instructions: INSTRUCTIONS }),
    }),
    signal: AbortSignal.timeout(60_000),
  });
}

export async function POST(req: NextRequest) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return NextResponse.json({ error: 'Natural voice needs OPENAI_API_KEY' }, { status: 501 });

  const { text } = await req.json().catch(() => ({})) as { text?: unknown };
  const input = speechText(String(text ?? ''));
  if (!input) return NextResponse.json({ error: 'Nothing to say' }, { status: 400 });

  try {
    let res = await synthesize(key, process.env.AURA_TTS_MODEL || 'gpt-4o-mini-tts', process.env.AURA_TTS_VOICE || 'coral', input);
    // An account without the newer model: the classic one
    if (!res.ok && !process.env.AURA_TTS_MODEL) res = await synthesize(key, 'tts-1', 'nova', input);
    if (!res.ok || !res.body) {
      const err = await res.json().catch(() => ({})) as { error?: { message?: string } };
      console.error('[Speak]', res.status, err.error?.message ?? '');
      return NextResponse.json({ error: err.error?.message || 'Could not make speech' }, { status: 502 });
    }
    return new Response(res.body, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' } });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
