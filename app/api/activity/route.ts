import { NextResponse } from 'next/server';
import { storageGet, storageSet } from '@/lib/storage';

export async function GET() {
  const traces = await storageGet<any[]>('loop_traces') || [];
  return NextResponse.json({ traces: traces.slice(0, 50) });
}

export async function POST(req: Request) {
  const trace = await req.json();
  const existing = await storageGet<any[]>('loop_traces') || [];
  const updated = [trace, ...existing].slice(0, 100);
  await storageSet('loop_traces', updated);
  return NextResponse.json({ saved: true });
}
