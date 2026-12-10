/**
 * Talking to Aura on WhatsApp.
 *
 * Messages from the user's own number (Settings → WhatsApp → "Your WhatsApp number") go through
 * Aura's agent loop in the main chat, so WhatsApp and the app are one conversation; voice notes are
 * transcribed first. Messages from anyone else are only stored, never acted on: a stranger can't
 * give Aura instructions. With "Send Aura's messages to WhatsApp too" on, what Aura sends on its own
 * (check-ins, briefings, reminders) also goes to WhatsApp.
 *
 * WhatsApp only delivers free-form messages within 24 hours of the user's last message to the
 * business number; outside that window Meta refuses them (Aura then still has the app and push).
 */

import { getSettings } from './settings';
import { storageGet, storageSet } from './storage';
import { transcribeAudio } from './transcribe';
import { synthesize } from './speech';
import { configured } from './integrations';

const GRAPH = 'https://graph.facebook.com/v18.0';
/** WhatsApp's limit is 4096 characters a message */
const MAX_TEXT = 4000;
const SEEN_KEY = 'whatsapp_handled_ids';
const LAST_INBOUND_KEY = 'whatsapp_last_inbound_at';

export function whatsappConfigured(): boolean {
  return configured('WHATSAPP_TOKEN', 'WHATSAPP_PHONE_ID');
}

/** Digits only, without a leading + or 00 ("+233 24 123 4567" → "233241234567") */
export function normalizeNumber(value: unknown): string {
  return String(value ?? '').replace(/\D/g, '').replace(/^00/, '');
}

/** The user's own WhatsApp number, if they set it */
export async function ownerNumber(): Promise<string> {
  const settings = await getSettings();
  return normalizeNumber(settings.whatsappNumber || process.env.WHATSAPP_OWNER_NUMBER || '');
}

