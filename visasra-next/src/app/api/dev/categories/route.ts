import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getFounderFromRequest } from '@/lib/jwt';
import { mergeCategoryProducts } from '@/lib/catalogHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    const categories = await prisma.category.findMany({
      include: {
        products: {
          select: { id: true, name: true, price: true, estMin: true, estMax: true, image: true, tag: true },
        },
        productPlacements: {
          include: {
            product: {
              select: { id: true, name: true, price: true, estMin: true, estMax: true, image: true, tag: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { sort: 'asc' },
    });

    const formatted = categories.map((c) => {
      const mergedProducts = mergeCategoryProducts(c.products, c.productPlacements);
      return {
        id: c.id,
        slug: c.slug,
        name: c.name,
        image: c.image,
        bannerImage: c.bannerImage || null,
        bannerMobileImage: c.bannerMobileImage || null,
        group: c.group || 'general',
        sort: c.sort,
        productCount: mergedProducts.length,
        products: mergedProducts.map(p => ({
          ...p,
          price: Number(p.price),
          estMin: Number(p.estMin),
          estMax: Number(p.estMax),
        })),
      };
    });

    return NextResponse.json({ categories: formatted });
  } catch (err: unknown) {
    console.error('[Categories API GET Error]:', err);
    return NextResponse.json({ categories: [] }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const founder = await getFounderFromRequest(req);
    if (!founder) {
      return NextResponse.json({ error: 'Unauthorized: Master founder privileges required' }, { status: 401 });
    }

    const body = await req.json();
    const { name, slug, image, bannerImage, bannerMobileImage, group, sort } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Category name is required' }, { status: 400 });
    }
    if (!image || !image.trim()) {
      return NextResponse.json({ error: 'Category image URL is required' }, { status: 400 });
    }

    const cleanSlug = (slug || name)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');

    // Check if slug already exists
    const existing = await prisma.category.findUnique({ where: { slug: cleanSlug } });
    if (existing) {
      return NextResponse.json({ error: `A category with slug "${cleanSlug}" already exists.` }, { status: 400 });
    }

    const category = await prisma.category.create({
      data: {
        name: name.trim(),
        slug: cleanSlug,
        image: image.trim(),
        bannerImage: bannerImage && typeof bannerImage === 'string' && bannerImage.trim() ? bannerImage.trim() : null,
        bannerMobileImage: bannerMobileImage && typeof bannerMobileImage === 'string' && bannerMobileImage.trim() ? bannerMobileImage.trim() : null,
        group: (group || 'general').trim(),
        sort: Number(sort) || 0,
      },
    });

    try {
      revalidatePath('/', 'page');
      revalidatePath('/dev', 'page');
      revalidatePath('/api/categories');
    } catch {}

    return NextResponse.json({ success: true, category });
  } catch (err: unknown) {
    console.error('[Categories API POST Error]:', err);
    const msg = err instanceof Error ? err.message : 'Failed to create category';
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
    const { id, name, slug, image, bannerImage, bannerMobileImage, group, sort } = body;

    if (!id) {
      return NextResponse.json({ error: 'Category ID is required' }, { status: 400 });
    }

    const cleanSlug = slug
      ? slug
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)+/g, '')
      : undefined;

    const category = await prisma.category.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name: name.trim() } : {}),
        ...(cleanSlug !== undefined ? { slug: cleanSlug } : {}),
        ...(image !== undefined ? { image: image.trim() } : {}),
        ...(bannerImage !== undefined ? { bannerImage: bannerImage && typeof bannerImage === 'string' && bannerImage.trim() ? bannerImage.trim() : null } : {}),
        ...(bannerMobileImage !== undefined ? { bannerMobileImage: bannerMobileImage && typeof bannerMobileImage === 'string' && bannerMobileImage.trim() ? bannerMobileImage.trim() : null } : {}),
        ...(group !== undefined ? { group: group.trim() } : {}),
        ...(sort !== undefined ? { sort: Number(sort) || 0 } : {}),
      },
    });

    try {
      revalidatePath('/', 'page');
      revalidatePath('/dev', 'page');
      revalidatePath('/api/categories');
    } catch {}

    return NextResponse.json({ success: true, category });
  } catch (err: unknown) {
    console.error('[Categories API PUT Error]:', err);
    const msg = err instanceof Error ? err.message : 'Failed to update category';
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
      return NextResponse.json({ error: 'Category ID is required' }, { status: 400 });
    }

    // Cascade delete products in this category
    await prisma.category.delete({
      where: { id },
    });

    try {
      revalidatePath('/', 'page');
      revalidatePath('/dev', 'page');
      revalidatePath('/api/categories');
    } catch {}

    return NextResponse.json({ success: true, message: 'Category and all associated products deleted successfully' });
  } catch (err: unknown) {
    console.error('[Categories API DELETE Error]:', err);
    const msg = err instanceof Error ? err.message : 'Failed to delete category';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
