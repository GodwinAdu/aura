/**
 * POST /api/speak { text, speed? } → audio: Aura's reply in a natural voice (lib/speech.ts).
 * 501 when no voice service is set up and 502 when they all fail, so the browser uses its own voice.
 */

import { NextRequest, NextResponse } from 'next/server';
import { synthesize } from '@/lib/speech';

export async function POST(req: NextRequest) {
  const { text, speed } = await req.json().catch(() => ({})) as { text?: unknown; speed?: unknown };
  const result = await synthesize(String(text ?? ''), { speed: Number(speed) || 1 });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  // When the voice isn't already at that speed, the browser speeds up playback instead
  return new Response(result.body, {
    headers: { 'Content-Type': result.type, 'Cache-Control': 'no-store', 'X-Speed-Applied': result.speedApplied ? '1' : '0' },
  });
}
