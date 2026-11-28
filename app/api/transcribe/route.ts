import { NextRequest, NextResponse } from 'next/server';
import { chatTargets } from '@/lib/llm';

/**
 * POST /api/transcribe - Transcribe audio to text with Whisper: OpenAI's, or FreeLLMAPI's free
 * transcription models when OpenAI isn't set up or fails (same order as lib/llm.ts)
 *
 * Expects: multipart/form-data with 'audio' file
 * Returns: { text: string }
 */
export async function POST(req: NextRequest) {
  const targets = chatTargets({ openaiModel: 'whisper-1' })
    .map(t => ({ ...t, url: t.url.replace(/chat\/completions$/, 'audio/transcriptions') }));

  if (targets.length === 0) {
    return NextResponse.json({
      error: 'Voice transcription not configured. Add OPENAI_API_KEY, or connect FreeLLMAPI (FREELLMAPI_API_KEY).'
    }, { status: 503 });
  }

  try {
    const formData = await req.formData();
    const audioFile = formData.get('audio') as File | null;
    
    if (!audioFile) {
      return NextResponse.json({ error: 'No audio file provided' }, { status: 400 });
    }

    // Validate file type
    const validTypes = ['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/m4a', 'audio/ogg'];
    if (!validTypes.some(t => audioFile.type.startsWith(t.split('/')[0]))) {
      return NextResponse.json({ error: 'Invalid audio format' }, { status: 400 });
    }

    // Validate file size (max 25MB for Whisper)
    if (audioFile.size > 25 * 1024 * 1024) {
      return NextResponse.json({ error: 'Audio file too large (max 25MB)' }, { status: 400 });
    }

    // The first service that transcribes it wins
    let lastError = 'Unknown error';
    for (const target of targets) {
      const whisperFormData = new FormData();
      whisperFormData.append('file', audioFile, audioFile.name || 'audio.webm');
      whisperFormData.append('model', target.name === 'openai' ? 'whisper-1' : 'auto');
      whisperFormData.append('response_format', 'json');

      const response = await fetch(target.url, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${target.key}` },
        body: whisperFormData,
      }).catch((err: Error) => {
        lastError = err.message;
        return null;
      });
      if (!response) continue;

      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        lastError = error.error?.message || `${target.name} answered ${response.status}`;
        console.error(`[Transcribe] ${target.name} error:`, lastError);
        continue;
      }

      const result = await response.json();
      return NextResponse.json({
        text: result.text || '',
        duration: result.duration,
      });
    }

    return NextResponse.json({
      error: 'Transcription failed',
      details: lastError,
    }, { status: 502 });
  } catch (err) {
    console.error('[Transcribe] Error:', err);
    return NextResponse.json({ error: 'Failed to process audio' }, { status: 500 });
  }
}
