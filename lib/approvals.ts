/**
 * Actions waiting for the user's OK. When Aura works on its own (a trigger or background task) and
 * a step needs permission it doesn't have alone ("Delete emails without asking", "Create events
 * without asking"...), the step is saved here instead of being dropped. The next message Aura sends
 * shows it as a card with Approve / Skip; the user can also answer "approve" in chat or on WhatsApp.
 * Approving runs the step as the user's own request.
 */

import { collection } from './collections';

export interface Approval {
  id: string;
  /** The tool and the arguments it was called with */
  tool: string;
  args: Record<string, unknown>;
  /** What it does, for the user ("Deleting emails: trashMatching, from:deals@shop.test") */
  summary: string;
  /** Why it waited ("Deleting emails without asking you first is turned off") */
  reason: string;
  /** The trigger or task that wanted it */
  source: string;
  status: 'pending' | 'approved' | 'skipped' | 'failed' | 'expired';
  /** Shown to the user in a message yet */
  announced: boolean;
  createdAt: string;
  decidedAt?: string;
  /** What running it gave (approved or failed) */
  result?: string;
}

/** Waiting longer than this, an approval lapses: the situation has likely changed */
const EXPIRES_MS = 7 * 24 * 3_600_000;

const store = collection<Approval>('approvals', 'apv', 300);

export const approvalMarker = (id: string) => `[[approval:${id}]]`;

/** Splits a message into its text and the approvals it shows */
export { parseApprovalMarkers } from './draft-markers';

const SUMMARY_FIELDS = ['action', 'to', 'subject', 'query', 'title', 'summary', 'name', 'start', 'messageId', 'id', 'ids'];

/** A short description of a tool call, from its most telling arguments */
export function describeCall(label: string, tool: string, args: Record<string, unknown>): string {
  const parts = SUMMARY_FIELDS
    .filter(k => args[k] !== undefined && args[k] !== '')
    .map(k => {
      const v = args[k];
      const text = Array.isArray(v) ? `${v.length} item${v.length === 1 ? '' : 's'}` : String(v);
      return k === 'action' ? text : `${k}: ${text.length > 60 ? `${text.slice(0, 57)}…` : text}`;
    });
  return `${label || tool}${parts.length ? ` (${parts.join(', ')})` : ''}`;
}

/** A message with a card for each approval under it (the chat shows the cards) */
export function withApprovalCards(text: string, waiting: Approval[]): string {
  return waiting.length > 0 ? `${text}\n\n${waiting.map(a => approvalMarker(a.id)).join('\n')}` : text;
}

/** The same for WhatsApp, which has no cards: what each one is, then how to answer */
export function withApprovalList(text: string, waiting: Approval[]): string {
  const plain = text.replace(/\n*\[\[approval:[A-Za-z0-9_-]+\]\]/g, '');
  if (waiting.length === 0) return plain;
  return `${plain}\n\n${waiting.map(a => `• ${a.summary}`).join('\n')}\n\n✅ _Reply "approve" to go ahead, or "skip"._`;
}

export async function listApprovals(status?: Approval['status']): Promise<Approval[]> {
  const now = Date.now();
  const all = await store.all();
  // Lapse old pending ones as they're read
  const lapsed = all.filter(a => a.status === 'pending' && now - Date.parse(a.createdAt) > EXPIRES_MS);
  for (const a of lapsed) {
    a.status = 'expired';
    await store.update(a.id, { status: 'expired', decidedAt: new Date(now).toISOString() });
  }
  const newestFirst = [...all].reverse();
  return status ? newestFirst.filter(a => a.status === status) : newestFirst;
}

export async function getApproval(id: string): Promise<Approval | null> {
  return (await listApprovals()).find(a => a.id === id) ?? null;
}

/** Saves a step for the user's OK; the same pending step isn't saved twice */
export async function queueApproval(input: Pick<Approval, 'tool' | 'args' | 'summary' | 'reason' | 'source'>): Promise<Approval> {
  const same = JSON.stringify([input.tool, input.args]);
  const existing = (await listApprovals('pending')).find(a => JSON.stringify([a.tool, a.args]) === same);
  if (existing) return existing;
  return store.add({ ...input, status: 'pending', announced: false, createdAt: new Date().toISOString() } as Omit<Approval, 'id'>);
}

export async function updateApproval(id: string, changes: Partial<Omit<Approval, 'id'>>): Promise<Approval | null> {
  return store.update(id, changes);
}

/** Pending approvals not shown to the user yet */
export async function unannouncedApprovals(limit = 5): Promise<Approval[]> {
  return (await listApprovals('pending')).filter(a => !a.announced).slice(0, limit);
}

export async function markApprovalsAnnounced(ids: string[]): Promise<void> {
  for (const id of ids) await store.update(id, { announced: true });
}

/**
 * Runs an approved step as the user's own request (so it needs the plain permission, like
 * "Delete emails", not the "without asking" one). The runner is passed in so this module doesn't
 * load every tool.
 */
export async function decideApproval(
  id: string,
  decision: 'approve' | 'skip',
  run: (tool: string, args: Record<string, unknown>) => Promise<unknown>,
): Promise<{ approval: Approval | null; error?: string }> {
  const approval = await getApproval(id);
  if (!approval) return { approval: null, error: 'That request is no longer here.' };
  if (approval.status !== 'pending') return { approval, error: `This was already ${approval.status}.` };

  const decidedAt = new Date().toISOString();
  if (decision === 'skip') return { approval: await updateApproval(id, { status: 'skipped', decidedAt, announced: true }) };

  // Claim it first, so a double tap doesn't run it twice
  await updateApproval(id, { status: 'approved', decidedAt, announced: true });
  const result = await run(approval.tool, approval.args).catch((err: Error) => ({ error: err.message }));
  const error = result && typeof result === 'object' && 'error' in result ? String((result as { error: unknown }).error) : undefined;
  const text = JSON.stringify(result ?? null);
  const updated = await updateApproval(id, {
    status: error ? 'failed' : 'approved',
    result: text.length > 500 ? `${text.slice(0, 497)}…` : text,
  });
  return { approval: updated, ...(error && { error }) };
}
