import { NextRequest, NextResponse } from 'next/server';
import { storageGet, storageSet } from '@/lib/storage';

const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || 'kernova-verify-token';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    return new NextResponse(challenge, { status: 200 });
  }
  return NextResponse.json({ error: 'Verification failed' }, { status: 403 });
}

export async function POST(req: NextRequest) {
  const body = await req.json();

  // Extract messages from webhook payload
  const entries = body?.entry || [];
  for (const entry of entries) {
    const changes = entry?.changes || [];
    for (const change of changes) {
      if (change.field !== 'messages') continue;
      const messages = change.value?.messages || [];
      const contacts = change.value?.contacts || [];

      for (const msg of messages) {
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

  return NextResponse.json({ received: true });
}
