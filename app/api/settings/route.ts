import { NextRequest, NextResponse } from 'next/server';
import { getSettings, updateSettings } from '@/lib/settings';

export async function GET() {
  return NextResponse.json(await getSettings());
}

export async function PUT(req: NextRequest) {
  const updates = await req.json().catch(() => null);
  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
    return NextResponse.json({ error: 'Send a JSON object of settings to change' }, { status: 400 });
  }
  await updateSettings(updates);
  return NextResponse.json({ saved: true });
}
