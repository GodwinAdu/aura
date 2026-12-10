/**
 * Messages from Aura that code sends itself (not an agent run): into the main chat, plus an in-app
 * notification, a push notification on the user's devices, and WhatsApp when the user talks to Aura there.
 */

import { addNotification, addPushNotification } from './notifications';
import { sendPush } from './push';
import { mirrorToWhatsApp } from './whatsapp';
import { markApprovalsAnnounced, unannouncedApprovals, withApprovalCards, withApprovalList } from './approvals';

/** Adds an assistant message to the main chat; false if the agent server can't be reached */
export async function postToMainChat(content: string): Promise<boolean> {
  try {
    const backendUrl = process.env.KERNOVA_URL || 'http://127.0.0.1:4555';
    const res = await fetch(`${backendUrl}/threads/main-chat/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'assistant', content }),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Posts `content` to chat and alerts the user's devices with `title` and a short `body` */
export async function messageUser(options: { content: string; title: string; body: string; tag: string; trigger: string }): Promise<void> {
  // Steps waiting for the user's OK show as cards under the message
  const waiting = await unannouncedApprovals();
  const content = withApprovalCards(options.content, waiting);
  const inChat = await postToMainChat(content);
  if (inChat) await markApprovalsAnnounced(waiting.map(a => a.id));
  await addNotification({ title: options.title, message: options.body, priority: 'medium', trigger: options.trigger });
  await addPushNotification({ title: options.title, message: options.body, icon: '📬' });
  await sendPush({ title: options.title, body: options.body, url: '/chat', tag: options.tag }).catch(() => 0);
  await mirrorToWhatsApp(withApprovalList(content, waiting));
  if (!inChat) console.error(`[${options.trigger}] Could not add the message to chat`);
}
