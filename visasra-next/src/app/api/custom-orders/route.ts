import { after, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromRequest } from '@/lib/session';
import { serializeCustomOrder } from '@/lib/customOrderHelpers';
import { notifyAdminCustomOrder } from '@/lib/orderEmails';

export const dynamic = 'force-dynamic';
export const preferredRegion = 'sin1';

async function resolveAuthUser(req: Request, bodyUserId?: string, bodyEmail?: string) {
  let authUser = await getUserFromRequest(req);
  if (!authUser && (bodyUserId || bodyEmail)) {
    authUser = await prisma.user.findFirst({
      where: {
        OR: [
          ...(bodyEmail ? [{ email: String(bodyEmail).toLowerCase().trim() }] : []),
          ...(bodyUserId ? [{ id: String(bodyUserId).trim() }] : []),
        ],
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        location: true,
        avatar: true,
        walletBalance: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
  }
  return authUser;
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const userIdParam = url.searchParams.get('userId') || undefined;
    const emailParam = url.searchParams.get('email') || undefined;

    const authUser = await resolveAuthUser(req, userIdParam, emailParam);
    if (!authUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const customOrders = await prisma.customOrder.findMany({
      where: { userId: authUser.id },
      include: {
        items: { orderBy: { sortOrder: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({
      customOrders: customOrders.map(serializeCustomOrder),
    });
  } catch (err: unknown) {
    console.error('[GET /api/custom-orders] Error:', err);
    return NextResponse.json({ error: 'Failed to load custom requests' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      userId,
      email,
      mode = 'customization',
      requiredDeliveryDate,
      eventDate,
      deliveryAddress,
      cityArea,
      preferredDeliveryTime,
      contactNumber,
      customerNotes,
      items,
    } = body;

    const authUser = await resolveAuthUser(req, userId, email);
    if (!authUser) {
      return NextResponse.json({ error: 'Please sign in to submit your request' }, { status: 401 });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'Please add at least one product to your request' }, { status: 400 });
    }

    if (items.length > 10) {
      return NextResponse.json({ error: 'Maximum 10 products allowed per request' }, { status: 400 });
    }

    if (!requiredDeliveryDate || !cityArea || !contactNumber) {
      return NextResponse.json(
        { error: 'Required delivery date, city/area, and contact number are required' },
        { status: 400 }
      );
    }

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it?.productName?.trim() || !it?.productDescription?.trim() || !it?.productCategory?.trim()) {
        return NextResponse.json(
          { error: `Product ${i + 1}: Name, description, and category are required` },
          { status: 400 }
        );
      }
      if (!it?.referenceImage?.trim()) {
        return NextResponse.json(
          { error: `Product ${i + 1}: Reference photo is required` },
          { status: 400 }
        );
      }
      if (it.vendorMode === 'specific' && !it.vendorName?.trim()) {
        return NextResponse.json(
          { error: `Product ${i + 1}: Please enter vendor/shop name or choose "Find one for me"` },
          { status: 400 }
        );
      }
    }

    const orderNumber = `CO${Math.floor(1000 + Math.random() * 9000)}${String(Date.now()).slice(-2)}`;

    const created = await prisma.customOrder.create({
      data: {
        orderNumber,
        userId: authUser.id,
        mode: mode === 'go_to_shop' ? 'go_to_shop' : 'customization',
        status: 'quote_requested',
        requiredDeliveryDate: String(requiredDeliveryDate).trim(),
        eventDate: eventDate ? String(eventDate).trim() : null,
        deliveryAddress: deliveryAddress || null,
        cityArea: String(cityArea).trim(),
        preferredDeliveryTime: preferredDeliveryTime ? String(preferredDeliveryTime).trim() : null,
        contactNumber: String(contactNumber).trim(),
        customerNotes: customerNotes ? String(customerNotes).trim() : null,
        items: {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          create: items.map((it: any, idx: number) => ({
            sortOrder: idx,
            productName: String(it.productName).trim(),
            referenceImage: String(it.referenceImage).trim(),
            productDescription: String(it.productDescription).trim(),
            productCategory: String(it.productCategory).trim(),
            brand: it.brand ? String(it.brand).trim() : null,
            quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
            budgetType: it.budgetType === 'total' ? 'total' : 'per_piece',
            approxBudget: Math.max(0, Number(it.approxBudget) || 0),
            vendorMode:
              it.vendorMode === 'find_for_me'
                ? 'find_for_me'
                : it.vendorMode === 'same_as_first' && idx > 0
                  ? 'same_as_first'
                  : 'specific',
            vendorName: it.vendorName ? String(it.vendorName).trim() : null,
            shopLocation: it.shopLocation ? String(it.shopLocation).trim() : null,
            vendorPhone: it.vendorPhone ? String(it.vendorPhone).trim() : null,
            productLink: it.productLink ? String(it.productLink).trim() : null,
            productScreenshot: it.productScreenshot ? String(it.productScreenshot).trim() : null,
            customisationTypes: Array.isArray(it.customisationTypes) ? it.customisationTypes : [],
            specialInstructions: it.specialInstructions ? String(it.specialInstructions).trim() : null,
            designFiles: Array.isArray(it.designFiles) ? it.designFiles : [],
          })),
        },
      },
      include: {
        items: { orderBy: { sortOrder: 'asc' } },
      },
    });

    const serialized = serializeCustomOrder(created);

    after(() =>
      notifyAdminCustomOrder({
        orderNumber: serialized.orderNumber,
        eventType: 'quote_requested',
        customerName: authUser.name,
        customerEmail: authUser.email,
        contactNumber: serialized.contactNumber,
        cityArea: serialized.cityArea,
        requiredDeliveryDate: serialized.requiredDeliveryDate,
        preferredDeliveryTime: serialized.preferredDeliveryTime,
        items: serialized.items.map((it) => ({
          productName: it.productName,
          quantity: it.quantity,
          vendorName: it.vendorName,
          shopLocation: it.shopLocation,
          vendorMode: it.vendorMode,
        })),
      })
    );

    return NextResponse.json({
      success: true,
      customOrder: serialized,
    });
  } catch (err: unknown) {
    console.error('[POST /api/custom-orders] Error:', err);
    return NextResponse.json({ error: 'Failed to submit custom request' }, { status: 500 });
  }
}
