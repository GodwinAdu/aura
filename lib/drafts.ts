/**
 * Reply drafts waiting for the user's OK. Aura prepares a reply (draft-reply tool), the next
 * message it sends shows it as a card, and the user sends, edits, or dismisses it with one tap.
 */

import { randomBytes } from 'node:crypto';
import { storageGet, storageSet } from './storage';

export interface Draft {
  id: string;
  /** Gmail ID and thread of the email being answered */
  messageId: string;
  threadId?: string;
  to: string;
  /** Who wrote the original email, for display */
  fromName: string;
  subject: string;
  body: string;
  /** Threading headers of the original */
  inReplyTo?: string;
  references?: string;
  /** A short excerpt of the original email */
  snippet?: string;
  status: 'pending' | 'sent' | 'dismissed';
  /** Shown to the user in a message yet */
  announced: boolean;
  createdAt: string;
  sentAt?: string;
}

const KEY = 'email_drafts';

export async function listDrafts(): Promise<Draft[]> {
  return await storageGet<Draft[]>(KEY) ?? [];
}

async function save(drafts: Draft[]): Promise<void> {
  // Keep the newest 100
  await storageSet(KEY, drafts.slice(0, 100));
}

export async function getDraft(id: string): Promise<Draft | null> {
  return (await listDrafts()).find(d => d.id === id) ?? null;
}

/** Saves a new draft (replacing an earlier pending draft for the same email) */
export async function createDraft(input: Omit<Draft, 'id' | 'status' | 'announced' | 'createdAt'>): Promise<Draft> {
  const draft: Draft = {
    ...input,
    id: randomBytes(9).toString('base64url'),
    status: 'pending',
    announced: false,
    createdAt: new Date().toISOString(),
  };
  const others = (await listDrafts()).filter(d => !(d.messageId === input.messageId && d.status === 'pending'));
  await save([draft, ...others]);
  return draft;
}

export async function updateDraft(id: string, changes: Partial<Pick<Draft, 'body' | 'status' | 'announced' | 'sentAt'>>): Promise<Draft | null> {
  const drafts = await listDrafts();
  const index = drafts.findIndex(d => d.id === id);
  if (index === -1) return null;
  drafts[index] = { ...drafts[index], ...changes };
  await save(drafts);
  return drafts[index];
}

/** Pending drafts not shown to the user yet */
export async function unannouncedDrafts(limit = 5): Promise<Draft[]> {
  return (await listDrafts()).filter(d => d.status === 'pending' && !d.announced).slice(0, limit);
}

/** Marks drafts as shown to the user */
export async function markAnnounced(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const shown = new Set(ids);
  await save((await listDrafts()).map(d => (shown.has(d.id) ? { ...d, announced: true } : d)));
}

export { draftMarker, parseDraftMarkers } from './draft-markers';
