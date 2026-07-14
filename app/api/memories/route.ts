import { NextRequest, NextResponse } from 'next/server';

/**
 * GET /api/memories?tag=finance&limit=20
 * Proxies to the agent backend's memory search.
 * Returns memories filtered by tag/category.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const tag = searchParams.get('tag') || '';
  const query = searchParams.get('q') || '';
  const limit = searchParams.get('limit') || '20';

  const backendUrl = process.env.KERNOVA_URL || 'http://localhost:4555';

  try {
    const res = await fetch(
      `${backendUrl}/memory/search?q=${encodeURIComponent(query || tag)}&limit=${limit}`,
      { cache: 'no-store' }
    );

    if (res.ok) {
      const data = await res.json();
      console.log(data,"testing")
      return NextResponse.json(data);
    }

    return NextResponse.json({ entries: [] });
  } catch {
    return NextResponse.json({ entries: [] });
  }
}
