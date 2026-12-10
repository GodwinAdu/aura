/**
 * The people the user cares about (lib/people.ts), for the People page.
 *
 * GET    /api/people                                   everyone, who's overdue for a catch-up first
 * POST   /api/people { name, relationship? }           add someone
 * PATCH  /api/people { id, cadenceDays?, talked? }     how often to keep in touch; "we talked today"
 * DELETE /api/people?id=...                            remove someone
 */

import { NextRequest, NextResponse } from 'next/server';
import { cadenceLabel, contacts, daysBetween, markTalked, overdue, setCadence } from '@/lib/people';
import { nextBirthday } from '@/agents/tools/manage-contacts';
import { getSettings } from '@/lib/settings';
import { localDate } from '@/lib/time';

async function today(): Promise<string> {
  return localDate(String((await getSettings()).timezone || 'UTC'));
}

export async function GET() {
  const day = await today();
  const all = await contacts.all();
  const due = overdue(all, day);
  const dueIds = new Set(due.map(o => o.id));
  const people = all.map(c => ({
    id: c.id,
    name: c.name,
    relationship: c.relationship ?? '',
    lastTalkedAt: c.lastTalkedAt ?? null,
    daysSince: c.lastTalkedAt ? daysBetween(c.lastTalkedAt, day) : null,
    cadenceDays: c.cadenceDays ?? 0,
    cadence: cadenceLabel(c.cadenceDays),
    overdue: dueIds.has(c.id),
    birthday: c.birthday ? nextBirthday(c.birthday, day) : null,
    notes: c.notes.slice(-3).reverse().map(n => n.text),
  }));
  const rank = (p: (typeof people)[number]) => (p.overdue ? 0 : p.cadenceDays ? 1 : 2);
  people.sort((a, b) => rank(a) - rank(b) || (a.daysSince ?? 9999) - (b.daysSince ?? 9999) || a.name.localeCompare(b.name));
  return NextResponse.json({ today: day, people });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({})) as { name?: unknown; relationship?: unknown };
  const name = String(body.name ?? '').trim().slice(0, 100);
  if (!name) return NextResponse.json({ error: 'Add a name' }, { status: 400 });
  const all = await contacts.all();
  if (all.some(c => c.name.toLowerCase() === name.toLowerCase())) return NextResponse.json({ error: `${name} is already here` }, { status: 409 });
  const now = new Date().toISOString();
  const relationship = String(body.relationship ?? '').trim().slice(0, 60);
  const person = await contacts.add({ name, ...(relationship && { relationship }), notes: [], createdAt: now, updatedAt: now });
  return NextResponse.json({ person });
}

export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => ({})) as { id?: unknown; cadenceDays?: unknown; talked?: unknown };
  const id = String(body.id ?? '');
  const day = await today();
  let person = null;
  if (body.cadenceDays !== undefined) {
    const days = Number(body.cadenceDays);
    if (!Number.isInteger(days) || days < 0 || days > 365) return NextResponse.json({ error: 'cadenceDays must be 0-365' }, { status: 400 });
    person = await setCadence(id, days, day);
    if (!person) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  if (body.talked === true) {
    person = await markTalked(id, day);
    if (!person) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  if (!person) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 });
  return NextResponse.json({ person });
}

export async function DELETE(req: NextRequest) {
  const removed = await contacts.remove(req.nextUrl.searchParams.get('id') ?? '');
  return removed ? NextResponse.json({ removed: true }) : NextResponse.json({ error: 'Not found' }, { status: 404 });
}
