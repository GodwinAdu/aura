import { NextRequest, NextResponse } from 'next/server';

const backendUrl = process.env.KERNOVA_URL || 'http://localhost:4555';

/**
 * GET /api/memories?tag=finance&q=search&limit=20
 * Proxies to the agent backend's memory search.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const tag = searchParams.get('tag') || '';
  const query = searchParams.get('q') || '';
  const limit = searchParams.get('limit') || '20';

  try {
    const res = await fetch(
      `${backendUrl}/memory/search?q=${encodeURIComponent(query || tag)}&limit=${limit}`,
      { cache: 'no-store' }
    );

    if (res.ok) {
      const data = await res.json();
      return NextResponse.json(data);
    }

    return NextResponse.json({ entries: [] });
  } catch {
    return NextResponse.json({ entries: [] });
  }
}

/**
 * DELETE /api/memories?id=memory-id
 * Deletes a specific memory by proxying to the backend.
 */
export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');

  if (!id) {
    return NextResponse.json({ error: 'Missing memory id' }, { status: 400 });
  }

  try {
    const res = await fetch(`${backendUrl}/memory/${id}`, {
      method: 'DELETE',
    });

    if (res.ok) {
      return NextResponse.json({ deleted: true });
    }

    return NextResponse.json({ error: 'Failed to delete' }, { status: res.status });
  } catch {
    return NextResponse.json({ error: 'Backend unreachable' }, { status: 502 });
  }
}
