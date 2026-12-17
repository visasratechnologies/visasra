import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getFounderFromRequest } from '@/lib/jwt';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const activeOnly = searchParams.get('activeOnly') === '1';

    const banners = await prisma.siteBanner.findMany({
      where: activeOnly ? { isActive: true } : undefined,
      orderBy: [
        { sortOrder: 'asc' },
        { createdAt: 'desc' },
      ],
    });

    return NextResponse.json(
      { banners },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        },
      }
    );
  } catch (err: unknown) {
    console.error('[Banners API GET Error]:', err);
    return NextResponse.json({ banners: [] }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const founder = await getFounderFromRequest(req);
    if (!founder) {
      return NextResponse.json({ error: 'Unauthorized: Master founder privileges required' }, { status: 401 });
    }

    const body = await req.json();
    const { title, desktopImage, tabletImage, mobileImage, linkUrl, isActive, sortOrder, tag } = body;

    if (!title || !title.trim()) {
      return NextResponse.json({ error: 'Banner title is required' }, { status: 400 });
    }
    if (!desktopImage || !desktopImage.trim()) {
      return NextResponse.json({ error: 'Desktop banner image URL or file is required' }, { status: 400 });
    }

    const banner = await prisma.siteBanner.create({
      data: {
        title: title.trim(),
        desktopImage: desktopImage.trim(),
        tabletImage: tabletImage ? tabletImage.trim() : null,
        mobileImage: mobileImage ? mobileImage.trim() : desktopImage.trim(),
        linkUrl: linkUrl ? linkUrl.trim() : null,
        isActive: isActive !== false,
        sortOrder: Number(sortOrder) || 0,
        tag: tag ? tag.trim() : null,
      },
    });

    return NextResponse.json({ success: true, banner });
  } catch (err: unknown) {
    console.error('[Banners API POST Error]:', err);
    const msg = err instanceof Error ? err.message : 'Failed to create banner';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const founder = await getFounderFromRequest(req);
    if (!founder) {
      return NextResponse.json({ error: 'Unauthorized: Master founder privileges required' }, { status: 401 });
    }

    const body = await req.json();
    const { id, title, desktopImage, tabletImage, mobileImage, linkUrl, isActive, sortOrder, tag } = body;

    if (!id) {
      return NextResponse.json({ error: 'Banner ID is required' }, { status: 400 });
    }

    const banner = await prisma.siteBanner.update({
      where: { id },
      data: {
        ...(title !== undefined ? { title: title.trim() } : {}),
        ...(desktopImage !== undefined ? { desktopImage: desktopImage.trim() } : {}),
        ...(tabletImage !== undefined ? { tabletImage: tabletImage ? tabletImage.trim() : null } : {}),
        ...(mobileImage !== undefined ? { mobileImage: mobileImage ? mobileImage.trim() : null } : {}),
        ...(linkUrl !== undefined ? { linkUrl: linkUrl ? linkUrl.trim() : null } : {}),
        ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
        ...(sortOrder !== undefined ? { sortOrder: Number(sortOrder) || 0 } : {}),
        ...(tag !== undefined ? { tag: tag ? tag.trim() : null } : {}),
      },
    });

    return NextResponse.json({ success: true, banner });
  } catch (err: unknown) {
    console.error('[Banners API PUT Error]:', err);
    const msg = err instanceof Error ? err.message : 'Failed to update banner';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const founder = await getFounderFromRequest(req);
    if (!founder) {
      return NextResponse.json({ error: 'Unauthorized: Master founder privileges required' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Banner ID is required' }, { status: 400 });
    }

    await prisma.siteBanner.delete({
      where: { id },
    });

    return NextResponse.json({ success: true, message: 'Banner removed successfully' });
  } catch (err: unknown) {
    console.error('[Banners API DELETE Error]:', err);
    const msg = err instanceof Error ? err.message : 'Failed to delete banner';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
