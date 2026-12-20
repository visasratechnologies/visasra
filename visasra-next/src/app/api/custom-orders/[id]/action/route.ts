import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromRequest } from '@/lib/session';
import { serializeCustomOrder } from '@/lib/customOrderHelpers';

export const dynamic = 'force-dynamic';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const { action, note, userId, email } = body;

    let authUser = await getUserFromRequest(req);
    if (!authUser && (userId || email)) {
      authUser = await prisma.user.findFirst({
        where: {
          OR: [
            ...(email ? [{ email: String(email).toLowerCase().trim() }] : []),
            ...(userId ? [{ id: String(userId).trim() }] : []),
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

    if (!authUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const order = await prisma.customOrder.findUnique({ where: { id } });
    if (!order) {
      return NextResponse.json({ error: 'Custom order not found' }, { status: 404 });
    }
    if (order.userId !== authUser.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }
    if (order.paymentStatus === 'paid') {
      return NextResponse.json(
        { error: 'Paid custom orders are already in production and cannot be modified here.' },
        { status: 400 }
      );
    }

    if (action === 'request_changes') {
      const updated = await prisma.customOrder.update({
        where: { id: order.id },
        data: {
          status: 'changes_requested',
          customerRevisionNote: note ? String(note).trim() : 'Customer requested quotation revision',
        },
        include: { items: { orderBy: { sortOrder: 'asc' } } },
      });
      return NextResponse.json({ success: true, customOrder: serializeCustomOrder(updated) });
    }

    if (action === 'decline') {
      const updated = await prisma.customOrder.update({
        where: { id: order.id },
        data: {
          status: 'declined',
          customerRevisionNote: note ? String(note).trim() : 'Declined by customer',
        },
        include: { items: { orderBy: { sortOrder: 'asc' } } },
      });
      return NextResponse.json({ success: true, customOrder: serializeCustomOrder(updated) });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err: unknown) {
    console.error('[POST /api/custom-orders/[id]/action] Error:', err);
    return NextResponse.json({ error: 'Failed to update custom request' }, { status: 500 });
  }
}
