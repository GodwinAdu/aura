import { NextResponse } from 'next/server';
import { storageGet } from '@/lib/storage';

/**
 * GET /api/integrations — Check connected integrations.
 */
export async function GET() {
  const tokens = await storageGet<any>('google-tokens');

  return NextResponse.json({
    google: tokens ? {
      connected: true,
      email: tokens.email || null,
      name: tokens.name || null,
      connectedAt: tokens.connected_at || null,
    } : { connected: false },
  });
}
