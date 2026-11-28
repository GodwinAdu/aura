import { defineTool } from '@kernova/framework';
import { checkPermission } from '../../lib/permissions';
import { getValidGoogleToken, loadGoogleTokens } from '../../lib/google';
import { addressOf, getEmailMeta, nameOf, replySubject } from '../../lib/gmail';
import { createDraft, draftMarker } from '../../lib/drafts';

/** Senders that never get replies */
const AUTOMATED_SENDER = /(^|[.<\s])(no-?reply|do-?not-?reply|mailer-daemon|notifications?|bounce|postmaster)@/i;

export default defineTool({
  name: 'draft-reply',
  description: 'Prepare a reply to an email for the user to approve. It is NOT sent: the user sees it as a card in the chat (your next notify-user message shows it automatically) and sends, edits, or dismisses it with one tap. Use this whenever a reply is needed and the user hasn\'t told you to send it.',
  parameters: {
    messageId: {
      type: 'string',
      description: 'Gmail message ID of the email to answer',
      required: true,
    },
    body: {
      type: 'string',
      description: 'The reply text, in the user\'s own voice and style (plain text, no subject line)',
      required: true,
    },
  },
  execute: async ({ messageId, body }, ctx) => {
    const text = String(body ?? '').trim();
    if (!messageId || !text) return { error: 'messageId and body are required' };

    // Preparing a draft reads the original email; nothing is sent
    const permission = await checkPermission('gmail', 'read', ctx);
    if (!permission.allowed) return permission;

    const tokens = await loadGoogleTokens();
    if (!tokens) return { error: 'Google not connected. Ask the user to connect Google in Settings → Integrations.' };
    const accessToken = await getValidGoogleToken(tokens);
    if (!accessToken) return { error: 'Google token expired. The user needs to reconnect in Settings.' };

    const original = await getEmailMeta(String(messageId), accessToken);
    if (!original) return { error: `Could not read email ${messageId}` };
    if (AUTOMATED_SENDER.test(original.from)) {
      return { skipped: true, reason: `${original.from} is an automated sender; it doesn't need a reply.` };
    }

    const draft = await createDraft({
      messageId: original.id,
      threadId: original.threadId,
      to: addressOf(original.from),
      fromName: nameOf(original.from),
      subject: replySubject(original.subject || '(no subject)'),
      body: text,
      inReplyTo: original.messageIdHeader || undefined,
      references: original.references || undefined,
      snippet: original.snippet?.slice(0, 200),
    });

    ctx.log(`✍️ Draft reply to ${draft.to} (${draft.id})`);
    return {
      drafted: true,
      draftId: draft.id,
      to: draft.to,
      subject: draft.subject,
      marker: draftMarker(draft.id),
      message: ctx.autonomous
        ? 'Draft ready. It appears as a card under your next notify-user message, where the user can send it with one tap.'
        : `Draft ready. Put ${draftMarker(draft.id)} on its own line in your reply to show it as a card the user can send, edit, or dismiss.`,
    };
  },
});
