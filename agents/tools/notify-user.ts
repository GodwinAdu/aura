import { defineTool } from '@kernova/framework';
import { getSettings, inQuietHours } from '../../lib/settings';
import { addNotification, addPushNotification } from '../../lib/notifications';
import { triggerSettingOff } from '../../lib/trigger-gates';
import { sendPush } from '../../lib/push';
import { draftMarker, markAnnounced, unannouncedDrafts } from '../../lib/drafts';
import { mirrorToWhatsApp } from '../../lib/whatsapp';
import { markApprovalsAnnounced, unannouncedApprovals, withApprovalCards, withApprovalList } from '../../lib/approvals';

export default defineTool({
  name: 'notify-user',
  description: 'Send a proactive message to the user. This appears as a message in their chat (like you\'re texting them). They can reply and continue the conversation. Use for: urgent email alerts, calendar reminders, daily reports, anything the user should see.',
  parameters: {
    message: {
      type: 'string',
      description: 'The message to send to the user. Write naturally, as if you\'re messaging them. Include all relevant info they need.',
      required: true,
    },
    priority: {
      type: 'string',
      description: 'Priority: low (informational), medium (should see soon), high (important), urgent (needs immediate attention)',
      required: false,
    },
  },
  execute: async ({ message, priority }, ctx) => {
    const text = String(message ?? '').trim();
    const level = (['low', 'medium', 'high', 'urgent'].includes(String(priority)) ? priority : 'medium') as 'low' | 'medium' | 'high' | 'urgent';
    if (!text) return { notified: false, error: 'message is required' };

    const settings = await getSettings();

    // A trigger the user turned off in Settings doesn't get to message them
    const off = triggerSettingOff(ctx.trigger, settings);
    if (off) return { notified: false, skipped: true, reason: `${off} is turned off in Settings.` };

    ctx.log(`🔔 Notify: [${level}] ${text.slice(0, 50)}...`);

    // Reply drafts prepared in this run show as cards under the message, and so do steps waiting
    // for the user's OK
    const drafts = await unannouncedDrafts();
    const waiting = await unannouncedApprovals();
    const content = withApprovalCards(drafts.length > 0 ? `${text}\n\n${drafts.map(d => draftMarker(d.id)).join('\n')}` : text, waiting);

    // 1. The message goes into the main chat, like a text from Aura
    let inChat = false;
    try {
      const backendUrl = process.env.KERNOVA_URL || 'http://127.0.0.1:4555';
      const res = await fetch(`${backendUrl}/threads/main-chat/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'assistant', content }),
        signal: AbortSignal.timeout(10_000),
      });
      inChat = res.ok;
    } catch (err) {
      ctx.log(`⚠️ Could not add the message to chat: ${(err as Error).message}`);
    }
    // Drafts stay waiting (for the next message) if this one didn't reach the chat
    if (inChat) {
      await markAnnounced(drafts.map(d => d.id));
      await markApprovalsAnnounced(waiting.map(a => a.id));
    }

    // 2. In-app notification and push alert, unless the user turned them off. During quiet
    //    hours only urgent messages alert; the rest wait in chat
    const quiet = inQuietHours(settings) && level !== 'urgent';
    const alert = settings.notifyInApp !== false && !quiet;
    if (alert || !inChat) {
      await addNotification({ title: text.slice(0, 60), message: text, priority: level, trigger: ctx.trigger || 'agent' });
    }
    let devices = 0;
    let onWhatsApp = false;
    if (alert) {
      // 3. On WhatsApp too, when the user talks to Aura there
      onWhatsApp = await mirrorToWhatsApp(withApprovalList(content, waiting));
      await addPushNotification({
        title: text.slice(0, 60),
        message: text,
        icon: level === 'urgent' ? '🚨' : level === 'high' ? '⚠️' : '🔔',
      });
      // A real notification on every device the user turned notifications on for
      const readyLine = drafts.length === 1 ? '\n✉️ A reply is ready to send' : drafts.length > 1 ? `\n✉️ ${drafts.length} replies are ready to send` : '';
      devices = await sendPush({ title: 'Aura', body: `${text}${readyLine}`, url: '/chat', tag: ctx.trigger }).catch(err => {
        ctx.log(`⚠️ Push failed: ${(err as Error).message}`);
        return 0;
      });
    }

    return {
      notified: inChat || alert,
      deliveredTo: [inChat && 'chat', alert && 'push', onWhatsApp && 'whatsapp'].filter(Boolean).join('+') || 'notifications',
      ...(devices > 0 && { devices }),
      ...(quiet && { note: 'Quiet hours: no alert was sent; the message is waiting in chat.' }),
      priority: level,
    };
  },
});
