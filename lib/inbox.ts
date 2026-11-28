/**
 * Reading the user's inbox properly: each email's real text (every MIME part, HTML turned into
 * text), Gmail's own category (Primary, Updates, Promotions, Social), and triage of many emails at
 * once with a small model, so a large backlog can be read in batches.
 */

import { gmailHeaders } from './gmail';
import { chatJson } from './llm';

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

export type GmailCategory = 'primary' | 'updates' | 'promotions' | 'social' | 'forums';

export interface InboxEmail {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: string;
  category: GmailCategory;
  /** Gmail marked it important */
  important: boolean;
  snippet: string;
  /** The email's text, without quoted replies, cut to maxChars */
  text: string;
}

/** Gmail's category for an email, from its labels */
export function categoryOf(labelIds: string[]): GmailCategory {
  if (labelIds.includes('CATEGORY_PROMOTIONS')) return 'promotions';
  if (labelIds.includes('CATEGORY_SOCIAL')) return 'social';
  if (labelIds.includes('CATEGORY_UPDATES')) return 'updates';
  if (labelIds.includes('CATEGORY_FORUMS')) return 'forums';
  return 'primary';
}

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', mdash: '—', ndash: '–' };

/** Readable text from HTML: no styles, scripts, or tags; line breaks kept where blocks end */
export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script|head)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#?\w+);/g, (m, name: string) => ENTITIES[name.toLowerCase()] ?? (name.startsWith('#') ? String.fromCharCode(Number(name.slice(1))) : m))
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n\s*\n\s*/g, '\n\n')
    .trim();
}

interface Part { mimeType?: string; filename?: string; body?: { data?: string; attachmentId?: string; size?: number }; parts?: Part[] }

/** The text of a Gmail message payload: the first text/plain part anywhere, else the first HTML part */
export function payloadText(payload: Part | undefined): string {
  const parts: Part[] = [];
  const walk = (p: Part | undefined) => {
    if (!p) return;
    parts.push(p);
    p.parts?.forEach(walk);
  };
  walk(payload);
  const decode = (p: Part) => Buffer.from(p.body!.data!, 'base64url').toString('utf8');
  const plain = parts.find(p => p.mimeType === 'text/plain' && p.body?.data && !p.filename);
  if (plain) return decode(plain).trim();
  const html = parts.find(p => p.mimeType === 'text/html' && p.body?.data && !p.filename);
  return html ? htmlToText(decode(html)) : '';
}

/** Text without the quoted earlier messages a reply carries ("On Mon, X wrote:", "> ...") */
export function withoutQuotes(text: string): string {
  const cut = text.search(/\n(On .{5,200}wrote:|-{2,} ?Original Message ?-{2,}|From: .+\nSent: )/i);
  const own = cut > 0 ? text.slice(0, cut) : text;
  return own.split('\n').filter(line => !line.trimStart().startsWith('>')).join('\n').trim();
}

/** One email with its text (cut to `maxChars`), or null if it can't be read */
export async function fetchEmail(id: string, accessToken: string, maxChars = 2000): Promise<InboxEmail | null> {
  const res = await fetch(`${API}/messages/${encodeURIComponent(id)}?format=full`, { headers: gmailHeaders(accessToken), signal: AbortSignal.timeout(20_000) });
  if (!res.ok) return null;
  const msg = await res.json() as { id: string; threadId: string; snippet?: string; labelIds?: string[]; payload?: Part & { headers?: Array<{ name: string; value: string }> } };
  const header = (name: string) => msg.payload?.headers?.find(h => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';
  const labels = msg.labelIds ?? [];
  const text = withoutQuotes(payloadText(msg.payload)).replace(/\s+\n/g, '\n');
  return {
    id: msg.id,
    threadId: msg.threadId,
    from: header('From'),
    subject: header('Subject') || '(no subject)',
    date: header('Date'),
    category: categoryOf(labels),
    important: labels.includes('IMPORTANT'),
    snippet: msg.snippet ?? '',
    text: text.length > maxChars ? `${text.slice(0, maxChars)}…` : text,
  };
}

/** Message ids matching a Gmail search, one page at a time (newest first) */
export async function listMessageIds(accessToken: string, query: string, pageToken?: string, max = 100): Promise<{ ids: string[]; nextPageToken?: string; estimate: number } | null> {
  const params = new URLSearchParams({ q: query, maxResults: String(Math.min(max, 500)) });
  if (pageToken) params.set('pageToken', pageToken);
  const res = await fetch(`${API}/messages?${params}`, { headers: gmailHeaders(accessToken), signal: AbortSignal.timeout(20_000) });
  if (!res.ok) return null;
  const data = await res.json() as { messages?: Array<{ id: string }>; nextPageToken?: string; resultSizeEstimate?: number };
  return { ids: (data.messages ?? []).map(m => m.id), nextPageToken: data.nextPageToken, estimate: data.resultSizeEstimate ?? 0 };
}

/** How many unread emails each Gmail category holds (label counts, no email is opened) */
export async function unreadCounts(accessToken: string): Promise<Record<string, number> | null> {
  const labels = { inbox: 'INBOX', primary: 'CATEGORY_PERSONAL', updates: 'CATEGORY_UPDATES', promotions: 'CATEGORY_PROMOTIONS', social: 'CATEGORY_SOCIAL', forums: 'CATEGORY_FORUMS', important: 'IMPORTANT' };
  const counts: Record<string, number> = {};
  for (const [name, label] of Object.entries(labels)) {
    const res = await fetch(`${API}/labels/${label}`, { headers: gmailHeaders(accessToken), signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    counts[name] = ((await res.json()) as { messagesUnread?: number }).messagesUnread ?? 0;
  }
  return counts;
}

/** Runs `fn` over `items`, at most `limit` at a time */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }));
  return results;
}

