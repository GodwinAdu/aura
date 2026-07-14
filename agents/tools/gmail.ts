import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'gmail',
  description: 'Access the user\'s Gmail — read inbox, search emails, send emails, archive, label. Only works if Google is connected (check settings). Use for: checking new emails, finding specific emails, sending replies, organizing inbox.',
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "inbox" (recent emails), "search" (find emails), "send" (send email), "read" (read specific email), "archive" (archive email)',
      required: true,
    },
    query: {
      type: 'string',
      description: 'Search query for "search" action (Gmail search syntax: from:, subject:, etc.)',
      required: false,
    },
    to: {
      type: 'string',
      description: 'Recipient email for "send" action',
      required: false,
    },
    subject: {
      type: 'string',
      description: 'Email subject for "send" action',
      required: false,
    },
    body: {
      type: 'string',
      description: 'Email body for "send" action',
      required: false,
    },
    messageId: {
      type: 'string',
      description: 'Message ID for "read" or "archive" actions',
      required: false,
    },
    maxResults: {
      type: 'number',
      description: 'Max results to return (default: 5)',
      required: false,
    },
  },
  execute: async ({ action, query, to, subject, body, messageId, maxResults }, ctx) => {
    ctx.log(`📧 Gmail: ${action} ${query || to || messageId || ''}`);

    // Check user settings — respect permissions
    try {
      const fs = await import('fs');
      const path = await import('path');
      const settingsPath = path.join(process.cwd(), 'kernova-data', 'settings.json');
      if (fs.existsSync(settingsPath)) {
        const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));

        // Check if autonomous mode is enabled
        if (!settings.autonomousMode && ctx.env._TRIGGER_CONTEXT === 'true') {
          return { error: 'Autonomous mode is disabled in settings. The user needs to enable it.', blocked: true };
        }

        // Check specific permissions
        if (action === 'inbox' || action === 'search' || action === 'read') {
          if (!settings.google_readInbox) return { error: 'Reading inbox is disabled in settings.', blocked: true };
        }
        if (action === 'send') {
          if (!settings.google_sendEmail) return { error: 'Sending emails is disabled in settings.', blocked: true };
        }
        if (action === 'archive') {
          if (!settings.google_archiveEmail) return { error: 'Archiving is disabled in settings.', blocked: true };
        }
      }
    } catch { /* Settings not available — proceed */ }
    // Load tokens
    const tokens = await loadGoogleTokens();
    if (!tokens) {
      return { error: 'Google not connected. Ask the user to connect Google in Settings → Integrations.', action_needed: 'connect_google' };
    }

    const accessToken = await getValidToken(tokens, ctx);
    if (!accessToken) {
      return { error: 'Google token expired. User needs to reconnect in Settings.' };
    }

    const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };

    switch (action) {
      case 'inbox': {
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults || 5}&q=in:inbox`, { headers });
        if (!res.ok) return { error: `Gmail API error: ${res.status}` };
        const data = await res.json() as any;

        if (!data.messages?.length) return { emails: [], message: 'Inbox is empty.' };

        // Fetch details for each message
        const emails = await Promise.all(
          data.messages.slice(0, maxResults || 5).map(async (m: any) => {
            const msgRes = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`, { headers });
            if (!msgRes.ok) return null;
            const msg = await msgRes.json() as any;
            const getHeader = (name: string) => msg.payload?.headers?.find((h: any) => h.name === name)?.value || '';
            return { id: msg.id, from: getHeader('From'), subject: getHeader('Subject'), date: getHeader('Date'), snippet: msg.snippet };
          })
        );

        return { emails: emails.filter(Boolean), count: data.resultSizeEstimate };
      }

      case 'search': {
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults || 5}&q=${encodeURIComponent(query as string || '')}`, { headers });
        if (!res.ok) return { error: `Gmail search failed: ${res.status}` };
        const data = await res.json() as any;

        if (!data.messages?.length) return { results: [], message: `No emails found for "${query}"` };

        const emails = await Promise.all(
          data.messages.slice(0, maxResults || 5).map(async (m: any) => {
            const msgRes = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`, { headers });
            if (!msgRes.ok) return null;
            const msg = await msgRes.json() as any;
            const getHeader = (name: string) => msg.payload?.headers?.find((h: any) => h.name === name)?.value || '';
            return { id: msg.id, from: getHeader('From'), subject: getHeader('Subject'), date: getHeader('Date'), snippet: msg.snippet };
          })
        );

        return { results: emails.filter(Boolean), query };
      }

      case 'read': {
        if (!messageId) return { error: 'messageId required for read action' };
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}?format=full`, { headers });
        if (!res.ok) return { error: `Failed to read email: ${res.status}` };
        const msg = await res.json() as any;
        const getHeader = (name: string) => msg.payload?.headers?.find((h: any) => h.name === name)?.value || '';

        // Extract body
        let emailBody = msg.snippet;
        if (msg.payload?.body?.data) {
          emailBody = Buffer.from(msg.payload.body.data, 'base64url').toString('utf-8');
        } else if (msg.payload?.parts) {
          const textPart = msg.payload.parts.find((p: any) => p.mimeType === 'text/plain');
          if (textPart?.body?.data) {
            emailBody = Buffer.from(textPart.body.data, 'base64url').toString('utf-8');
          }
        }

        return { id: msg.id, from: getHeader('From'), to: getHeader('To'), subject: getHeader('Subject'), date: getHeader('Date'), body: emailBody?.slice(0, 2000) };
      }

      case 'send': {
        if (!to || !subject || !body) return { error: 'to, subject, and body are required for send action' };
        const rawMessage = `To: ${to}\r\nSubject: ${subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${body}`;
        const encoded = Buffer.from(rawMessage).toString('base64url');

        const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
          method: 'POST', headers, body: JSON.stringify({ raw: encoded }),
        });

        if (!res.ok) return { error: `Failed to send: ${res.status}` };
        const sent = await res.json() as any;
        return { sent: true, id: sent.id, to, subject, message: `✅ Email sent to ${to}` };
      }

      case 'archive': {
        if (!messageId) return { error: 'messageId required for archive' };
        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`, {
          method: 'POST', headers, body: JSON.stringify({ removeLabelIds: ['INBOX'] }),
        });
        if (!res.ok) return { error: `Failed to archive: ${res.status}` };
        return { archived: true, messageId, message: 'Email archived.' };
      }

      default:
        return { error: `Unknown action: ${action}. Use: inbox, search, read, send, archive.` };
    }
  },
});

// ─── Helper functions ─────────────────────────────────────

async function loadGoogleTokens(): Promise<any | null> {
  try {
    // Try database first (production), then file (dev)
    const fs = await import('fs');
    const path = await import('path');

    // Check file first (fastest for dev)
    const tokenPath = path.join(process.cwd(), 'kernova-data', 'google-tokens.json');
    if (fs.existsSync(tokenPath)) {
      return JSON.parse(fs.readFileSync(tokenPath, 'utf-8'));
    }

    // Try database via the storage utility pattern
    const dbUrl = process.env.DATABASE_URL;
    if (dbUrl) {
      const pg = await (Function('m', 'return import(m)')('pg')) as any;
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
  // Check if token is expired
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

      // Save updated tokens
      const fs = await import('fs');
      const path = await import('path');
      fs.writeFileSync(path.join(process.cwd(), 'kernova-data', 'google-tokens.json'), JSON.stringify(tokens, null, 2));

      return data.access_token;
    }
  } catch {}

  return null;
}
