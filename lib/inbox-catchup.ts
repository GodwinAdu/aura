/**
 * Inbox catch-up: when the user asks, Aura reads their unread Primary email (newest first, about
 * 40 a minute, in the background), sorts out what needs a reply or action, and sends one summary
 * when it's done. Nothing is marked read or changed in Gmail. Run by the `inbox-catchup` trigger.
 */

import { storageGet, storageSet } from './storage';
import { getSettings, localParts } from './settings';
import { getValidGoogleToken, loadGoogleTokens } from './google';
import { nameOf } from './gmail';
import { hasModelKey } from './model';
import { fetchEmail, listMessageIds, mapLimit, sameEmailKey, triageEmails, type InboxEmail, type Verdict } from './inbox';
import { messageUser } from './chat-post';

const KEY = 'inbox_catchup';
const PER_STEP = 40;
const MAX_EMAILS = 10_000;
const MAX_ITEMS = 500;

export const SCOPES = {
  week: { label: 'the last week', query: 'newer_than:7d' },
  month: { label: 'the last month', query: 'newer_than:30d' },
  '3months': { label: 'the last 3 months', query: 'newer_than:90d' },
  year: { label: 'the last year', query: 'newer_than:365d' },
  all: { label: 'all time', query: '' },
} as const;
export type CatchUpScope = keyof typeof SCOPES;

export interface CatchUpItem {
  /** Sender and subject: repeats of the same notification share it */
  key: string;
  /** How many unread emails this item stands for (repeats are grouped) */
  count: number;
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: string;
  verdict: Exclude<Verdict, 'ignore'>;
  summary: string;
  deadline: string | null;
}

export interface CatchUp {
  status: 'running' | 'done' | 'stopped';
  scope: CatchUpScope;
  scopeLabel: string;
  /** Email ids still to read, newest first */
  pending: string[];
  total: number;
  processed: number;
  counts: Record<Verdict, number>;
  /** What needs the user, and what's worth knowing (not the ignored ones) */
  items: CatchUpItem[];
  /** The verdict for each sender-and-subject seen so far, so repeats aren't read again */
  verdictByKey: Record<string, Verdict>;
  /** The last problem, if a step failed (it's retried next minute) */
  lastError?: string;
  startedAt: string;
  updatedAt: string;
  finishedAt?: string;
}

export const catchUpQuery = (scope: CatchUpScope) =>
  ['in:inbox', 'is:unread', 'category:primary', SCOPES[scope].query].filter(Boolean).join(' ');

export async function getCatchUp(): Promise<CatchUp | null> {
  return storageGet<CatchUp>(KEY);
}

/** Lists the unread email in scope and starts reading it in the background */
export async function startCatchUp(scope: CatchUpScope, accessToken: string): Promise<CatchUp | { error: string }> {
  const pending: string[] = [];
  let pageToken: string | undefined;
  do {
    const page = await listMessageIds(accessToken, catchUpQuery(scope), pageToken, 500);
    if (!page) return { error: 'Gmail could not be searched right now.' };
    pending.push(...page.ids);
    pageToken = page.nextPageToken;
  } while (pageToken && pending.length < MAX_EMAILS);

  const now = new Date().toISOString();
  const state: CatchUp = {
    status: pending.length > 0 ? 'running' : 'done',
    scope,
    scopeLabel: SCOPES[scope].label,
    pending: pending.slice(0, MAX_EMAILS),
    total: Math.min(pending.length, MAX_EMAILS),
    processed: 0,
    counts: { reply: 0, action: 0, fyi: 0, ignore: 0 },
    items: [],
    verdictByKey: {},
    startedAt: now,
    updatedAt: now,
    ...(pending.length === 0 && { finishedAt: now }),
  };
  await storageSet(KEY, state);
  return state;
}

export async function stopCatchUp(): Promise<CatchUp | null> {
  const state = await getCatchUp();
  if (!state || state.status !== 'running') return state;
  const stopped: CatchUp = { ...state, status: 'stopped', updatedAt: new Date().toISOString() };
  await storageSet(KEY, stopped);
  return stopped;
}

