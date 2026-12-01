import { NextResponse } from 'next/server';
import { getFounderFromRequest } from '@/lib/jwt';

export const dynamic = 'force-dynamic';

/**
 * Founder-authenticated image proxy so existing R2/CDN images can be loaded
 * into the Dev Studio HTML5 Canvas Cropper without browser CORS taint.
 */
export async function GET(req: Request) {
  try {
    const founder = await getFounderFromRequest(req);
    if (!founder) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const targetUrl = searchParams.get('url');
    if (!targetUrl || !targetUrl.startsWith('https://')) {
      return NextResponse.json({ error: 'Valid HTTPS image URL required' }, { status: 400 });
    }

    const upstream = await fetch(targetUrl, { cache: 'no-store' });
    if (!upstream.ok) {
      return NextResponse.json({ error: `Failed to fetch upstream image (${upstream.status})` }, { status: 502 });
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) {
      return NextResponse.json({ error: 'Upstream URL is not an image' }, { status: 400 });
    }

    const arrayBuf = await upstream.arrayBuffer();
    return new NextResponse(arrayBuf, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Image proxy failed';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
