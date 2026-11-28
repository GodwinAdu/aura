import { NextResponse } from 'next/server';
import { listDrafts } from '@/lib/drafts';

/** GET /api/drafts — reply drafts waiting for the user */
export async function GET() {
  const drafts = (await listDrafts()).filter(d => d.status === 'pending');
  return NextResponse.json({ drafts });
}
