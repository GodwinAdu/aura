/**
 * The day journal (lib/day-log.ts) for the Memory page.
 *
 * GET /api/day?date=YYYY-MM-DD   that day's entries (default today, in the user's time zone)
 * POST /api/day { text, kind }   add an entry for now
 * DELETE /api/day?id=...         remove an entry
 */

import { NextRequest, NextResponse } from 'next/server';
import { addDayEntry, dayEntries, DAY_LOG_KINDS, KIND_EMOJI, removeDayEntry } from '@/lib/day-log';
import { getSettings } from '@/lib/settings';
import { localDate } from '@/lib/time';

export async function GET(req: NextRequest) {
  const zone = String((await getSettings()).timezone || 'UTC');
  const today = localDate(zone);
  const asked = req.nextUrl.searchParams.get('date') ?? '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today;
  const entries = await dayEntries(date);
  return NextResponse.json({
    date,
    today,
    entries: entries.map(e => ({ id: e.id, time: e.time, kind: e.kind, emoji: KIND_EMOJI[e.kind], text: e.text })),
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({})) as { text?: unknown; kind?: unknown };
  const text = String(body.text ?? '').trim();
  if (!text) return NextResponse.json({ error: 'Write something first' }, { status: 400 });
  const kind = (DAY_LOG_KINDS as readonly string[]).includes(String(body.kind)) ? String(body.kind) : 'other';
  const entry = await addDayEntry({ text, kind });
  return NextResponse.json({ entry }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });
  return NextResponse.json({ removed: await removeDayEntry(id) });
}
