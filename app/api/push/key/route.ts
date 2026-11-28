import { NextResponse } from 'next/server';
import { getVapidKeys } from '@/lib/push';

/** GET /api/push/key — the public key browsers need to subscribe to Aura's notifications */
export async function GET() {
  const { publicKey } = await getVapidKeys();
  return NextResponse.json({ publicKey });
}
