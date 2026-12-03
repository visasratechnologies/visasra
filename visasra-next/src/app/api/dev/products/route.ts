import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getFounderFromRequest } from '@/lib/jwt';
import { extractProductCategoryIds } from '@/lib/catalogHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const categoryId = searchParams.get('categoryId');

    const products = await prisma.productCatalog.findMany({
      where: categoryId
        ? {
            OR: [
              { categoryId },
              { placements: { some: { categoryId } } },
            ],
          }
        : undefined,
      include: {
        category: {
          select: { id: true, name: true, slug: true, group: true },
        },
        placements: {
          include: {
            category: {
              select: { id: true, name: true, slug: true, group: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const formatted = products.map(({ placements, ...p }) => {
      const categoryIds = extractProductCategoryIds(p.categoryId, placements);
      const linkedCats = [
        ...(p.category ? [p.category] : []),
        ...placements.map((pl) => pl.category).filter(Boolean),
      ].filter((cat, idx, arr) => arr.findIndex((x) => x.id === cat.id) === idx);

      return {
        ...p,
        categoryIds,
        categories: linkedCats,
        price: Number(p.price),
        estMin: Number(p.estMin),
        estMax: Number(p.estMax),
      };
    });

    return NextResponse.json({ products: formatted });
  } catch (err: unknown) {
    console.error('[Products API GET Error]:', err);
    return NextResponse.json({ products: [] }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const founder = await getFounderFromRequest(req);
    if (!founder) {
      return NextResponse.json({ error: 'Unauthorized: Master founder privileges required' }, { status: 401 });
    }

    const body = await req.json();
    const { name, categoryId, categoryIds, price, estMin, estMax, image, description, tag, unit, types } = body;

    const normalizedCatIds: string[] = Array.isArray(categoryIds)
      ? Array.from(new Set(categoryIds.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)))
      : [];
    const primaryCategoryId = (typeof categoryId === 'string' && categoryId.trim()) ? categoryId.trim() : (normalizedCatIds[0] || '');

    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Product name is required' }, { status: 400 });
    }
    if (!primaryCategoryId) {
      return NextResponse.json({ error: 'Please select at least one category for this product' }, { status: 400 });
    }
    if (!image || !image.trim()) {
      return NextResponse.json({ error: 'Product image URL is required' }, { status: 400 });
    }

    const extraCategoryIds = normalizedCatIds.filter((cid) => cid !== primaryCategoryId);
    const min = Number(estMin) || Number(price) || 500;
    const max = Number(estMax) || Math.round(min * 1.3);
    const exactPrice = Number(price) || min;

    const product = await prisma.$transaction(async (tx) => {
      const created = await tx.productCatalog.create({
        data: {
          name: name.trim(),
          categoryId: primaryCategoryId,
          price: exactPrice,
          estMin: min,
          estMax: max,
          image: image.trim(),
          description: description ? String(description).trim() : null,
          tag: tag ? String(tag).trim() : null,
          unit: unit || 'piece',
          types: types !== undefined ? types : null,
        },
      });

      if (extraCategoryIds.length > 0) {
        await tx.productCategoryPlacement.createMany({
          data: extraCategoryIds.map((cid) => ({
            productId: created.id,
            categoryId: cid,
          })),
          skipDuplicates: true,
        });
      }

      return created;
    });

    try {
      revalidatePath('/', 'page');
      revalidatePath('/dev', 'page');
      revalidatePath('/api/categories');
    } catch {}

    return NextResponse.json({
      success: true,
      product: {
        ...product,
        categoryIds: [primaryCategoryId, ...extraCategoryIds],
      },
    });
  } catch (err: unknown) {
    console.error('[Products API POST Error]:', err);
    const msg = err instanceof Error ? err.message : 'Failed to create product';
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
    const { id, name, categoryId, categoryIds, price, estMin, estMax, image, description, tag, unit, types } = body;

    if (!id) {
      return NextResponse.json({ error: 'Product ID is required' }, { status: 400 });
    }

    const existing = await prisma.productCatalog.findUnique({
      where: { id },
      select: { categoryId: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const normalizedCatIds: string[] | null = Array.isArray(categoryIds)
      ? Array.from(new Set(categoryIds.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)))
      : null;

    const resolvedPrimaryCategoryId =
      typeof categoryId === 'string' && categoryId.trim()
        ? categoryId.trim()
        : (normalizedCatIds && normalizedCatIds[0]) || existing.categoryId;

    const updateData: Record<string, unknown> = {};
    if (name !== undefined) updateData.name = name.trim();
    if (categoryId !== undefined || (normalizedCatIds && normalizedCatIds.length > 0)) {
      updateData.categoryId = resolvedPrimaryCategoryId;
    }
    if (price !== undefined) updateData.price = Number(price);
    if (estMin !== undefined) updateData.estMin = Number(estMin);
    if (estMax !== undefined) updateData.estMax = Number(estMax);
    if (image !== undefined) updateData.image = image.trim();
    if (description !== undefined) updateData.description = description ? String(description).trim() : null;
    if (tag !== undefined) updateData.tag = tag ? String(tag).trim() : null;
    if (unit !== undefined) updateData.unit = unit;
    if (types !== undefined) updateData.types = types;

    const product = await prisma.$transaction(async (tx) => {
      const updated = await tx.productCatalog.update({
        where: { id },
        data: updateData,
      });

      if (normalizedCatIds !== null) {
        const extraCategoryIds = normalizedCatIds.filter((cid) => cid !== resolvedPrimaryCategoryId);
        await tx.productCategoryPlacement.deleteMany({
          where: { productId: id },
        });
        if (extraCategoryIds.length > 0) {
          await tx.productCategoryPlacement.createMany({
            data: extraCategoryIds.map((cid) => ({
              productId: id,
              categoryId: cid,
            })),
            skipDuplicates: true,
          });
        }
      } else if (categoryId !== undefined) {
        // Ensure new primary category is not duplicated inside extra placements
        await tx.productCategoryPlacement.deleteMany({
          where: { productId: id, categoryId: resolvedPrimaryCategoryId },
        });
      }

      return updated;
    });

    try {
      revalidatePath('/', 'page');
      revalidatePath('/dev', 'page');
      revalidatePath('/api/categories');
    } catch {}

    return NextResponse.json({ success: true, product });
  } catch (err: unknown) {
    console.error('[Products API PUT Error]:', err);
    const msg = err instanceof Error ? err.message : 'Failed to update product';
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
      return NextResponse.json({ error: 'Product ID is required' }, { status: 400 });
    }

    await prisma.productCatalog.delete({
      where: { id },
    });

    try {
      revalidatePath('/', 'page');
      revalidatePath('/dev', 'page');
      revalidatePath('/api/categories');
    } catch {}

    return NextResponse.json({ success: true, message: 'Product deleted successfully' });
  } catch (err: unknown) {
    console.error('[Products API DELETE Error]:', err);
    const msg = err instanceof Error ? err.message : 'Failed to delete product';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
