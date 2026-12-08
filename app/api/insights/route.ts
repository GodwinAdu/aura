/**
 * GET /api/insights?days=7   patterns in what the user shared (lib/insights.ts), for the Insights page
 */

import { NextRequest, NextResponse } from 'next/server';
import { weekInsights } from '@/lib/insights';

export async function GET(req: NextRequest) {
  const days = Number(req.nextUrl.searchParams.get('days')) || 7;
  return NextResponse.json(await weekInsights({ days }));
}
