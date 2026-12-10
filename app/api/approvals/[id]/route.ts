/**
 * GET  /api/approvals/:id                      one step waiting for the user's OK
 * POST /api/approvals/:id { action: 'approve' } run it, as the user's own request
 * POST /api/approvals/:id { action: 'skip' }    don't
 */

import { NextRequest, NextResponse } from 'next/server';
import { decideApproval, getApproval, updateApproval } from '@/lib/approvals';

type Params = { params: Promise<{ id: string }> };

export const maxDuration = 120;

export async function GET(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  const approval = await getApproval(id);
  if (!approval) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  // The user has seen it now, so later messages don't show it again
  if (!approval.announced) await updateApproval(id, { announced: true });
  return NextResponse.json({ approval });
}

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const { action } = await req.json().catch(() => ({})) as { action?: string };
  if (action !== 'approve' && action !== 'skip') {
    return NextResponse.json({ error: 'action must be "approve" or "skip"' }, { status: 400 });
  }
  // The tool runner loads every tool, so only when something is approved
  const { runTool } = await import('@/lib/brain/tools');
  const { approval, error } = await decideApproval(id, action, (tool, args) => runTool(tool, args, { autonomous: false, trigger: 'approval' }));
  if (!approval) return NextResponse.json({ error }, { status: 404 });
  // The step ran but didn't work
  if (error && approval.status === 'failed') return NextResponse.json({ error, approval }, { status: 502 });
  // Already decided (a double tap, or answered in chat)
  if (error) return NextResponse.json({ error, approval }, { status: 409 });
  return NextResponse.json({ approval });
}
