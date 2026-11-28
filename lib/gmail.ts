/**
 * Gmail API helpers shared by the gmail tool, reply drafts, and the drafts API.
 */

export interface EmailMeta {
  id: string;
  threadId: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  messageIdHeader: string;
  references: string;
  snippet: string;
  labelIds: string[];
}

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

export function gmailHeaders(accessToken: string): Record<string, string> {
  return { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };
}

/** An email's headers and snippet, or null if it can't be read */
export async function getEmailMeta(id: string, accessToken: string): Promise<EmailMeta | null> {
  const wanted = ['From', 'To', 'Subject', 'Date', 'Message-ID', 'References'].map(h => `metadataHeaders=${h}`).join('&');
  const res = await fetch(`${API}/messages/${encodeURIComponent(id)}?format=metadata&${wanted}`, { headers: gmailHeaders(accessToken) });
  if (!res.ok) return null;
  const msg = await res.json() as any;
  const header = (name: string) => msg.payload?.headers?.find((x: any) => x.name.toLowerCase() === name.toLowerCase())?.value || '';
  return {
    id: msg.id,
    threadId: msg.threadId,
    from: header('From'),
    to: header('To'),
    subject: header('Subject'),
    date: header('Date'),
    messageIdHeader: header('Message-ID'),
    references: header('References'),
    snippet: msg.snippet,
    labelIds: msg.labelIds || [],
  };
}

/** A header value with line breaks removed, so it can't add headers of its own */
export function headerValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

/** A header value, MIME-encoded when it isn't plain ASCII (non-English subjects) */
function encodedHeader(value: string): string {
  const clean = headerValue(value);
  // eslint-disable-next-line no-control-regex
  return /^[\x20-\x7e]*$/.test(clean) ? clean : `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

/** The email address in "Name <address>" (or the whole value) */
export function addressOf(value: string): string {
  return headerValue(value.match(/<([^>]+)>/)?.[1] || value);
}

/** The display name in "Name <address>", or the address */
export function nameOf(value: string): string {
  const name = value.replace(/<[^>]*>/, '').replace(/"/g, '').trim();
  return name || addressOf(value);
}

export interface OutgoingEmail {
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  inReplyTo?: string;
  references?: string;
}

/** The raw RFC 822 message Gmail's send API expects, base64url-encoded */
export function buildRawEmail(email: OutgoingEmail): string {
  const lines = [`To: ${headerValue(email.to)}`];
  if (email.cc) lines.push(`Cc: ${headerValue(email.cc)}`);
  if (email.bcc) lines.push(`Bcc: ${headerValue(email.bcc)}`);
  lines.push(`Subject: ${encodedHeader(email.subject)}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: 8bit');
  if (email.inReplyTo) {
    lines.push(`In-Reply-To: ${headerValue(email.inReplyTo)}`);
    lines.push(`References: ${headerValue(`${email.references ? `${email.references} ` : ''}${email.inReplyTo}`)}`);
  }
  return Buffer.from(`${lines.join('\r\n')}\r\n\r\n${email.body}`, 'utf8').toString('base64url');
}

/** The subject for a reply: "Re: " once */
export function replySubject(subject: string): string {
  return /^re:/i.test(subject.trim()) ? subject.trim() : `Re: ${subject.trim()}`;
}

/** Sends a raw message (in the given thread); returns the sent message's IDs or an error */
export async function sendRawEmail(raw: string, accessToken: string, threadId?: string): Promise<{ id: string; threadId: string } | { error: string }> {
  const res = await fetch(`${API}/messages/send`, {
    method: 'POST',
    headers: gmailHeaders(accessToken),
    body: JSON.stringify({ raw, ...(threadId && { threadId }) }),
  });
  if (!res.ok) return { error: `Gmail send failed: ${res.status}` };
  const sent = await res.json() as { id: string; threadId: string };
  return { id: sent.id, threadId: sent.threadId };
}
