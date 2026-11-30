import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getFounderFromRequest } from '@/lib/jwt';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const categoryId = searchParams.get('categoryId');

    const products = await prisma.productCatalog.findMany({
      where: categoryId ? { categoryId } : undefined,
      include: {
        category: {
          select: { id: true, name: true, slug: true, group: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const formatted = products.map((p) => ({
      ...p,
      price: Number(p.price),
      estMin: Number(p.estMin),
      estMax: Number(p.estMax),
    }));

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
    const { name, categoryId, price, estMin, estMax, image, description, tag, unit, types } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Product name is required' }, { status: 400 });
    }
    if (!categoryId) {
      return NextResponse.json({ error: 'Please select a category for this product' }, { status: 400 });
    }
    if (!image || !image.trim()) {
      return NextResponse.json({ error: 'Product image URL is required' }, { status: 400 });
    }

    const min = Number(estMin) || Number(price) || 500;
    const max = Number(estMax) || Math.round(min * 1.3);
    const exactPrice = Number(price) || min;

    const product = await prisma.productCatalog.create({
      data: {
        name: name.trim(),
        categoryId,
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

    try {
      revalidatePath('/', 'page');
      revalidatePath('/dev', 'page');
      revalidatePath('/api/categories');
    } catch {}

    return NextResponse.json({ success: true, product });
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
    const { id, name, categoryId, price, estMin, estMax, image, description, tag, unit, types } = body;

    if (!id) {
      return NextResponse.json({ error: 'Product ID is required' }, { status: 400 });
    }

    const updateData: Record<string, unknown> = {};
    if (name !== undefined) updateData.name = name.trim();
    if (categoryId !== undefined) updateData.categoryId = categoryId;
    if (price !== undefined) updateData.price = Number(price);
    if (estMin !== undefined) updateData.estMin = Number(estMin);
    if (estMax !== undefined) updateData.estMax = Number(estMax);
    if (image !== undefined) updateData.image = image.trim();
    if (description !== undefined) updateData.description = description ? String(description).trim() : null;
    if (tag !== undefined) updateData.tag = tag ? String(tag).trim() : null;
    if (unit !== undefined) updateData.unit = unit;
    if (types !== undefined) updateData.types = types;

    const product = await prisma.productCatalog.update({
      where: { id },
      data: updateData,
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