// ─── Triage ────────────────────────────────────────────────────────────────────

export type Verdict = 'reply' | 'action' | 'fyi' | 'ignore';

export interface Triage {
  id: string;
  verdict: Verdict;
  /** One line: what it is and what the user would need to do */
  summary: string;
  /** YYYY-MM-DD, when the email mentions one */
  deadline: string | null;
}

const TRIAGE_INSTRUCTIONS = `You triage a busy person's unread email, the way a sharp personal assistant would. For each email decide:
- "reply": a real person wrote to the user personally and expects an answer from them.
- "action": the user has to do something themselves: pay or renew, sign, submit, register, confirm, attend, or a security problem with their account.
- "fyi": worth knowing, but nothing to do: results, confirmations, personal news.
- "ignore": newsletters, marketing, social notifications, automated noise, or anything whose moment has clearly passed.
Use TODAY to judge timing: an invitation or deadline already in the past is "ignore" unless it still has consequences.
For each email give a one-line summary (at most 20 words) saying what it is and what's needed, and a deadline (YYYY-MM-DD) if the email has one, else null. Return every email id you were given.`;

/**
 * Triage emails, 12 per model call. Emails are numbered in the prompt (models mix up Gmail's long
 * ids), and any the model leaves out are asked about once more.
 */
export async function triageEmails(
  emails: InboxEmail[],
  options: { apiKey?: string; today: string; userName?: string; model?: string },
): Promise<Triage[]> {
  const results: Triage[] = [];
  for (let i = 0; i < emails.length; i += 12) {
    const batch = emails.slice(i, i + 12);
    const answered = await triageBatch(batch, options);
    const missing = batch.filter(e => !answered.some(t => t.id === e.id));
    results.push(...answered, ...(missing.length > 0 ? await triageBatch(missing, options) : []));
  }
  return results;
}

async function triageBatch(
  batch: InboxEmail[],
  options: { apiKey?: string; today: string; userName?: string; model?: string },
): Promise<Triage[]> {
  const prompt = [
    `TODAY: ${options.today}`,
    options.userName ? `THE USER: ${options.userName}` : '',
    `There are ${batch.length} emails, numbered 1 to ${batch.length}. Return exactly one result for each number.`,
    ...batch.map((e, n) => `--- EMAIL ${n + 1}\nFrom: ${e.from}\nDate: ${e.date}\nSubject: ${e.subject}\nGmail category: ${e.category}${e.important ? ' (marked important)' : ''}\n\n${(e.text || e.snippet).slice(0, 1200)}`),
  ].filter(Boolean).join('\n\n');
  // OpenAI first, then FreeLLMAPI (see lib/llm.ts)
  const parsed = await chatJson<{ emails?: Array<Omit<Triage, 'id'> & { n: number }> }>({
    system: TRIAGE_INSTRUCTIONS,
    user: prompt,
    openaiModel: options.model ?? 'gpt-4o-mini',
    ...(options.apiKey && { openaiKey: options.apiKey }),
    timeoutMs: 90_000,
    schemaName: 'triage',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['emails'],
      properties: {
        emails: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['n', 'verdict', 'summary', 'deadline'],
            properties: {
              n: { type: 'integer' },
              verdict: { type: 'string', enum: ['reply', 'action', 'fyi', 'ignore'] },
              summary: { type: 'string' },
              deadline: { type: ['string', 'null'] },
            },
          },
        },
      },
    },
  });
  const results = new Map<string, Triage>();
  for (const { n, ...t } of parsed.emails ?? []) {
    const email = batch[n - 1];
    if (email && !results.has(email.id)) results.set(email.id, { id: email.id, ...t });
  }
  return [...results.values()];
}

/** Emails that are the same notification repeated: same sender address and subject */
export function sameEmailKey(email: { from: string; subject: string }): string {
  const address = (/<([^>]+)>/.exec(email.from)?.[1] ?? email.from).trim().toLowerCase();
  const subject = email.subject.replace(/^((re|fwd?|fw)\s*:\s*)+/i, '').trim().toLowerCase();
  return `${address}|${subject}`;
}
