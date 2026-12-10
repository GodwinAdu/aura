import { createHmac, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse, after } from 'next/server';
import { storageGet, storageSet } from '@/lib/storage';
import { handleOwnerMessage, normalizeNumber, ownerNumber, type InboundMessage } from '@/lib/whatsapp';

/**
 * WhatsApp Cloud API webhook. Open without signing in, so it checks Meta's credentials instead:
 * - GET (subscription check) needs WHATSAPP_VERIFY_TOKEN
 * - POST (messages) needs a valid X-Hub-Signature-256, made with WHATSAPP_APP_SECRET
 *   (Meta App Dashboard → App settings → Basic → App secret)
 * Without them, nobody can feed Aura fake WhatsApp messages.
 *
 * Messages from the user's own number are answered by Aura (after the response, since Meta resends
 * webhooks it doesn't get a quick 200 for). Everyone else's are only stored.
 */

// Answering can take a few minutes when Aura uses several tools
export const maxDuration = 300;

function sameText(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export async function GET(req: NextRequest) {
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  if (verifyToken && mode === 'subscribe' && token && sameText(token, verifyToken)) {
    return new NextResponse(challenge, { status: 200 });
  }
  return NextResponse.json({ error: 'Verification failed' }, { status: 403 });
}

export async function POST(req: NextRequest) {
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!appSecret) {
    console.error('[WhatsApp] Set WHATSAPP_APP_SECRET to receive messages (it verifies they come from Meta).');
    return NextResponse.json({ error: 'Webhook not configured' }, { status: 503 });
  }

  const raw = await req.text();
  const signature = req.headers.get('x-hub-signature-256') || '';
  const expected = `sha256=${createHmac('sha256', appSecret).update(raw).digest('hex')}`;
  if (!sameText(signature, expected)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  let body: any;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const owner = await ownerNumber();
  const forAura: InboundMessage[] = [];

  // Extract messages from webhook payload
  const entries = body?.entry || [];
  for (const entry of entries) {
    const changes = entry?.changes || [];
    for (const change of changes) {
      if (change.field !== 'messages') continue;
      const messages = change.value?.messages || [];
      const contacts = change.value?.contacts || [];

      for (const msg of messages) {
        if (owner && normalizeNumber(msg.from) === owner) {
          forAura.push(msg);
          continue;
        }
        const stored = {
          id: msg.id,
          from: msg.from,
          type: msg.type,
          text: msg.text?.body || '',
          timestamp: msg.timestamp,
          contactName: contacts.find((c: any) => c.wa_id === msg.from)?.profile?.name || msg.from,
          receivedAt: new Date().toISOString(),
        };

        // Store message
        const existing = await storageGet<any[]>('whatsapp_messages') || [];
        await storageSet('whatsapp_messages', [stored, ...existing].slice(0, 100));

        // Store/update contact
        const existingContacts = await storageGet<any[]>('whatsapp_contacts') || [];
        const contactExists = existingContacts.find((c: any) => c.phone === msg.from);
        if (!contactExists) {
          await storageSet('whatsapp_contacts', [...existingContacts, {
            phone: msg.from,
            name: stored.contactName,
            lastMessage: stored.text,
            lastSeen: stored.receivedAt,
          }]);
        } else {
          contactExists.lastMessage = stored.text;
          contactExists.lastSeen = stored.receivedAt;
          await storageSet('whatsapp_contacts', existingContacts);
        }
      }
    }
  }

  if (forAura.length > 0) {
    after(async () => {
      for (const msg of forAura) {
        await handleOwnerMessage(msg).catch((err) => console.error('[WhatsApp] Could not answer:', (err as Error).message));
      }
    });
  }

  return NextResponse.json({ received: true });
}
