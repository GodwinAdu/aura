import { NextRequest, NextResponse } from 'next/server';
import { getDraft, updateDraft } from '@/lib/drafts';
import { checkPermission } from '@/lib/permissions';
import { getValidGoogleToken, loadGoogleTokens } from '@/lib/google';
import { buildRawEmail, sendRawEmail } from '@/lib/gmail';

type Params = { params: Promise<{ id: string }> };

/** GET /api/drafts/:id — one draft */
export async function GET(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  const draft = await getDraft(id);
  if (!draft) return NextResponse.json({ error: 'Draft not found' }, { status: 404 });
  // The user has seen it now, so later messages don't show it again
  if (!draft.announced) await updateDraft(id, { announced: true });
  return NextResponse.json({ draft });
}

/**
 * POST /api/drafts/:id
 *   { action: 'send', body? }  — send the reply (optionally edited first)
 *   { action: 'dismiss' }      — don't send it
 */
export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const draft = await getDraft(id);
  if (!draft) return NextResponse.json({ error: 'Draft not found' }, { status: 404 });
  if (draft.status !== 'pending') return NextResponse.json({ error: `This reply was already ${draft.status}.`, draft }, { status: 409 });

  const { action, body } = await req.json().catch(() => ({}));

  if (action === 'dismiss') {
    return NextResponse.json({ draft: await updateDraft(id, { status: 'dismissed' }) });
  }
  if (action !== 'send') return NextResponse.json({ error: 'action must be "send" or "dismiss"' }, { status: 400 });

  const text = typeof body === 'string' && body.trim() ? body.trim() : draft.body;

  // Tapping Send is the user's own request: it needs "Send email", not the auto-send permission
  const permission = await checkPermission('gmail', 'reply', { autonomous: false });
  if (!permission.allowed) return NextResponse.json({ error: permission.error }, { status: 403 });

  const tokens = await loadGoogleTokens();
  const accessToken = tokens ? await getValidGoogleToken(tokens) : null;
  if (!accessToken) return NextResponse.json({ error: 'Google isn\'t connected. Reconnect it in Settings → Integrations.' }, { status: 409 });

  const raw = buildRawEmail({
    to: draft.to,
    subject: draft.subject,
    body: text,
    inReplyTo: draft.inReplyTo,
    references: draft.references,
  });
  const sent = await sendRawEmail(raw, accessToken, draft.threadId);
  if ('error' in sent) return NextResponse.json({ error: sent.error }, { status: 502 });

  const updated = await updateDraft(id, { status: 'sent', body: text, sentAt: new Date().toISOString() });

  // Note it in the conversation, so Aura knows the reply went out
  try {
    await fetch(`${process.env.KERNOVA_URL || 'http://127.0.0.1:4555'}/threads/main-chat/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'assistant', content: `✓ Sent your reply to ${draft.fromName}.` }),
      signal: AbortSignal.timeout(5000),
    });
  } catch { /* the reply is sent either way */ }

  return NextResponse.json({ draft: updated });
}
