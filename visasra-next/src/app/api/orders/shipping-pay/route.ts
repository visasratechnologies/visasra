import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromRequest } from '@/lib/session';

export const dynamic = 'force-dynamic';
export const preferredRegion = 'sin1';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { orderId, userId, email } = body;

    if (!orderId) {
      return NextResponse.json({ error: 'Order ID is required' }, { status: 400 });
    }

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
      return NextResponse.json({ error: 'Authentication required to pay shipping fee' }, { status: 401 });
    }

    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }
    if (order.userId !== authUser.id) {
      return NextResponse.json({ error: 'Unauthorized for this order' }, { status: 403 });
    }
    if (order.shippingPaymentStatus === 'paid') {
      return NextResponse.json({
        success: true,
        alreadyPaid: true,
        newWalletBalance: Number(authUser.walletBalance) || 0,
        order,
      });
    }
    if (order.shippingPaymentStatus !== 'requested') {
      return NextResponse.json(
        { error: 'Shipping bill has not been generated for this order yet.' },
        { status: 400 }
      );
    }

    const totalDue = Math.max(0, Number(order.shippingFee || 0) + Number(order.customsFee || 0));

    const result = await prisma.$transaction(async (tx) => {
      const freshUser = await tx.user.findUnique({
        where: { id: authUser!.id },
        select: { id: true, walletBalance: true },
      });
      if (!freshUser) {
        throw new Error('Customer account not found');
      }
      const currentBal = Number(freshUser.walletBalance) || 0;
      if (currentBal < totalDue) {
        const shortfall = Math.ceil(totalDue - currentBal);
        const err = new Error(`INSUFFICIENT_FUNDS:${shortfall}`);
        throw err;
      }

      const updatedUser =
        totalDue > 0
          ? await tx.user.update({
              where: { id: freshUser.id },
              data: { walletBalance: { decrement: totalDue } },
            })
          : freshUser;

      if (totalDue > 0) {
        await tx.walletTransaction.create({
          data: {
            userId: freshUser.id,
            type: 'debit',
            amount: totalDue,
            note: `Shipping & Packing Fee for Order #${order.orderNumber}${order.parcelWeightKg ? ` (${order.parcelWeightKg} kg)` : ''}`,
          },
        });
      }

      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: {
          shippingPaymentStatus: 'paid',
          shippingPaidAt: new Date(),
        },
      });

      await tx.orderTrackingStage.updateMany({
        where: { orderId: order.id, stageKey: 'packed' },
        data: {
          status: 'done',
          note: `Shipping paid (₹${totalDue.toLocaleString('en-IN')}) · Cleared for courier dispatch`,
        },
      });

      return {
        newWalletBalance: Number(updatedUser.walletBalance) || 0,
        updatedOrder,
      };
    });

    return NextResponse.json({
      success: true,
      message: `Shipping fee of ₹${totalDue.toLocaleString('en-IN')} paid! Your parcel is cleared for dispatch.`,
      newWalletBalance: result.newWalletBalance,
      order: result.updatedOrder,
    });
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : 'Failed to process shipping payment';
    if (rawMsg.startsWith('INSUFFICIENT_FUNDS:')) {
      const shortfall = Number(rawMsg.split(':')[1] || 0);
      return NextResponse.json(
        { error: `Insufficient wallet balance. Top up ₹${shortfall.toLocaleString('en-IN')} to complete shipping payment.`, shortfall },
        { status: 400 }
      );
    }
    console.error('[Shipping Pay API Error]:', err);
    return NextResponse.json({ error: rawMsg }, { status: 500 });
  }
}
