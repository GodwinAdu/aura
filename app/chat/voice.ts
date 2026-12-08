'use client';

/**
 * Voice in the chat: Aura's replies read aloud in a natural voice (/api/speak, the browser's own
 * voice when that isn't set up), and hands-free conversation: listen until the user pauses,
 * transcribe, send, read the reply, listen again.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { speechText } from '@/lib/speech-text';

let current: { stop: () => void } | null = null;

/** Stops whatever Aura is saying */
export function stopSpeaking(): void {
  current?.stop();
  current = null;
}

function speakWithBrowser(text: string): Promise<void> {
  return new Promise(resolve => {
    if (!('speechSynthesis' in window)) return resolve();
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();
    current = { stop: () => { window.speechSynthesis.cancel(); resolve(); } };
    window.speechSynthesis.speak(utterance);
  });
}

/** Says a message; resolves when it's finished (or stopped) */
export async function speak(markdown: string): Promise<void> {
  stopSpeaking();
  const text = speechText(markdown);
  if (!text) return;
  try {
    const res = await fetch('/api/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
    if (!res.ok) return speakWithBrowser(text);
    const url = URL.createObjectURL(await res.blob());
    const audio = new Audio(url);
    await new Promise<void>(resolve => {
      const done = () => { URL.revokeObjectURL(url); resolve(); };
      audio.onended = done;
      audio.onerror = done;
      current = { stop: () => { audio.pause(); done(); } };
      audio.play().catch(done);
    });
  } catch {
    return speakWithBrowser(text);
  }
}

/** How loud counts as speech (RMS of the waveform, 0-1), and how long a pause ends a turn */
const SPEECH_LEVEL = 0.02;
const PAUSE_MS = 1500;
const WAIT_FOR_SPEECH_MS = 10_000;
const MAX_TURN_MS = 90_000;

/** Records one turn: starts with the user's voice, ends at a pause. null when they said nothing */
async function listenOnce(stream: MediaStream, signal: AbortSignal): Promise<Blob | null> {
  const type = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
  const recorder = new MediaRecorder(stream, { mimeType: type });
  const chunks: Blob[] = [];
  recorder.ondataavailable = e => chunks.push(e.data);

  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);

  return new Promise(resolve => {
    const started = Date.now();
    let heard = false;
    let lastVoice = 0;
    const finish = () => {
      clearInterval(timer);
      signal.removeEventListener('abort', finish);
      recorder.onstop = () => {
        context.close().catch(() => {});
        resolve(heard && !signal.aborted ? new Blob(chunks, { type }) : null);
      };
      if (recorder.state !== 'inactive') recorder.stop();
      else recorder.onstop(new Event('stop'));
    };
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(samples.reduce((s, v) => s + v * v, 0) / samples.length);
      const now = Date.now();
      if (rms > SPEECH_LEVEL) { heard = true; lastVoice = now; }
      if (heard && now - lastVoice > PAUSE_MS) finish();
      else if (!heard && now - started > WAIT_FOR_SPEECH_MS) finish();
      else if (now - started > MAX_TURN_MS) finish();
    }, 100);
    signal.addEventListener('abort', finish);
    recorder.start(250);
  });
}

async function transcribe(audio: Blob): Promise<string> {
  const form = new FormData();
  form.append('audio', audio, audio.type.includes('mp4') ? 'turn.mp4' : 'turn.webm');
  const res = await fetch('/api/transcribe', { method: 'POST', body: form });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Transcription failed');
  return String((await res.json()).text ?? '').trim();
}

export type HandsFreePhase = 'off' | 'listening' | 'thinking' | 'speaking';

/**
 * Hands-free conversation. `send` posts what the user said and resolves with Aura's reply.
 * Two turns in a row with nothing said turn it off, so it doesn't listen forever.
 */
export function useHandsFree(send: (text: string) => Promise<string>, onError: (message: string) => void) {
  const [phase, setPhase] = useState<HandsFreePhase>('off');
  const control = useRef<AbortController | null>(null);
  const sendRef = useRef(send);
  useEffect(() => { sendRef.current = send; }, [send]);

  const stop = useCallback(() => {
    control.current?.abort();
    control.current = null;
    stopSpeaking();
    setPhase('off');
  }, []);

  const start = useCallback(async () => {
    if (control.current) return;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      onError('Could not access the microphone');
      return;
    }
    const abort = new AbortController();
    control.current = abort;
    let silentTurns = 0;
    try {
      while (!abort.signal.aborted) {
        setPhase('listening');
        const audio = await listenOnce(stream, abort.signal);
        if (abort.signal.aborted) break;
        const text = audio ? await transcribe(audio) : '';
        if (!text) {
          if (++silentTurns >= 2) break;
          continue;
        }
        silentTurns = 0;
        setPhase('thinking');
        const reply = await sendRef.current(text);
        if (abort.signal.aborted) break;
        if (reply) {
          setPhase('speaking');
          await speak(reply);
        }
      }
    } catch (err) {
      onError((err as Error).message);
    } finally {
      stream.getTracks().forEach(t => t.stop());
      if (control.current === abort) control.current = null;
      setPhase('off');
    }
  }, [onError]);

  useEffect(() => () => { control.current?.abort(); stopSpeaking(); }, []);
  return { phase, start, stop };
}
