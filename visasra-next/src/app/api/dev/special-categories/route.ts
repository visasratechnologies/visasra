import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getFounderFromRequest } from '@/lib/jwt';

export async function GET(req: Request) {
  try {
    const founder = await getFounderFromRequest(req);
    if (!founder) {
      return NextResponse.json({ error: 'Unauthorized: Master founder privileges required' }, { status: 401 });
    }

    const specialCategories = await prisma.specialCategory.findMany({
      orderBy: { sort: 'asc' },
    });

    return NextResponse.json({ specialCategories });
  } catch (err: unknown) {
    console.error('[Dev SpecialCategories GET Error]:', err);
    return NextResponse.json({ specialCategories: [] }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const founder = await getFounderFromRequest(req);
    if (!founder) {
      return NextResponse.json({ error: 'Unauthorized: Master founder privileges required' }, { status: 401 });
    }

    const body = await req.json();
    const { title, slug, tagline, buttonText, linkUrl, image, mobileImage, bgGradient, sort, isActive } = body;

    if (!title || !title.trim()) {
      return NextResponse.json({ error: 'Title is required' }, { status: 400 });
    }
    if (!image || !image.trim()) {
      return NextResponse.json({ error: 'Desktop image URL is required' }, { status: 400 });
    }

    const cleanSlug = (slug || title)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');

    const existing = await prisma.specialCategory.findUnique({ where: { slug: cleanSlug } });
    if (existing) {
      return NextResponse.json({ error: `A special category with slug "${cleanSlug}" already exists.` }, { status: 400 });
    }

    const specialCategory = await prisma.specialCategory.create({
      data: {
        title: title.trim(),
        slug: cleanSlug,
        tagline: (tagline || '').trim(),
        buttonText: (buttonText || 'Explore →').trim(),
        linkUrl: (linkUrl || '').trim(),
        image: image.trim(),
        mobileImage: mobileImage ? mobileImage.trim() : null,
        bgGradient: (bgGradient || 'amber').trim(),
        sort: Number(sort) || 0,
        isActive: isActive !== undefined ? Boolean(isActive) : true,
      },
    });

    return NextResponse.json({ success: true, specialCategory });
  } catch (err: unknown) {
    console.error('[Dev SpecialCategories POST Error]:', err);
    const msg = err instanceof Error ? err.message : 'Failed to create special category';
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
    const { id, title, slug, tagline, buttonText, linkUrl, image, mobileImage, bgGradient, sort, isActive } = body;

    if (!id) {
      return NextResponse.json({ error: 'Special Category ID is required' }, { status: 400 });
    }

    const cleanSlug = slug
      ? slug
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)+/g, '')
      : undefined;

    const specialCategory = await prisma.specialCategory.update({
      where: { id },
      data: {
        ...(title !== undefined ? { title: title.trim() } : {}),
        ...(cleanSlug !== undefined ? { slug: cleanSlug } : {}),
        ...(tagline !== undefined ? { tagline: tagline.trim() } : {}),
        ...(buttonText !== undefined ? { buttonText: buttonText.trim() } : {}),
        ...(linkUrl !== undefined ? { linkUrl: linkUrl.trim() } : {}),
        ...(image !== undefined ? { image: image.trim() } : {}),
        ...(mobileImage !== undefined ? { mobileImage: mobileImage ? mobileImage.trim() : null } : {}),
        ...(bgGradient !== undefined ? { bgGradient: bgGradient.trim() } : {}),
        ...(sort !== undefined ? { sort: Number(sort) || 0 } : {}),
        ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
      },
    });

    return NextResponse.json({ success: true, specialCategory });
  } catch (err: unknown) {
    console.error('[Dev SpecialCategories PUT Error]:', err);
    const msg = err instanceof Error ? err.message : 'Failed to update special category';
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
      return NextResponse.json({ error: 'Special Category ID is required' }, { status: 400 });
    }

    await prisma.specialCategory.delete({
      where: { id },
    });

    return NextResponse.json({ success: true, message: 'Special category deleted successfully' });
  } catch (err: unknown) {
    console.error('[Dev SpecialCategories DELETE Error]:', err);
    const msg = err instanceof Error ? err.message : 'Failed to delete special category';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