/** Most pressing first: things to do (soonest deadline first), then replies, then the rest; newest first within each */
export function rankItems(items: CatchUpItem[]): CatchUpItem[] {
  const weight = { action: 0, reply: 1, fyi: 2 } as const;
  return [...items].sort((a, b) =>
    weight[a.verdict] - weight[b.verdict]
    || (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999')
    || (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
}

/** The message Aura sends when the catch-up is done */
export function catchUpSummary(state: CatchUp, timeZone: string): string {
  // Things, not emails: 94 copies of one notification are one thing to do
  const things = (verdict: Exclude<Verdict, 'ignore'>) => state.items.filter(i => i.verdict === verdict).length;
  const [reply, action, fyi] = [things('reply'), things('action'), things('fyi')];
  const { ignore } = state.counts;
  const day = (date: string) => {
    const t = Date.parse(date);
    return Number.isNaN(t) ? '' : localParts(timeZone, new Date(t)).date;
  };
  const needsYou = rankItems(state.items.filter(i => i.verdict !== 'fyi')).slice(0, 10);
  const lines = [
    `📬 I went through your ${state.processed.toLocaleString('en-US')} unread email${state.processed === 1 ? '' : 's'} in Primary from ${state.scopeLabel}.`,
    '',
    `${reply} need a reply · ${action} need you to do something · ${fyi} worth knowing · ${ignore.toLocaleString('en-US')} newsletters and notifications.`,
  ];
  if (needsYou.length > 0) {
    lines.push('', 'Needs you:');
    for (const item of needsYou) {
      const when = item.deadline ? `due ${item.deadline}` : day(item.date);
      lines.push(`• ${nameOf(item.from) || item.from}: ${item.summary}${item.count > 1 ? ` (×${item.count})` : ''}${when ? ` (${when})` : ''}`);
    }
    const more = state.items.filter(i => i.verdict !== 'fyi').length - needsYou.length;
    if (more > 0) lines.push(`…and ${more} more.`);
  } else {
    lines.push('', 'Nothing in there needs you. 🎉');
  }
  lines.push('', 'I haven\'t marked anything as read. Ask me to show the rest, draft replies, or mark the newsletters as read.');
  return lines.join('\n');
}

let busy = false;

/**
 * Reads the next batch of email, if a catch-up is running, and sends the summary when it's done.
 * Returns how many emails it read. Failures are kept in the state and retried next time.
 */
export async function catchUpStep(now = new Date()): Promise<number> {
  if (busy) return 0;
  const state = await getCatchUp();
  if (!state || state.status !== 'running') return 0;
  busy = true;
  try {
    const tokens = await loadGoogleTokens();
    const accessToken = tokens ? await getValidGoogleToken(tokens) : null;
    // Any model will do: OpenAI, or Kernova's free models
    if (!accessToken || !hasModelKey()) {
      await storageSet(KEY, { ...state, lastError: accessToken ? 'No AI model is set up (add OPENAI_API_KEY, or a free key such as GROQ_API_KEY)' : 'Google is not connected', updatedAt: now.toISOString() });
      return 0;
    }

    const batch = state.pending.slice(0, PER_STEP);
    const emails = (await mapLimit(batch, 8, id => fetchEmail(id, accessToken, 1500))).filter((e): e is InboxEmail => e !== null);
    const settings = await getSettings();
    const zone = String(settings.timezone || 'UTC');
    const local = localParts(zone, now);

    // Repeats of one notification (same sender and subject) are read once; ones seen in an
    // earlier batch reuse that verdict without asking the model again
    const verdictByKey = { ...(state.verdictByKey ?? {}) };
    const groups = new Map<string, InboxEmail[]>();
    for (const e of emails) groups.set(sameEmailKey(e), [...(groups.get(sameEmailKey(e)) ?? []), e]);
    const toRead = [...groups.entries()].filter(([key]) => !(key in verdictByKey)).map(([, group]) => group[0]);
    const triage = await triageEmails(toRead, { today: `${local.weekdayName}, ${local.date}`, userName: String(settings.userName || '') || undefined });
    const triageById = new Map(triage.map(t => [t.id, t]));

    const counts = { ...state.counts };
    const items = state.items.map(i => ({ ...i }));
    for (const [key, group] of groups) {
      const fresh = triageById.get(group[0].id);
      const verdict: Verdict = fresh?.verdict ?? verdictByKey[key] ?? 'ignore';
      if (fresh) verdictByKey[key] = fresh.verdict;
      counts[verdict] += group.length;
      if (verdict === 'ignore') continue;
      const existing = items.find(i => i.key === key);
      if (existing) {
        existing.count += group.length;
      } else {
        const email = group[0];
        items.push({
          key, count: group.length, id: email.id, threadId: email.threadId, from: email.from, subject: email.subject, date: email.date,
          verdict, summary: fresh?.summary ?? email.subject, deadline: fresh?.deadline ?? null,
        });
      }
    }
    // Emails that couldn't be opened count as nothing to do
    counts.ignore += batch.length - emails.length;

    const pending = state.pending.slice(batch.length);
    const next: CatchUp = {
      ...state,
      pending,
      processed: state.processed + batch.length,
      counts,
      items: rankItems(items).slice(0, MAX_ITEMS),
      verdictByKey: Object.fromEntries(Object.entries(verdictByKey).slice(-5000)),
      lastError: undefined,
      updatedAt: now.toISOString(),
      ...(pending.length === 0 && { status: 'done' as const, finishedAt: now.toISOString() }),
    };
    await storageSet(KEY, next);

    if (next.status === 'done') {
      const needsYou = next.items.filter(i => i.verdict !== 'fyi').length;
      await messageUser({
        content: catchUpSummary(next, zone),
        title: 'Inbox catch-up done',
        body: needsYou > 0 ? `${needsYou} thing${needsYou === 1 ? '' : 's'} in your email need${needsYou === 1 ? 's' : ''} you` : 'Nothing in your unread email needs you',
        tag: 'inbox-catchup',
        trigger: 'inbox-catchup',
      });
    }
    return batch.length;
  } catch (err) {
    await storageSet(KEY, { ...state, lastError: (err as Error).message, updatedAt: now.toISOString() });
    console.error('[inbox-catchup] Step failed (retrying next minute):', (err as Error).message);
    return 0;
  } finally {
    busy = false;
  }
}
