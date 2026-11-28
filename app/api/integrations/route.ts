import { NextResponse } from 'next/server';
import { storageGet } from '@/lib/storage';
import { grantedFeatures } from '@/lib/google';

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
      needsReconnect: tokens.needs_reconnect === true,
      features: grantedFeatures(tokens),
    } : { connected: false },
  });
}
