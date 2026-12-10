import { NextRequest, NextResponse } from 'next/server';
import { canTranscribe, transcribeAudio } from '@/lib/transcribe';

/**
 * POST /api/transcribe - Transcribe audio to text with Whisper: OpenAI's, or FreeLLMAPI's free
 * transcription models when OpenAI isn't set up or fails (same order as lib/llm.ts)
 *
 * Expects: multipart/form-data with 'audio' file
 * Returns: { text: string }
 */
export async function POST(req: NextRequest) {
  if (!canTranscribe()) {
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

    try {
      return NextResponse.json(await transcribeAudio(audioFile, audioFile.name || 'audio.webm'));
    } catch (err) {
      return NextResponse.json({ error: 'Transcription failed', details: (err as Error).message }, { status: 502 });
    }
  } catch (err) {
    console.error('[Transcribe] Error:', err);
    return NextResponse.json({ error: 'Failed to process audio' }, { status: 500 });
  }
}
