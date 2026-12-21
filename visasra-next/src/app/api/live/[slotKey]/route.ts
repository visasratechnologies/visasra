import { NextResponse } from 'next/server';
import { fetchSerializedLiveSession } from '@/lib/liveSessionHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const preferredRegion = 'sin1';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ slotKey: string }> }
) {
  try {
    const { slotKey } = await params;
    const decodedKey = decodeURIComponent(slotKey);
    const responseData = await fetchSerializedLiveSession(decodedKey);

    if (!responseData) {
      return NextResponse.json({ error: 'Live session not found' }, { status: 404 });
    }

    return NextResponse.json(responseData, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch live session';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
