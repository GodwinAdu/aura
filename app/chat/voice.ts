'use client';

/**
 * Voice in the chat, built so someone who can't see the screen can use Aura fully:
 * - Aura's replies read aloud in a natural voice (/api/speak; the browser's own voice when that
 *   isn't set up), at the speed the user chose
 * - hands-free conversation: listen until the user pauses, send, read the reply, listen again
 * - short sounds for "listening", "got it" and "ending", so they know what's happening without looking
 * - spoken commands: "stop" / "goodbye" ends, "repeat that" says the last reply again
 * - interrupting: stopping the speech (button or Escape) goes straight back to listening
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { speechText } from '@/lib/speech-text';

let current: { stop: () => void } | null = null;

/** Stops whatever Aura is saying */
export function stopSpeaking(): void {
  current?.stop();
  current = null;
}

function speakWithBrowser(text: string, speed: number): Promise<void> {
  return new Promise(resolve => {
    if (!('speechSynthesis' in window)) return resolve();
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = speed;
    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();
    current = { stop: () => { window.speechSynthesis.cancel(); resolve(); } };
    window.speechSynthesis.speak(utterance);
  });
}

/** Says a message at `speed` (1 normal); resolves when it's finished or stopped */
export async function speak(markdown: string, speed = 1): Promise<void> {
  stopSpeaking();
  const text = speechText(markdown);
  if (!text) return;
  let stopped = false;
  current = { stop: () => { stopped = true; } };
  try {
    const res = await fetch('/api/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, speed }) });
    if (stopped) return;
    if (!res.ok) return speakWithBrowser(text, speed);
    const applied = res.headers.get('X-Speed-Applied') === '1';
    const url = URL.createObjectURL(await res.blob());
    if (stopped) { URL.revokeObjectURL(url); return; }
    const audio = new Audio(url);
    if (!applied) audio.playbackRate = speed;
    await new Promise<void>(resolve => {
      const done = () => { URL.revokeObjectURL(url); resolve(); };
      audio.onended = done;
      audio.onerror = done;
      current = { stop: () => { audio.pause(); done(); } };
      audio.play().catch(done);
    });
  } catch {
    if (!stopped) return speakWithBrowser(text, speed);
  }
}

/** Short sounds, so the user knows what's happening without seeing the screen */
export function cue(kind: 'listening' | 'heard' | 'end'): void {
  try {
    const context = new AudioContext();
    const notes = { listening: [523, 784], heard: [659], end: [784, 523] }[kind];
    notes.forEach((freq, i) => {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = context.currentTime + i * 0.12;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.15, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.11);
      osc.connect(gain).connect(context.destination);
      osc.start(start);
      osc.stop(start + 0.12);
    });
    setTimeout(() => context.close().catch(() => {}), 600);
  } catch { /* no audio: nothing to do */ }
}

/** What a spoken turn asks of hands-free itself, if anything */
export function voiceCommand(text: string): 'end' | 'repeat' | null {
  const t = text.toLowerCase().replace(/^🎤\s*/, '').replace(/[.!?,]/g, '').trim();
  if (/^(stop|stop listening|goodbye|bye|bye bye|bye aura|goodbye aura|that's all|that is all|that's it|end|we're done|i'm done|thank you that's all|thanks that's all)$/.test(t)) return 'end';
  if (/^(repeat|repeat that|say that again|say it again|what did you say|pardon|come again|sorry what)$/.test(t)) return 'repeat';
  return null;
}

/** How loud counts as speech (RMS of the waveform, 0-1), and how long a pause ends a turn */
const SPEECH_LEVEL = 0.02;
const PAUSE_MS = 1500;
const WAIT_FOR_SPEECH_MS = 12_000;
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
 * Two turns in a row with nothing said end it (with a spoken goodbye, so a user who can't see the
 * screen knows Aura stopped listening).
 */
export function useHandsFree(
  send: (text: string) => Promise<string>,
  onError: (message: string) => void,
  speed = 1,
) {
  const [phase, setPhase] = useState<HandsFreePhase>('off');
  const control = useRef<AbortController | null>(null);
  const sendRef = useRef(send);
  const speedRef = useRef(speed);
  useEffect(() => { sendRef.current = send; }, [send]);
  useEffect(() => { speedRef.current = speed; }, [speed]);

  const stop = useCallback(() => {
    if (!control.current) return;
    control.current.abort();
    control.current = null;
    stopSpeaking();
    cue('end');
    setPhase('off');
  }, []);

  const start = useCallback(async () => {
    if (control.current) return;
    stopSpeaking();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      onError('I can’t use the microphone. Allow it for this site in your browser settings, then try again.');
      return;
    }
    const abort = new AbortController();
    control.current = abort;
    let silentTurns = 0;
    let lastReply = '';
    const say = async (text: string) => {
      setPhase('speaking');
      await speak(text, speedRef.current);
    };
    try {
      while (!abort.signal.aborted) {
        setPhase('listening');
        cue('listening');
        const audio = await listenOnce(stream, abort.signal);
        if (abort.signal.aborted) break;
        const text = audio ? await transcribe(audio) : '';
        if (abort.signal.aborted) break;
        if (!text) {
          if (++silentTurns >= 2) {
            await say("I'll stop listening for now. Press the talk button whenever you need me.");
            break;
          }
          continue;
        }
        silentTurns = 0;
        cue('heard');
        const command = voiceCommand(text);
        if (command === 'end') {
          await say('Okay. Talk soon.');
          break;
        }
        if (command === 'repeat') {
          await say(lastReply || "I haven't said anything yet.");
          continue;
        }
        setPhase('thinking');
        const reply = await sendRef.current(text);
        if (abort.signal.aborted) break;
        if (reply) {
          lastReply = reply;
          await say(reply);
        }
      }
    } catch (err) {
      onError((err as Error).message);
      await speak(`Sorry, something went wrong: ${(err as Error).message}`, speedRef.current).catch(() => {});
    } finally {
      stream.getTracks().forEach(t => t.stop());
      if (control.current === abort) {
        control.current = null;
        cue('end');
      }
      setPhase('off');
    }
  }, [onError]);

  useEffect(() => () => { control.current?.abort(); stopSpeaking(); }, []);
  return { phase, start, stop };
}
