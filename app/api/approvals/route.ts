/**
 * Steps Aura saved for the user's OK (lib/approvals.ts).
 *
 * GET /api/approvals            what's waiting, newest first
 * GET /api/approvals?all=1      also the last decided ones
 */

import { NextRequest, NextResponse } from 'next/server';
import { listApprovals } from '@/lib/approvals';

export async function GET(req: NextRequest) {
  const all = req.nextUrl.searchParams.get('all') === '1';
  const approvals = all ? (await listApprovals()).slice(0, 50) : await listApprovals('pending');
  return NextResponse.json({ approvals });
}