/** Markdown from the agent as WhatsApp formatting (*bold*, _italic_, no headings or links syntax) */
export function toWhatsAppText(markdown: string): string {
  return markdown
    .replace(/\[\[draft:[A-Za-z0-9_-]+\]\]/g, '✉️ _A reply draft is ready: say "send it", or open Aura to edit it._')
    .replace(/\[\[approval:[A-Za-z0-9_-]+\]\]/g, '✅ _Reply "approve" to go ahead, or "no" to skip._')
    // Bold is held in a placeholder so the italic step below doesn't take it for *italic*
    .replace(/^#{1,6}\s+(.+)$/gm, '\u0001$1\u0001')
    .replace(/\*\*(.+?)\*\*/g, '\u0001$1\u0001')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\*([^*\n]+)\*/g, '_$1_')
    .replace(/\u0001/g, '*')
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Splits text into pieces WhatsApp accepts, at paragraph or line breaks where possible */
export function chunkText(text: string, max = MAX_TEXT): string[] {
  const pieces: string[] = [];
  let rest = text;
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n\n', max);
    if (cut < max / 2) cut = rest.lastIndexOf('\n', max);
    if (cut < max / 2) cut = rest.lastIndexOf(' ', max);
    if (cut < max / 2) cut = max;
    pieces.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}

/** Sends a text; false when WhatsApp isn't set up or Meta refuses (e.g. outside the 24-hour window) */
export async function sendWhatsAppText(to: string, markdown: string): Promise<boolean> {
  if (!whatsappConfigured() || !to) return false;
  for (const body of chunkText(toWhatsAppText(markdown))) {
    try {
      const res = await fetch(`${GRAPH}/${process.env.WHATSAPP_PHONE_ID}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'text', text: { preview_url: false, body } }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({})) as { error?: { message?: string; code?: number } };
        console.error(`[WhatsApp] Send failed (${res.status}${err.error?.code ? `, code ${err.error.code}` : ''}): ${err.error?.message ?? ''}`);
        return false;
      }
    } catch (err) {
      console.error('[WhatsApp] Send failed:', (err as Error).message);
      return false;
    }
  }
  return true;
}

/**
 * Sends Aura's reply as a voice note (for a voice note, so someone who can't read the screen gets an
 * answer they can hear). False when no voice service makes a format WhatsApp plays (OGG/Opus, MP3).
 */
export async function sendWhatsAppVoice(to: string, markdown: string): Promise<boolean> {
  if (!whatsappConfigured() || !to) return false;
  const settings = await getSettings();
  const speech = await synthesize(markdown, { formats: ['opus', 'mp3'], speed: Number(settings.voiceSpeed) || 1 });
  if (!speech.ok) return false;
  try {
    const audio = new Blob([await new Response(speech.body).arrayBuffer()], { type: speech.type });
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', speech.type);
    form.append('file', audio, speech.format === 'opus' ? 'aura.ogg' : 'aura.mp3');
    const upload = await fetch(`${GRAPH}/${process.env.WHATSAPP_PHONE_ID}/media`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` },
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
    const { id } = await upload.json().catch(() => ({})) as { id?: string };
    if (!upload.ok || !id) {
      console.error(`[WhatsApp] Voice upload failed (${upload.status})`);
      return false;
    }
    const sent = await fetch(`${GRAPH}/${process.env.WHATSAPP_PHONE_ID}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'audio', audio: { id } }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!sent.ok) console.error(`[WhatsApp] Voice send failed (${sent.status})`);
    return sent.ok;
  } catch (err) {
    console.error('[WhatsApp] Voice reply failed:', (err as Error).message);
    return false;
  }
}

/** Marks a message read (blue ticks), so the user sees Aura got it */
async function markRead(messageId: string): Promise<void> {
  await fetch(`${GRAPH}/${process.env.WHATSAPP_PHONE_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', status: 'read', message_id: messageId }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {});
}

/** Downloads a voice note (or other media) WhatsApp sent */
async function downloadMedia(mediaId: string): Promise<Blob | null> {
  const auth = { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` };
  try {
    const meta = await fetch(`${GRAPH}/${mediaId}`, { headers: auth, signal: AbortSignal.timeout(15_000) });
    if (!meta.ok) return null;
    const { url, mime_type } = await meta.json() as { url?: string; mime_type?: string };
    if (!url) return null;
    const file = await fetch(url, { headers: auth, signal: AbortSignal.timeout(60_000) });
    if (!file.ok) return null;
    return new Blob([await file.arrayBuffer()], { type: mime_type || 'audio/ogg' });
  } catch {
    return null;
  }
}

/** Records a message ID; false if it was handled before (Meta retries webhooks) */
async function firstTime(messageId: string): Promise<boolean> {
  const seen = await storageGet<string[]>(SEEN_KEY) ?? [];
  if (seen.includes(messageId)) return false;
  await storageSet(SEEN_KEY, [messageId, ...seen].slice(0, 300));
  return true;
}

/** When the user last wrote on WhatsApp (Meta only allows free-form replies for 24 hours after) */
export async function inWhatsAppWindow(now = Date.now()): Promise<boolean> {
  const last = Date.parse(await storageGet<string>(LAST_INBOUND_KEY) ?? '');
  return !Number.isNaN(last) && now - last < 24 * 3_600_000;
}

export interface InboundMessage {
  id: string;
  from: string;
  type: string;
  text?: { body?: string };
  audio?: { id?: string };
  voice?: { id?: string };
  image?: { caption?: string };
  document?: { caption?: string; filename?: string };
  location?: { latitude?: number; longitude?: number; name?: string; address?: string };
}

/** What the user said, as text for the agent (voice notes transcribed); null for unsupported types */
export async function messageText(msg: InboundMessage): Promise<string | null> {
  if (msg.type === 'text') return msg.text?.body?.trim() || null;
  const audioId = msg.audio?.id ?? msg.voice?.id;
  if ((msg.type === 'audio' || msg.type === 'voice') && audioId) {
    const audio = await downloadMedia(audioId);
    if (!audio) return null;
    const { text } = await transcribeAudio(audio, 'voice.ogg');
    return text.trim() ? `🎤 ${text.trim()}` : null;
  }
  if (msg.type === 'location' && msg.location) {
    const l = msg.location;
    return `📍 I'm here: ${[l.name, l.address].filter(Boolean).join(', ') || `${l.latitude}, ${l.longitude}`}`;
  }
  if (msg.type === 'image') return msg.image?.caption ? `[sent a photo] ${msg.image.caption}` : '[sent a photo]';
  if (msg.type === 'document') return `[sent a file: ${msg.document?.filename ?? 'document'}] ${msg.document?.caption ?? ''}`.trim();
  return null;
}

/**
 * Answers a message from the user's own number: runs it through the agent loop in the main chat and
 * sends the reply back on WhatsApp. Returns false for messages from anyone else (left alone).
 */
export async function handleOwnerMessage(msg: InboundMessage): Promise<boolean> {
  const owner = await ownerNumber();
  if (!owner || normalizeNumber(msg.from) !== owner) return false;
  if (!await firstTime(msg.id)) return true;
  await storageSet(LAST_INBOUND_KEY, new Date().toISOString());
  void markRead(msg.id);

  let input: string | null;
  try {
    input = await messageText(msg);
  } catch (err) {
    await sendWhatsAppText(owner, `I couldn't hear that voice note (${(err as Error).message}). Could you type it?`);
    return true;
  }
  if (!input) {
    await sendWhatsAppText(owner, "I can read text and voice notes here. What would you like?");
    return true;
  }

  // Imported here: the agent loop pulls in every tool, which this module's other users don't need
  const { chatTurn } = await import('./brain/chat');
  // A voice note gets a spoken answer, written for the ear (text when no voice can be made)
  const spoken = input.startsWith('🎤');
  try {
    const result = await chatTurn({ threadId: 'main-chat', input, voice: spoken, signal: AbortSignal.timeout(4 * 60_000) });
    if (!spoken || !await sendWhatsAppVoice(owner, result.reply)) await sendWhatsAppText(owner, result.reply);
  } catch (err) {
    console.error('[WhatsApp] Reply failed:', (err as Error).message);
    await sendWhatsAppText(owner, "Sorry, I couldn't answer that just now. Try again in a moment?");
  }
  return true;
}

/**
 * Sends what Aura says on its own to WhatsApp too, when the user asked for that and Meta's 24-hour
 * window is open. Never throws.
 */
export async function mirrorToWhatsApp(text: string): Promise<boolean> {
  try {
    const settings = await getSettings();
    if (settings.whatsappMirror === false) return false;
    const owner = await ownerNumber();
    if (!owner || !whatsappConfigured() || !await inWhatsAppWindow()) return false;
    return await sendWhatsAppText(owner, text);
  } catch {
    return false;
  }
}
