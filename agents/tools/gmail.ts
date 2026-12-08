import { defineTool } from '@kernova/framework';
import { categoryOf, fetchEmail, mapLimit, payloadText } from '../../lib/inbox';
import { checkPermission } from '../../lib/permissions';
import { FULL_GMAIL_SCOPE, getValidGoogleToken, loadGoogleTokens } from '../../lib/google';
import { storageGet, storageSet } from '../../lib/storage';
import { addressOf, buildRawEmail, headerValue, replySubject } from '../../lib/gmail';

/** Storage key for the IDs of email already reported by newUnread */
const REPORTED_EMAILS_KEY = 'gmail_reported_ids';

export default defineTool({
  name: 'gmail',
  description: `Full Gmail management — read, search, send, reply, forward, archive, delete, spam, star, label, mark read/unread, trash, categorize, smartCleanup, and batch operations. Only works if Google is connected.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "inbox", "search", "newUnread" (unread email not reported before), "read", "send", "reply", "forward", "archive", "unarchive", "delete", "trash", "untrash", "spam", "star", "unstar", "markRead", "markUnread", "label", "unlabel", "categorize" (AI categorization), "smartCleanup" (auto-archive low-priority), "batchArchive", "batchDelete", "batchTrash", "batchRead", "trashMatching" (move every email matching query to Trash), "deleteMatching" (permanently delete every email matching query)',
      required: true,
    },
    query: {
      type: 'string',
      description: 'Search query (Gmail syntax: from:, subject:, is:unread, newer_than:1d, has:attachment, label:, etc.)',
      required: false,
    },
    to: {
      type: 'string',
      description: 'Recipient email(s) — comma-separated for multiple recipients',
      required: false,
    },
    cc: {
      type: 'string',
      description: 'CC recipients — comma-separated',
      required: false,
    },
    bcc: {
      type: 'string',
      description: 'BCC recipients — comma-separated',
      required: false,
    },
    subject: {
      type: 'string',
      description: 'Email subject',
      required: false,
    },
    body: {
      type: 'string',
      description: 'Email body (plain text)',
      required: false,
    },
    messageId: {
      type: 'string',
      description: 'Gmail message ID — required for read, reply, forward, archive, delete, star, label, etc.',
      required: false,
    },
    messageIds: {
      type: 'string',
      description: 'Comma-separated message IDs for batch operations (batchArchive, batchDelete, batchRead)',
      required: false,
    },
    label: {
      type: 'string',
      description: 'Label name for "label"/"unlabel" actions (e.g., "IMPORTANT", "STARRED", or custom label)',
      required: false,
    },
    maxResults: {
      type: 'number',
      description: 'Max results to return (default: 10)',
      required: false,
    },
  },
  execute: async ({ action, query, to, cc, bcc, subject, body, messageId, messageIds, label, maxResults }, ctx) => {
    ctx.log(`📧 Gmail: ${action} ${query || to || messageId || ''}`);

    // ─── Permission Check (settings, enforced in code; fails closed) ───
    const permission = await checkPermission('gmail', String(action), ctx);
    if (!permission.allowed) return permission;

    // ─── Load Google Tokens ───────────────────────────────────────────
    const tokens = await loadGoogleTokens();
    if (!tokens) {
      return { error: 'Google not connected. Ask the user to connect Google in Settings → Integrations.', action_needed: 'connect_google' };
    }

    const accessToken = await getValidGoogleToken(tokens);
    if (!accessToken) {
      return { error: 'Google token expired. User needs to reconnect in Settings.' };
    }

    const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };

    // Google only allows permanent deletion with full Gmail access (Settings → Integrations →
    // "Allow in Google" under Delete emails). Without it, deleting moves email to Trash, which
    // Gmail empties after 30 days, the same as Gmail's own Delete button.
    const canDeleteForever = String(tokens.scope ?? '').split(/\s+/).includes(FULL_GMAIL_SCOPE);
    const trashNote = 'Moved to Trash (Gmail empties it after 30 days). To delete permanently, the user can allow full Gmail access: Settings → Integrations → Google → "Allow in Google" under Delete emails.';

    /** Moves messages to Trash; returns how many moved */
    const trashIds = async (ids: string[]): Promise<number> => {
      const ok = await mapLimit(ids, 10, async id => {
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}/trash`, { method: 'POST', headers });
        return res.ok;
      });
      return ok.filter(Boolean).length;
    };

    /** Deletes messages permanently (1000 per request); false if Google refused */
    const deleteIdsForever = async (ids: string[]): Promise<boolean> => {
      for (let i = 0; i < ids.length; i += 1000) {
        const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/batchDelete', {
          method: 'POST', headers, body: JSON.stringify({ ids: ids.slice(i, i + 1000) }),
        });
        if (!res.ok) return false;
      }
      return true;
    };

    /** Every message ID matching a Gmail query, up to `cap` */
    const idsMatching = async (q: string, cap: number): Promise<string[] | null> => {
      const ids: string[] = [];
      let pageToken = '';
      while (ids.length < cap) {
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=500&q=${encodeURIComponent(q)}${pageToken ? `&pageToken=${pageToken}` : ''}`, { headers });
        if (!res.ok) return null;
        const data = await res.json() as { messages?: Array<{ id: string }>; nextPageToken?: string };
        ids.push(...(data.messages ?? []).map(m => m.id));
        if (!data.nextPageToken) break;
        pageToken = data.nextPageToken;
      }
      return ids.slice(0, cap);
    };

    /** Permanently deletes when allowed, otherwise (or if Google refuses) moves to Trash */
    const removeIds = async (ids: string[], permanent: boolean) => {
      if (permanent && canDeleteForever && await deleteIdsForever(ids)) {
        return { success: true, count: ids.length, action: 'deleted_permanently', message: `✅ ${ids.length} email${ids.length === 1 ? '' : 's'} permanently deleted.` };
      }
      const moved = await trashIds(ids);
      if (moved === 0) return { error: `Couldn't move ${ids.length === 1 ? 'the email' : 'the emails'} to Trash.` };
      return {
        success: true,
        count: moved,
        action: 'trashed',
        message: `✅ ${moved} email${moved === 1 ? '' : 's'} moved to Trash${moved < ids.length ? ` (${ids.length - moved} failed)` : ''}.`,
        ...(permanent && { note: trashNote }),
      };
    };
    const limit = (maxResults as number) || 10;

    // ─── Helper: Get email metadata ───────────────────────────────────
    const getEmailMeta = async (id: string) => {
      const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=Message-ID&metadataHeaders=References`, { headers });
      if (!res.ok) return null;
      const msg = await res.json() as any;
      const h = (name: string) => msg.payload?.headers?.find((x: any) => x.name.toLowerCase() === name.toLowerCase())?.value || '';
      return { id: msg.id, threadId: msg.threadId, from: h('From'), to: h('To'), subject: h('Subject'), date: h('Date'), messageIdHeader: h('Message-ID'), references: h('References'), snippet: msg.snippet, labelIds: msg.labelIds || [] };
    };

    // ─── Actions ──────────────────────────────────────────────────────

    switch (action) {
      // ═══ READ ACTIONS ═══════════════════════════════════════════════

      case 'inbox': {
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${limit}&q=in:inbox`, { headers });
        if (!res.ok) return { error: `Gmail API error: ${res.status}` };
        const data = await res.json() as any;
        if (!data.messages?.length) return { emails: [], message: 'Inbox is empty.' };

        const emails = await Promise.all(data.messages.slice(0, limit).map((m: any) => getEmailMeta(m.id)));
        return { emails: emails.filter(Boolean), count: data.resultSizeEstimate, message: `Found ${emails.filter(Boolean).length} emails in inbox.` };
      }

      case 'search': {
        if (!query) return { error: 'query required for search action (Gmail syntax: from:, is:unread, etc.)' };
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${limit}&q=${encodeURIComponent(query as string)}`, { headers });
        if (!res.ok) return { error: `Gmail search failed: ${res.status}` };
        const data = await res.json() as any;
        if (!data.messages?.length) return { results: [], message: `No emails found for "${query}"` };

        const emails = await Promise.all(data.messages.slice(0, limit).map((m: any) => getEmailMeta(m.id)));
        return { results: emails.filter(Boolean), query, count: data.resultSizeEstimate };
      }

      case 'newUnread': {
        // Unread inbox email from the last 3 days that hasn't been reported before (Promotions and
        // Social are left to the inbox tool). The IDs of reported email are kept in storage, so each
        // email is reported once, whatever the model does
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${Math.min(limit, 50)}&q=${encodeURIComponent('in:inbox is:unread newer_than:3d -category:promotions -category:social')}`, { headers });
        if (!res.ok) return { error: `Gmail search failed: ${res.status}` };
        const data = await res.json() as any;
        const ids: string[] = (data.messages ?? []).map((m: any) => m.id);
        const reported = await storageGet<string[]>(REPORTED_EMAILS_KEY) ?? [];
        const seen = new Set(reported);
        const fresh = ids.filter(id => !seen.has(id));
        if (fresh.length === 0) return { emails: [], newCount: 0, message: 'No new unread email since the last check.' };

        // Each with its Gmail category; Primary and important email with its text, so it can be
        // understood without opening it
        const read = (await mapLimit(fresh, 8, id => fetchEmail(id, accessToken, 1500))).filter(e => e !== null);
        const emails = read.map(e => ({
          id: e.id, threadId: e.threadId, from: e.from, subject: e.subject, date: e.date, category: e.category,
          ...(e.important && { important: true }),
          ...(e.category === 'primary' || e.important ? { text: e.text || e.snippet } : { snippet: e.snippet }),
        }));
        await storageSet(REPORTED_EMAILS_KEY, [...fresh, ...reported].slice(0, 1000));
        return { emails, newCount: emails.length, message: `${emails.length} new unread email${emails.length === 1 ? '' : 's'} (each is only reported once).` };
      }

      case 'categorize': {
        // Intelligent email categorization - returns categories for emails
        if (!messageId && !messageIds) return { error: 'messageId or messageIds required for categorize' };
        const ids = messageIds ? (messageIds as string).split(',').map(id => id.trim()) : [messageId as string];
        
        const categorized = await Promise.all(ids.map(async (id) => {
          const meta = await getEmailMeta(id);
          if (!meta) return { id, category: 'unknown', error: 'Could not read email' };
          
          const fromLower = meta.from.toLowerCase();
          const subjectLower = meta.subject.toLowerCase();
          const snippetLower = meta.snippet.toLowerCase();
          
          // Automated detection patterns
          const isNewsletter = /newsletter|digest|weekly|daily|update.*from|unsubscribe/i.test(meta.snippet) ||
                             /noreply|no-reply|newsletter|marketing|news@/i.test(fromLower);
          const isPromotion = /sale|discount|offer|deal|%\s*off|coupon|promo|limited time|shop now|buy now/i.test(subjectLower + snippetLower);
          const isReceipt = /receipt|invoice|order.*confirm|payment.*confirm|your.*order|transaction/i.test(subjectLower);
          const isNotification = /notification|alert|reminder|automated|system|noreply/i.test(fromLower) ||
                                /has (shared|invited|mentioned|commented|assigned)/i.test(subjectLower);
          const isPersonal = !isNewsletter && !isPromotion && !isReceipt && !isNotification &&
                            !/@(noreply|no-reply|notifications?|alerts?|info@|support@|marketing)/i.test(fromLower);
          const isUrgent = /urgent|asap|immediate|critical|important|deadline|today|tomorrow/i.test(subjectLower);
          const needsReply = isPersonal && /\?|please|could you|can you|would you|let me know|thoughts\??|feedback/i.test(snippetLower);
          
          let category = 'other';
          let priority = 'low';
          let suggestedAction = 'none';
          
          if (isUrgent && isPersonal) {
            category = 'urgent';
            priority = 'high';
            suggestedAction = 'notify_immediately';
          } else if (needsReply) {
            category = 'needs_reply';
            priority = 'medium';
            suggestedAction = 'draft_reply';
          } else if (isPersonal) {
            category = 'personal';
            priority = 'medium';
            suggestedAction = 'notify_user';
          } else if (isReceipt) {
            category = 'receipt';
            priority = 'low';
            suggestedAction = 'archive';
          } else if (isNewsletter) {
            category = 'newsletter';
            priority = 'low';
            suggestedAction = 'archive_or_read_later';
          } else if (isPromotion) {
            category = 'promotion';
            priority = 'low';
            suggestedAction = 'archive';
          } else if (isNotification) {
            category = 'notification';
            priority = 'low';
            suggestedAction = 'mark_read';
          }
          
          return { id, category, priority, suggestedAction, from: meta.from, subject: meta.subject, snippet: meta.snippet };
        }));
        
        return { categorized, message: `Categorized ${categorized.length} email(s).` };
      }

      case 'smartCleanup': {
        // Intelligent inbox cleanup - archives low-priority emails automatically
        const cleanupQuery = 'in:inbox is:unread older_than:3d -(is:important OR is:starred)';
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=50&q=${encodeURIComponent(cleanupQuery)}`, { headers });
        if (!res.ok) return { error: `Gmail search failed: ${res.status}` };
        const data = await res.json() as any;
        if (!data.messages?.length) return { cleaned: 0, message: 'Inbox is already clean!' };
        
        const toArchive: string[] = [];
        const toKeep: string[] = [];
        
        for (const m of data.messages.slice(0, 50)) {
          const meta = await getEmailMeta(m.id);
          if (!meta) continue;
          
          const fromLower = meta.from.toLowerCase();
          const isAutomated = /noreply|no-reply|notifications?|marketing|newsletter|automated/i.test(fromLower);
          const isPromotion = meta.labelIds?.includes('CATEGORY_PROMOTIONS');
          const isSocial = meta.labelIds?.includes('CATEGORY_SOCIAL');
          
          if (isAutomated || isPromotion || isSocial) {
            toArchive.push(m.id);
          } else {
            toKeep.push(m.id);
          }
        }
        
        if (toArchive.length > 0) {
          await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/batchModify', {
            method: 'POST', headers, body: JSON.stringify({ ids: toArchive, removeLabelIds: ['INBOX'] }),
          });
        }
        
        return { 
          cleaned: toArchive.length, 
          kept: toKeep.length,
          message: `✨ Archived ${toArchive.length} low-priority emails, kept ${toKeep.length} for your review.`
        };
      }

      case 'read': {
        if (!messageId) return { error: 'messageId required for read action' };
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}?format=full`, { headers });
        if (!res.ok) return { error: `Failed to read email: ${res.status}` };
        const msg = await res.json() as any;
        const h = (name: string) => msg.payload?.headers?.find((x: any) => x.name.toLowerCase() === name.toLowerCase())?.value || '';

        // The text from any part of the message (text/plain, else HTML turned into text), so
        // email with attachments, where the text is nested, is read too
        const emailBody = payloadText(msg.payload) || msg.snippet;

        // Attachments, wherever they are in the message
        const attachments: Array<{ filename: string; mimeType: string; size: number }> = [];
        const findAttachments = (part: any) => {
          if (part?.filename && part.body?.attachmentId) attachments.push({ filename: part.filename, mimeType: part.mimeType, size: part.body.size });
          (part?.parts ?? []).forEach(findAttachments);
        };
        findAttachments(msg.payload);

        return {
          id: msg.id, threadId: msg.threadId, from: h('From'), to: h('To'),
          cc: h('Cc'), subject: h('Subject'), date: h('Date'),
          body: emailBody.length > 6000 ? `${emailBody.slice(0, 6000)}…` : emailBody, labels: msg.labelIds || [],
          category: categoryOf(msg.labelIds || []),
          attachments: attachments.length > 0 ? attachments : undefined,
          isUnread: msg.labelIds?.includes('UNREAD'),
          isStarred: msg.labelIds?.includes('STARRED'),
        };
      }

      // ═══ SEND/REPLY/FORWARD ═════════════════════════════════════════

      case 'send': {
        if (!to || !subject || !body) return { error: 'to, subject, and body are required for send action' };

        // Header values can't contain line breaks (they would add headers of their own)
        const encoded = buildRawEmail({ to: String(to), cc: cc as string | undefined, bcc: bcc as string | undefined, subject: String(subject), body: String(body) });

        const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
          method: 'POST', headers, body: JSON.stringify({ raw: encoded }),
        });
        if (!res.ok) return { error: `Failed to send: ${res.status}` };
        const sent = await res.json() as any;
        return { sent: true, id: sent.id, to, subject, message: `✅ Email sent to ${to}` };
      }

      case 'reply': {
        if (!messageId) return { error: 'messageId required for reply action' };
        if (!body) return { error: 'body required for reply action' };

        // Read original to get threading headers
        const orig = await getEmailMeta(messageId as string);
        if (!orig) return { error: 'Could not read original email for reply' };

        const replyTo = headerValue(String(to || addressOf(orig.from)));
        const replySubjectLine = String(subject || replySubject(orig.subject));

        const replyEncoded = buildRawEmail({
          to: replyTo,
          cc: cc as string | undefined,
          subject: replySubjectLine,
          body: String(body),
          inReplyTo: orig.messageIdHeader || undefined,
          references: orig.references || undefined,
        });
        const sendPayload: any = { raw: replyEncoded };
        if (orig.threadId) sendPayload.threadId = orig.threadId;

        const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
          method: 'POST', headers, body: JSON.stringify(sendPayload),
        });
        if (!res.ok) return { error: `Failed to send reply: ${res.status}` };
        const sent = await res.json() as any;
        ctx.log(`✅ Replied to ${replyTo}`);
        return { sent: true, id: sent.id, threadId: sent.threadId, to: replyTo, subject: replySubjectLine, message: `✅ Reply sent to ${replyTo}` };
      }

      case 'forward': {
        if (!messageId) return { error: 'messageId required for forward action' };
        if (!to) return { error: 'to required for forward — who to forward to' };

        // Read the full email
        const fwdRes = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}?format=full`, { headers });
        if (!fwdRes.ok) return { error: `Could not read email to forward: ${fwdRes.status}` };
        const fwdMsg = await fwdRes.json() as any;
        const fwdH = (name: string) => fwdMsg.payload?.headers?.find((x: any) => x.name.toLowerCase() === name.toLowerCase())?.value || '';

        let fwdBody = fwdMsg.snippet;
        if (fwdMsg.payload?.parts) {
          const textPart = fwdMsg.payload.parts.find((p: any) => p.mimeType === 'text/plain');
          if (textPart?.body?.data) fwdBody = Buffer.from(textPart.body.data, 'base64url').toString('utf-8');
        } else if (fwdMsg.payload?.body?.data) {
          fwdBody = Buffer.from(fwdMsg.payload.body.data, 'base64url').toString('utf-8');
        }

        const fwdSubject = String(subject || `Fwd: ${fwdH('Subject')}`);
        const fwdContent = body
          ? `${body}\r\n\r\n---------- Forwarded message ----------\r\nFrom: ${fwdH('From')}\r\nDate: ${fwdH('Date')}\r\nSubject: ${fwdH('Subject')}\r\n\r\n${fwdBody}`
          : `---------- Forwarded message ----------\r\nFrom: ${fwdH('From')}\r\nDate: ${fwdH('Date')}\r\nSubject: ${fwdH('Subject')}\r\n\r\n${fwdBody}`;

        const fwdEncoded = buildRawEmail({ to: String(to), subject: fwdSubject, body: fwdContent });

        const sendRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
          method: 'POST', headers, body: JSON.stringify({ raw: fwdEncoded }),
        });
        if (!sendRes.ok) return { error: `Failed to forward: ${sendRes.status}` };
        const sent = await sendRes.json() as any;
        return { sent: true, id: sent.id, to, subject: fwdSubject, message: `✅ Forwarded to ${to}` };
      }

      // ═══ ORGANIZE (Archive, Delete, Spam, Star, Labels) ═════════════

      case 'archive': {
        if (!messageId) return { error: 'messageId required' };
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`, {
          method: 'POST', headers, body: JSON.stringify({ removeLabelIds: ['INBOX'] }),
        });
        if (!res.ok) return { error: `Failed to archive: ${res.status}` };
        return { success: true, messageId, action: 'archived', message: '✅ Email archived.' };
      }

      case 'unarchive': {
        if (!messageId) return { error: 'messageId required' };
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`, {
          method: 'POST', headers, body: JSON.stringify({ addLabelIds: ['INBOX'] }),
        });
        if (!res.ok) return { error: `Failed to unarchive: ${res.status}` };
        return { success: true, messageId, action: 'unarchived', message: '✅ Email moved back to inbox.' };
      }

      case 'trash': {
        if (!messageId) return { error: 'messageId required' };
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/trash`, {
          method: 'POST', headers,
        });
        if (!res.ok) return { error: `Failed to trash: ${res.status}` };
        return { success: true, messageId, action: 'trashed', message: '✅ Email moved to trash.' };
      }

      case 'untrash': {
        if (!messageId) return { error: 'messageId required' };
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/untrash`, {
          method: 'POST', headers,
        });
        if (!res.ok) return { error: `Failed to untrash: ${res.status}` };
        return { success: true, messageId, action: 'untrashed', message: '✅ Email restored from trash.' };
      }

      case 'delete': {
        // Permanent when Google allows it (full Gmail access), otherwise to Trash
        if (!messageId) return { error: 'messageId required' };
        return { messageId, ...await removeIds([String(messageId)], true) };
      }

      case 'spam': {
        if (!messageId) return { error: 'messageId required' };
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`, {
          method: 'POST', headers, body: JSON.stringify({ addLabelIds: ['SPAM'], removeLabelIds: ['INBOX'] }),
        });
        if (!res.ok) return { error: `Failed to mark as spam: ${res.status}` };
        return { success: true, messageId, action: 'marked_spam', message: '✅ Email marked as spam.' };
      }

      case 'star': {
        if (!messageId) return { error: 'messageId required' };
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`, {
          method: 'POST', headers, body: JSON.stringify({ addLabelIds: ['STARRED'] }),
        });
        if (!res.ok) return { error: `Failed to star: ${res.status}` };
        return { success: true, messageId, action: 'starred', message: '✅ Email starred.' };
      }

      case 'unstar': {
        if (!messageId) return { error: 'messageId required' };
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`, {
          method: 'POST', headers, body: JSON.stringify({ removeLabelIds: ['STARRED'] }),
        });
        if (!res.ok) return { error: `Failed to unstar: ${res.status}` };
        return { success: true, messageId, action: 'unstarred', message: '✅ Star removed.' };
      }

      case 'markRead': {
        if (!messageId) return { error: 'messageId required' };
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`, {
          method: 'POST', headers, body: JSON.stringify({ removeLabelIds: ['UNREAD'] }),
        });
        if (!res.ok) return { error: `Failed to mark as read: ${res.status}` };
        return { success: true, messageId, action: 'marked_read', message: '✅ Email marked as read.' };
      }

      case 'markUnread': {
        if (!messageId) return { error: 'messageId required' };
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`, {
          method: 'POST', headers, body: JSON.stringify({ addLabelIds: ['UNREAD'] }),
        });
        if (!res.ok) return { error: `Failed to mark as unread: ${res.status}` };
        return { success: true, messageId, action: 'marked_unread', message: '✅ Email marked as unread.' };
      }

      case 'label': {
        if (!messageId) return { error: 'messageId required' };
        if (!label) return { error: 'label name required (e.g., "IMPORTANT", "STARRED", or custom label name)' };

        // For system labels, use directly. For custom labels, find or create.
        let labelId = (label as string).toUpperCase();
        const systemLabels = ['INBOX', 'STARRED', 'IMPORTANT', 'SENT', 'DRAFTS', 'SPAM', 'TRASH', 'UNREAD', 'CATEGORY_PERSONAL', 'CATEGORY_SOCIAL', 'CATEGORY_PROMOTIONS', 'CATEGORY_UPDATES', 'CATEGORY_FORUMS'];

        if (!systemLabels.includes(labelId)) {
          // Try to find existing custom label
          const labelsRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/labels', { headers });
          if (labelsRes.ok) {
            const labelsData = await labelsRes.json() as any;
            const existing = labelsData.labels?.find((l: any) => l.name.toLowerCase() === (label as string).toLowerCase());
            if (existing) {
              labelId = existing.id;
            } else {
              // Create the label
              const createRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/labels', {
                method: 'POST', headers, body: JSON.stringify({ name: label, labelListVisibility: 'labelShow', messageListVisibility: 'show' }),
              });
              if (createRes.ok) {
                const created = await createRes.json() as any;
                labelId = created.id;
              } else {
                return { error: `Could not create label "${label}"` };
              }
            }
          }
        }

        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`, {
          method: 'POST', headers, body: JSON.stringify({ addLabelIds: [labelId] }),
        });
        if (!res.ok) return { error: `Failed to add label: ${res.status}` };
        return { success: true, messageId, label, action: 'labeled', message: `✅ Label "${label}" added.` };
      }

      case 'unlabel': {
        if (!messageId) return { error: 'messageId required' };
        if (!label) return { error: 'label name required' };

        let labelId = (label as string).toUpperCase();
        const systemLabels = ['INBOX', 'STARRED', 'IMPORTANT', 'SENT', 'DRAFTS', 'SPAM', 'TRASH', 'UNREAD'];
        if (!systemLabels.includes(labelId)) {
          const labelsRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/labels', { headers });
          if (labelsRes.ok) {
            const labelsData = await labelsRes.json() as any;
            const existing = labelsData.labels?.find((l: any) => l.name.toLowerCase() === (label as string).toLowerCase());
            if (existing) labelId = existing.id;
          }
        }

        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`, {
          method: 'POST', headers, body: JSON.stringify({ removeLabelIds: [labelId] }),
        });
        if (!res.ok) return { error: `Failed to remove label: ${res.status}` };
        return { success: true, messageId, label, action: 'unlabeled', message: `✅ Label "${label}" removed.` };
      }

      // ═══ BATCH OPERATIONS ═══════════════════════════════════════════

      case 'batchArchive': {
        const ids = messageIds ? (messageIds as string).split(',').map(id => id.trim()) : [];
        if (ids.length === 0) return { error: 'messageIds required (comma-separated)' };

        const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/batchModify', {
          method: 'POST', headers, body: JSON.stringify({ ids, removeLabelIds: ['INBOX'] }),
        });
        if (!res.ok) return { error: `Batch archive failed: ${res.status}` };
        return { success: true, count: ids.length, action: 'batch_archived', message: `✅ ${ids.length} emails archived.` };
      }

      case 'batchDelete':
      case 'batchTrash': {
        const ids = messageIds ? (messageIds as string).split(',').map(id => id.trim()).filter(Boolean) : [];
        if (ids.length === 0) return { error: 'messageIds required (comma-separated)' };
        return removeIds(ids, action === 'batchDelete');
      }

      case 'trashMatching':
      case 'deleteMatching': {
        // Everything matching a search, in one step (up to 2000), so a big cleanup doesn't need
        // the IDs passed around. Never touches starred or important email unless the query says so
        if (!query?.trim()) return { error: 'query required (Gmail syntax, e.g. "from:newsletter@x.com" or "category:promotions older_than:30d")' };
        const q = /\bis:(starred|important)\b/i.test(query) ? query : `${query} -is:starred -is:important`;
        const ids = await idsMatching(q, Math.min(2000, Number(maxResults) || 2000));
        if (ids === null) return { error: 'Gmail search failed' };
        if (ids.length === 0) return { success: true, count: 0, message: `No email matches "${query}".` };
        return { query: q, ...await removeIds(ids, action === 'deleteMatching') };
      }

      case 'batchRead': {
        const ids = messageIds ? (messageIds as string).split(',').map(id => id.trim()) : [];
        if (ids.length === 0) return { error: 'messageIds required (comma-separated)' };

        const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/batchModify', {
          method: 'POST', headers, body: JSON.stringify({ ids, removeLabelIds: ['UNREAD'] }),
        });
        if (!res.ok) return { error: `Batch mark read failed: ${res.status}` };
        return { success: true, count: ids.length, action: 'batch_marked_read', message: `✅ ${ids.length} emails marked as read.` };
      }

      default:
        return { error: `Unknown action: "${action}". Available: inbox, search, read, send, reply, forward, archive, unarchive, delete, trash, untrash, spam, star, unstar, markRead, markUnread, label, unlabel, batchArchive, batchDelete, batchRead` };
    }
  },
});
