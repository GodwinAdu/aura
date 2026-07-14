import { NextResponse } from 'next/server';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

/**
 * GET /api/integrations — Check which integrations are connected.
 */
export async function GET() {
  const tokenPath = join(process.cwd(), 'kernova-data', 'google-tokens.json');
  
  let google = { connected: false, email: null as string | null, name: null as string | null, connectedAt: null as string | null };

  if (existsSync(tokenPath)) {
    try {
      const tokens = JSON.parse(readFileSync(tokenPath, 'utf-8'));
      google = {
        connected: true,
        email: tokens.email || null,
        name: tokens.name || null,
        connectedAt: tokens.connected_at || null,
      };
    } catch {}
  }

  return NextResponse.json({
    google,
  });
}
