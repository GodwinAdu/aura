import { NextRequest, NextResponse } from 'next/server';
import { checkPassword } from '@/lib/session';
import { resetAura } from '@/lib/reset';

/**
 * POST /api/reset { password, confirm: 'RESET', settings?, connections? } — delete everything
 * Aura knows and start over. Needs the sign-in password again and the word RESET, so neither a
 * stray click nor the AI itself (which has no password) can do it.
 */
export async function POST(req: NextRequest) {
  const { password, confirm, settings, connections } = await req.json().catch(() => ({}));
  if (confirm !== 'RESET') return NextResponse.json({ error: 'Type RESET to confirm.' }, { status: 400 });
  if (!checkPassword(password)) return NextResponse.json({ error: 'That password is wrong.' }, { status: 403 });

  try {
    const report = await resetAura({ settings: settings === true, connections: connections === true });
    return NextResponse.json({ reset: true, ...report });
  } catch (err) {
    return NextResponse.json({ error: `The reset stopped partway: ${(err as Error).message}` }, { status: 500 });
  }
}
