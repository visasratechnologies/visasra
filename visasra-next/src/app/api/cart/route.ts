import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { getUserFromRequest } from '@/lib/session';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const preferredRegion = 'sin1';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  Pragma: 'no-cache',
};

interface IncomingCartItem {
  id?: string;
  productId?: string;
  name: string;
  qty?: number;
  priceMin?: number;
  priceMax?: number;
  image?: string;
  images?: string[];
  notes?: string;
  sourceType?: string;
  sourceUrl?: string;
  categoryName?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeItemImage(img?: string | null): string | null {
  if (typeof img !== 'string') return null;
  const trimmed = img.trim();
  if (!trimmed || trimmed.startsWith('/images/categories/')) return null;
  return trimmed;
}

function normalizeSourceType(rawType?: string | null): 'catalog' | 'mind' | 'online' {
  if (rawType === 'online' || rawType === 'mind' || rawType === 'catalog') return rawType;
  return 'catalog';
}

// Helper to format CartItem create/createMany payload consistently
function buildCartItemData(cartId: string, raw: IncomingCartItem) {
  const hasMin = raw.priceMin !== undefined && raw.priceMin !== null && !Number.isNaN(Number(raw.priceMin));
  const hasMax = raw.priceMax !== undefined && raw.priceMax !== null && !Number.isNaN(Number(raw.priceMax));
  const minVal = hasMin ? Math.max(0, Number(raw.priceMin)) : 0;
  const maxVal = hasMax ? Math.max(minVal, Number(raw.priceMax)) : minVal;
  const sourceType = normalizeSourceType(raw.sourceType);
  const cleanImages = Array.isArray(raw.images)
    ? raw.images.filter((u): u is string => typeof u === 'string' && u.trim().length > 0 && !u.startsWith('/images/categories/'))
    : [];
  const cleanPrimaryImage = sanitizeItemImage(raw.image) || cleanImages[0] || null;
  const validId = typeof raw.id === 'string' && UUID_RE.test(raw.id.trim()) ? raw.id.trim() : undefined;

  return {
    ...(validId ? { id: validId } : {}),
    cartId,
    productId: raw.productId || null,
    name: raw.name.trim(),
    qty: Math.max(1, raw.qty || 1),
    priceMin: minVal,
    priceMax: maxVal,
    image: cleanPrimaryImage,
    images: cleanImages.length > 0 ? (cleanImages as unknown as Prisma.InputJsonValue) : undefined,
    notes: raw.notes?.trim() || null,
    sourceType,
    sourceUrl: sourceType === 'catalog' ? null : (raw.sourceUrl?.trim() || null),
    categoryName: raw.categoryName?.trim() || null,
  };
}

// Helper to format CartItem for the frontend
function formatCartItem(it: {
  id: string;
  productId: string | null;
  name: string;
  qty: number;
  priceMin: Prisma.Decimal | number;
  priceMax: Prisma.Decimal | number;
  image: string | null;
  images: unknown;
  notes: string | null;
  sourceType: string;
  sourceUrl: string | null;
  categoryName: string | null;
}) {
  let parsedImages: string[] | undefined = undefined;
  if (Array.isArray(it.images)) {
    parsedImages = it.images as string[];
  } else if (typeof it.images === 'string') {
    try {
      parsedImages = JSON.parse(it.images);
    } catch {}
  }

  return {
    id: it.id,
    productId: it.productId || undefined,
    name: it.name,
    qty: it.qty,
    priceMin: Number(it.priceMin),
    priceMax: Number(it.priceMax),
    image: it.image || undefined,
    images: parsedImages,
    notes: it.notes || undefined,
    sourceType: it.sourceType,
    sourceUrl: it.sourceUrl || undefined,
    categoryName: it.categoryName || undefined,
  };
}

export async function GET(req: Request) {
  try {
    const user = await getUserFromRequest(req);
    if (!user) {
      return NextResponse.json(
        { error: 'Authentication required', unauthenticated: true },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const cart = await prisma.cart.upsert({
      where: { userId: user.id },
      update: {},
      create: { userId: user.id },
      include: {
        items: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    const items = cart.items.map(formatCartItem);
    return NextResponse.json({ success: true, items, cartId: cart.id }, { headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch cart';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const user = await getUserFromRequest(req);

    if (!user) {
      return NextResponse.json({ error: 'User must be authenticated to persist cart to database' }, { status: 401 });
    }

    const { action, items, item } = body;

    const cart = await prisma.cart.upsert({
      where: { userId: user.id },
      update: {},
      create: { userId: user.id },
      include: { items: true },
    });

    // 1. Atomically replace the user's cart with the authoritative client list (action: 'replace')
    if (action === 'replace' && Array.isArray(items)) {
      const validRows = (items as IncomingCartItem[])
        .filter((raw) => raw && typeof raw.name === 'string' && raw.name.trim().length > 0)
        .map((raw) => buildCartItemData(cart.id, raw));

      await prisma.$transaction(async (tx) => {
        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
        if (validRows.length > 0) {
          await tx.cartItem.createMany({ data: validRows });
        }
      });
    } else if (action === 'sync' && Array.isArray(items)) {
      // 2. Reconcile missing local items into DB without duplicating existing quantities (action: 'sync')
      const ops = [];
      for (const raw of items as IncomingCartItem[]) {
        if (!raw.name) continue;
        const existing = cart.items.find(
          (i) =>
            (raw.id && i.id === raw.id) ||
            (raw.productId && i.productId === raw.productId) ||
            (i.name.toLowerCase() === raw.name.toLowerCase() && i.sourceType === (raw.sourceType || 'catalog'))
        );

        if (existing) {
          const desiredQty = Math.max(existing.qty, raw.qty || 1);
          const hasIncomingMin = raw.priceMin !== undefined && raw.priceMin !== null && !Number.isNaN(Number(raw.priceMin));
          const hasIncomingMax = raw.priceMax !== undefined && raw.priceMax !== null && !Number.isNaN(Number(raw.priceMax));
          const nextMin = hasIncomingMin ? Math.max(0, Number(raw.priceMin)) : Number(existing.priceMin);
          const nextMax = hasIncomingMax ? Math.max(nextMin, Number(raw.priceMax)) : Number(existing.priceMax);
          if (
            desiredQty !== existing.qty ||
            nextMin !== Number(existing.priceMin) ||
            nextMax !== Number(existing.priceMax) ||
            (raw.notes && raw.notes.trim() && raw.notes.trim() !== (existing.notes || ''))
          ) {
            ops.push(
              prisma.cartItem.update({
                where: { id: existing.id },
                data: {
                  qty: desiredQty,
                  priceMin: nextMin,
                  priceMax: nextMax,
                  notes: raw.notes?.trim() || existing.notes,
                },
              })
            );
          }
        } else {
          ops.push(
            prisma.cartItem.create({
              data: buildCartItemData(cart.id, raw),
            })
          );
        }
      }
      if (ops.length > 0) {
        await Promise.all(ops);
      }
    } else if (action === 'merge' && Array.isArray(items)) {
      const ops = [];
      for (const raw of items as IncomingCartItem[]) {
        if (!raw.name) continue;

        // Check if an identical item already exists
        const incomingData = buildCartItemData(cart.id, raw);
        const existing = cart.items.find(
          (i) =>
            (raw.productId ? i.productId === raw.productId : i.name.toLowerCase() === incomingData.name.toLowerCase()) &&
            i.sourceType === incomingData.sourceType &&
            (i.notes || '') === (incomingData.notes || '') &&
            (i.sourceUrl || '') === (incomingData.sourceUrl || '') &&
            Number(i.priceMin) === incomingData.priceMin &&
            Number(i.priceMax) === incomingData.priceMax
        );

        if (existing) {
          ops.push(
            prisma.cartItem.update({
              where: { id: existing.id },
              data: {
                qty: existing.qty + incomingData.qty,
              },
            })
          );
        } else {
          ops.push(
            prisma.cartItem.create({
              data: incomingData,
            })
          );
        }
      }
      if (ops.length > 0) {
        await Promise.all(ops);
      }
    } else if (item && typeof item === 'object') {
      // 3. Add single item (only increment qty when name, sourceType, notes, sourceUrl, and budget all match)
      const raw = item as IncomingCartItem;
      if (!raw.name || !raw.name.trim()) {
        return NextResponse.json({ error: 'Item name is required' }, { status: 400 });
      }

      const incomingData = buildCartItemData(cart.id, raw);
      const existing = cart.items.find(
        (i) =>
          (raw.id && i.id === raw.id) ||
          ((raw.productId ? i.productId === raw.productId : i.name.toLowerCase() === incomingData.name.toLowerCase()) &&
            i.sourceType === incomingData.sourceType &&
            (i.notes || '') === (incomingData.notes || '') &&
            (i.sourceUrl || '') === (incomingData.sourceUrl || '') &&
            Number(i.priceMin) === incomingData.priceMin &&
            Number(i.priceMax) === incomingData.priceMax)
      );

      if (existing) {
        await prisma.cartItem.update({
          where: { id: existing.id },
          data: {
            qty: existing.qty + incomingData.qty,
          },
        });
      } else {
        await prisma.cartItem.create({
          data: incomingData,
        });
      }
    }

    // Return fresh list of all cart items
    const itemsList = await prisma.cartItem.findMany({
      where: { cartId: cart.id },
      orderBy: { createdAt: 'asc' },
    });

    const formatted = itemsList.map(formatCartItem);
    return NextResponse.json({ success: true, items: formatted }, { headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update cart';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const user = await getUserFromRequest(req);

    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { id, qty, notes, priceMin, priceMax, name, image, images, sourceType, sourceUrl, categoryName } = body;

    if (!id) {
      return NextResponse.json({ error: 'Item ID is required' }, { status: 400 });
    }

    const cart = await prisma.cart.findUnique({
      where: { userId: user.id },
    });

    if (!cart) {
      return NextResponse.json({ error: 'Cart not found' }, { status: 404 });
    }

    // If quantity is set to 0 or below, remove item
    if (typeof qty === 'number' && qty <= 0) {
      await prisma.cartItem.deleteMany({
        where: { id, cartId: cart.id },
      });
    } else {
      const updateData: {
        qty?: number;
        notes?: string | null;
        priceMin?: number;
        priceMax?: number;
        name?: string;
        image?: string | null;
        images?: Prisma.InputJsonValue;
        sourceType?: string;
        sourceUrl?: string | null;
        categoryName?: string | null;
      } = {};

      if (typeof qty === 'number') updateData.qty = Math.max(1, qty);
      if (typeof notes === 'string') updateData.notes = notes.trim() || null;
      if (typeof priceMin === 'number' && !Number.isNaN(priceMin)) updateData.priceMin = Math.max(0, priceMin);
      if (typeof priceMax === 'number' && !Number.isNaN(priceMax)) {
        const minBound = updateData.priceMin ?? 0;
        updateData.priceMax = Math.max(minBound, priceMax);
      }
      if (typeof name === 'string' && name.trim()) updateData.name = name.trim();
      if (typeof image === 'string') updateData.image = sanitizeItemImage(image);
      if (Array.isArray(images)) {
        const cleanImgs = images.filter(
          (u): u is string => typeof u === 'string' && u.trim().length > 0 && !u.startsWith('/images/categories/')
        );
        updateData.images = cleanImgs as unknown as Prisma.InputJsonValue;
      }
      if (typeof sourceType === 'string') {
        const normType = normalizeSourceType(sourceType);
        updateData.sourceType = normType;
        if (normType === 'catalog') {
          updateData.sourceUrl = null;
        }
      }
      if (typeof sourceUrl === 'string' && updateData.sourceType !== 'catalog') {
        updateData.sourceUrl = sourceUrl.trim() || null;
      }
      if (typeof categoryName === 'string') {
        updateData.categoryName = categoryName.trim() || null;
      }

      const updated = await prisma.cartItem.updateMany({
        where: { id, cartId: cart.id },
        data: updateData,
      });

      if (updated.count === 0 && typeof name === 'string' && name.trim()) {
        await prisma.cartItem.create({
          data: buildCartItemData(cart.id, body as IncomingCartItem),
        });
      }
    }

    const itemsList = await prisma.cartItem.findMany({
      where: { cartId: cart.id },
      orderBy: { createdAt: 'asc' },
    });

    const formatted = itemsList.map(formatCartItem);
    return NextResponse.json({ success: true, items: formatted }, { headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to modify cart item';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const user = await getUserFromRequest(req);

    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const id = searchParams.get('id');
    const clearAll = searchParams.get('clearAll') === 'true';

    const cart = await prisma.cart.findUnique({
      where: { userId: user.id },
    });

    if (!cart) {
      return NextResponse.json({ success: true, items: [] });
    }

    if (clearAll) {
      await prisma.cartItem.deleteMany({
        where: { cartId: cart.id },
      });
    } else if (id) {
      await prisma.cartItem.deleteMany({
        where: {
          cartId: cart.id,
          OR: [
            { id },
            { productId: id },
            { name: { equals: id, mode: 'insensitive' } },
          ],
        },
      });
    }

    const itemsList = await prisma.cartItem.findMany({
      where: { cartId: cart.id },
      orderBy: { createdAt: 'asc' },
    });

    const formatted = itemsList.map(formatCartItem);
    return NextResponse.json({ success: true, items: formatted }, { headers: NO_STORE_HEADERS });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to delete from cart';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
