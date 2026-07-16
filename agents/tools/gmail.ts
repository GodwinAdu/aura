import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'gmail',
  description: `Full Gmail management — read, search, send, reply, forward, archive, delete, spam, star, label, mark read/unread, trash, and batch operations. Only works if Google is connected.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "inbox", "search", "read", "send", "reply", "forward", "archive", "unarchive", "delete", "trash", "untrash", "spam", "star", "unstar", "markRead", "markUnread", "label", "unlabel", "batchArchive", "batchDelete", "batchRead"',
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

    // ─── Permission Check ─────────────────────────────────────────────
    try {
      const settingsRes = await fetch('http://localhost:3000/api/settings', { signal: AbortSignal.timeout(2000) });
      if (settingsRes.ok) {
        const settings = await settingsRes.json() as any;
        if (!settings.autonomousMode) {
          return { error: 'Autonomous mode is disabled. Enable it in Settings to allow email actions.', blocked: true };
        }
        const readActions = ['inbox', 'search', 'read'];
        const writeActions = ['send', 'reply', 'forward'];
        const archiveActions = ['archive', 'unarchive', 'star', 'unstar', 'markRead', 'markUnread', 'label', 'unlabel', 'batchArchive', 'batchRead'];
        const deleteActions = ['delete', 'trash', 'untrash', 'spam', 'batchDelete'];

        if (readActions.includes(action as string) && settings.google_readInbox === false) {
          return { error: 'Reading inbox is disabled in settings.', blocked: true };
        }
        if (writeActions.includes(action as string) && settings.google_sendEmail === false) {
          return { error: 'Sending emails is disabled in settings.', blocked: true };
        }
        if (archiveActions.includes(action as string) && settings.google_archiveEmail === false) {
          return { error: 'Email organization (archive/label/star) is disabled in settings.', blocked: true };
        }
        if (deleteActions.includes(action as string) && settings.google_deleteEmail === false) {
          return { error: 'Deleting emails is disabled in settings. Enable "Delete emails" in Settings → Integrations to allow this.', blocked: true };
        }
      }
    } catch { /* Settings unavailable — allow by default */ }

    // ─── Load Google Tokens ───────────────────────────────────────────
    const tokens = await loadGoogleTokens();
    if (!tokens) {
      return { error: 'Google not connected. Ask the user to connect Google in Settings → Integrations.', action_needed: 'connect_google' };
    }

    const accessToken = await getValidToken(tokens, ctx);
    if (!accessToken) {
      return { error: 'Google token expired. User needs to reconnect in Settings.' };
    }

    const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };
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

      case 'read': {
        if (!messageId) return { error: 'messageId required for read action' };
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}?format=full`, { headers });
        if (!res.ok) return { error: `Failed to read email: ${res.status}` };
        const msg = await res.json() as any;
        const h = (name: string) => msg.payload?.headers?.find((x: any) => x.name.toLowerCase() === name.toLowerCase())?.value || '';

        // Extract body
        let emailBody = msg.snippet;
        if (msg.payload?.body?.data) {
          emailBody = Buffer.from(msg.payload.body.data, 'base64url').toString('utf-8');
        } else if (msg.payload?.parts) {
          const textPart = msg.payload.parts.find((p: any) => p.mimeType === 'text/plain');
          if (textPart?.body?.data) {
            emailBody = Buffer.from(textPart.body.data, 'base64url').toString('utf-8');
          } else {
            // Try HTML part
            const htmlPart = msg.payload.parts.find((p: any) => p.mimeType === 'text/html');
            if (htmlPart?.body?.data) {
              emailBody = Buffer.from(htmlPart.body.data, 'base64url').toString('utf-8')
                .replace(/<[^>]+>/g, '') // Strip HTML tags
                .replace(/&nbsp;/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
            }
          }
        }

        // Get attachments info
        const attachments = (msg.payload?.parts || [])
          .filter((p: any) => p.filename && p.body?.attachmentId)
          .map((p: any) => ({ filename: p.filename, mimeType: p.mimeType, size: p.body.size }));

        return {
          id: msg.id, threadId: msg.threadId, from: h('From'), to: h('To'),
          cc: h('Cc'), subject: h('Subject'), date: h('Date'),
          body: emailBody?.slice(0, 3000), labels: msg.labelIds || [],
          attachments: attachments.length > 0 ? attachments : undefined,
          isUnread: msg.labelIds?.includes('UNREAD'),
          isStarred: msg.labelIds?.includes('STARRED'),
        };
      }

      // ═══ SEND/REPLY/FORWARD ═════════════════════════════════════════

      case 'send': {
        if (!to || !subject || !body) return { error: 'to, subject, and body are required for send action' };

        let rawMessage = `To: ${to}\r\n`;
        if (cc) rawMessage += `Cc: ${cc}\r\n`;
        if (bcc) rawMessage += `Bcc: ${bcc}\r\n`;
        rawMessage += `Subject: ${subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${body}`;
        const encoded = Buffer.from(rawMessage).toString('base64url');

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

        const replyTo = to || orig.from.match(/<(.+)>/)?.[1] || orig.from;
        const replySubject = subject || (orig.subject.startsWith('Re:') ? orig.subject : `Re: ${orig.subject}`);

        let rawReply = `To: ${replyTo}\r\n`;
        if (cc) rawReply += `Cc: ${cc}\r\n`;
        rawReply += `Subject: ${replySubject}\r\nContent-Type: text/plain; charset=utf-8\r\n`;
        if (orig.messageIdHeader) {
          rawReply += `In-Reply-To: ${orig.messageIdHeader}\r\n`;
          rawReply += `References: ${orig.references ? orig.references + ' ' : ''}${orig.messageIdHeader}\r\n`;
        }
        rawReply += `\r\n${body}`;

        const replyEncoded = Buffer.from(rawReply).toString('base64url');
        const sendPayload: any = { raw: replyEncoded };
        if (orig.threadId) sendPayload.threadId = orig.threadId;

        const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
          method: 'POST', headers, body: JSON.stringify(sendPayload),
        });
        if (!res.ok) return { error: `Failed to send reply: ${res.status}` };
        const sent = await res.json() as any;
        ctx.log(`✅ Replied to ${replyTo}`);
        return { sent: true, id: sent.id, threadId: sent.threadId, to: replyTo, subject: replySubject, message: `✅ Reply sent to ${replyTo}` };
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

        const fwdSubject = subject || `Fwd: ${fwdH('Subject')}`;
        const fwdContent = body
          ? `${body}\r\n\r\n---------- Forwarded message ----------\r\nFrom: ${fwdH('From')}\r\nDate: ${fwdH('Date')}\r\nSubject: ${fwdH('Subject')}\r\n\r\n${fwdBody}`
          : `---------- Forwarded message ----------\r\nFrom: ${fwdH('From')}\r\nDate: ${fwdH('Date')}\r\nSubject: ${fwdH('Subject')}\r\n\r\n${fwdBody}`;

        let rawFwd = `To: ${to}\r\nSubject: ${fwdSubject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${fwdContent}`;
        const fwdEncoded = Buffer.from(rawFwd).toString('base64url');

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
        // Permanent delete — cannot be undone
        if (!messageId) return { error: 'messageId required' };
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}`, {
          method: 'DELETE', headers,
        });
        if (!res.ok) return { error: `Failed to delete: ${res.status}` };
        return { success: true, messageId, action: 'deleted_permanently', message: '✅ Email permanently deleted.' };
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

      case 'batchDelete': {
        const ids = messageIds ? (messageIds as string).split(',').map(id => id.trim()) : [];
        if (ids.length === 0) return { error: 'messageIds required (comma-separated)' };

        const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/batchDelete', {
          method: 'POST', headers, body: JSON.stringify({ ids }),
        });
        if (!res.ok) return { error: `Batch delete failed: ${res.status}` };
        return { success: true, count: ids.length, action: 'batch_deleted', message: `✅ ${ids.length} emails permanently deleted.` };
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

// ─── Helper functions ─────────────────────────────────────

async function loadGoogleTokens(): Promise<any | null> {
  try {
    const fs = await import('fs');
    const path = await import('path');

    // Check file first (fastest for dev)
    const tokenPath = path.join(process.cwd(), 'kernova-data', 'google-tokens.json');
    if (fs.existsSync(tokenPath)) {
      return JSON.parse(fs.readFileSync(tokenPath, 'utf-8'));
    }

    // Try database (production)
    const dbUrl = process.env.DATABASE_URL;
    if (dbUrl) {
      const { createRequire } = await import('module');
      const require = createRequire(process.cwd() + '/package.json');
      const pg = require('pg');
      const Pool = pg.default?.Pool || pg.Pool;
      const pool = new Pool({ connectionString: dbUrl });
      const { rows } = await pool.query("SELECT value FROM app_storage WHERE key = 'google-tokens'");
      await pool.end();
      if (rows[0]?.value) return rows[0].value;
    }
  } catch {}
  return null;
}

async function getValidToken(tokens: any, ctx: any): Promise<string | null> {
  // Check if token is still valid (with 60s buffer)
  if (tokens.expiry_date && Date.now() < tokens.expiry_date - 60000) {
    return tokens.access_token;
  }

  // Refresh the token
  if (!tokens.refresh_token) return null;

  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID || '',
        client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
        refresh_token: tokens.refresh_token,
        grant_type: 'refresh_token',
      }),
    });

    if (res.ok) {
      const data = await res.json() as any;
      tokens.access_token = data.access_token;
      tokens.expiry_date = Date.now() + (data.expires_in * 1000);

      // Persist refreshed tokens
      try {
        const fs = await import('fs');
        const path = await import('path');
        const tokenPath = path.join(process.cwd(), 'kernova-data', 'google-tokens.json');
        fs.writeFileSync(tokenPath, JSON.stringify(tokens, null, 2));
      } catch {}

      // Also update in database if available
      try {
        const dbUrl = process.env.DATABASE_URL;
        if (dbUrl) {
          const { createRequire } = await import('module');
          const require = createRequire(process.cwd() + '/package.json');
          const pg = require('pg');
          const Pool = pg.default?.Pool || pg.Pool;
          const pool = new Pool({ connectionString: dbUrl });
          await pool.query(
            `INSERT INTO app_storage (key, value, updated_at) VALUES ('google-tokens', $1, NOW()) ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = NOW()`,
            [JSON.stringify(tokens)]
          );
          await pool.end();
        }
      } catch {}

      return data.access_token;
    }
  } catch {}

  return null;
}
