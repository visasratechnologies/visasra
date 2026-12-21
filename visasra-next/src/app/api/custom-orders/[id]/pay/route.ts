import { after, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromRequest } from '@/lib/session';
import { serializeCustomOrder } from '@/lib/customOrderHelpers';
import { verifyRazorpayPaymentSignature } from '@/lib/razorpayServer';
import { notifyAdminCustomOrder } from '@/lib/orderEmails';

export const dynamic = 'force-dynamic';
export const preferredRegion = 'sin1';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const { userId, email, razorpayTopup } = body;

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

    const order = await prisma.customOrder.findUnique({
      where: { id },
      include: { items: { orderBy: { sortOrder: 'asc' } } },
    });

    if (!order) {
      return NextResponse.json({ error: 'Custom request not found' }, { status: 404 });
    }

    if (order.userId !== authUser.id) {
      return NextResponse.json({ error: 'Unauthorized for this custom order' }, { status: 403 });
    }

    if (order.paymentStatus === 'paid') {
      return NextResponse.json({
        success: true,
        alreadyPaid: true,
        newWalletBalance: Number(authUser.walletBalance) || 0,
        customOrder: serializeCustomOrder(order),
      });
    }

    const totalQuoted = Number(order.totalQuotedAmount || 0);
    if (totalQuoted <= 0 || order.status === 'quote_requested' || order.status === 'declined' || order.status === 'cancelled') {
      return NextResponse.json(
        { error: 'An active quotation has not been finalized for payment yet.' },
        { status: 400 }
      );
    }

    let verifiedTopup: { amount: number; paymentId: string; note: string } | null = null;
    if (razorpayTopup && Number(razorpayTopup.amount) > 0) {
      const topupAmount = Number(razorpayTopup.amount);
      const sigCheck = verifyRazorpayPaymentSignature(razorpayTopup);
      if (!sigCheck.valid || !sigCheck.paymentId) {
        return NextResponse.json({ error: sigCheck.error || 'Invalid Razorpay signature' }, { status: 400 });
      }
      const replayTx = await prisma.walletTransaction.findFirst({
        where: {
          OR: [
            { razorpayPaymentId: sigCheck.paymentId },
            { note: { contains: sigCheck.paymentId } },
          ],
        },
        select: { id: true },
      });
      if (replayTx) {
        return NextResponse.json({ error: 'This Razorpay payment has already been credited.' }, { status: 409 });
      }
      verifiedTopup = {
        amount: topupAmount,
        paymentId: sigCheck.paymentId,
        note: `Top-up for Custom Order #${order.orderNumber} · Razorpay: ${sigCheck.paymentId}`,
      };
    }

    const result = await prisma.$transaction(async (tx) => {
      const freshUser = await tx.user.findUnique({
        where: { id: authUser!.id },
        select: { id: true, walletBalance: true },
      });
      if (!freshUser) {
        throw new Error('Customer account not found');
      }

      const currentBalance = Number(freshUser.walletBalance) || 0;
      const effectiveBalance = currentBalance + (verifiedTopup ? verifiedTopup.amount : 0);
      if (effectiveBalance < totalQuoted) {
        const shortfall = Math.ceil(totalQuoted - effectiveBalance);
        throw new Error(`INSUFFICIENT_FUNDS:${shortfall}:${currentBalance}`);
      }

      const netDelta = (verifiedTopup ? verifiedTopup.amount : 0) - totalQuoted;
      const updatedUser = await tx.user.update({
        where: { id: freshUser.id },
        data: {
          walletBalance: netDelta >= 0 ? { increment: netDelta } : { decrement: Math.abs(netDelta) },
        },
        select: { walletBalance: true },
      });

      if (verifiedTopup) {
        await tx.walletTransaction.create({
          data: {
            userId: freshUser.id,
            type: 'credit',
            amount: verifiedTopup.amount,
            razorpayPaymentId: verifiedTopup.paymentId,
            note: verifiedTopup.note,
          },
        });
      }

      await tx.walletTransaction.create({
        data: {
          userId: freshUser.id,
          type: 'debit',
          amount: totalQuoted,
          note: `100% Quotation Payment for Custom Order #${order.orderNumber}`,
        },
      });

      const updatedOrder = await tx.customOrder.update({
        where: { id: order.id },
        data: {
          paymentStatus: 'paid',
          paidAmount: totalQuoted,
          paidAt: new Date(),
          status: 'confirmed',
        },
        include: { items: { orderBy: { sortOrder: 'asc' } } },
      });

      return {
        newWalletBalance: Number(updatedUser.walletBalance) || 0,
        customOrder: serializeCustomOrder(updatedOrder),
      };
    });

    after(() =>
      notifyAdminCustomOrder({
        orderNumber: result.customOrder.orderNumber,
        eventType: 'paid_confirmed',
        customerName: authUser!.name,
        customerEmail: authUser!.email,
        contactNumber: result.customOrder.contactNumber,
        cityArea: result.customOrder.cityArea,
        requiredDeliveryDate: result.customOrder.requiredDeliveryDate,
        preferredDeliveryTime: result.customOrder.preferredDeliveryTime,
        totalQuotedAmount: result.customOrder.totalQuotedAmount,
        items: result.customOrder.items.map((it) => ({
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
      newWalletBalance: result.newWalletBalance,
      customOrder: result.customOrder,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Payment failed';
    if (msg.startsWith('INSUFFICIENT_FUNDS:')) {
      const [, shortfallStr, balStr] = msg.split(':');
      return NextResponse.json(
        {
          error: 'INSUFFICIENT_FUNDS',
          shortfall: Number(shortfallStr) || 0,
          currentBalance: Number(balStr) || 0,
        },
        { status: 400 }
      );
    }
    console.error('[POST /api/custom-orders/[id]/pay] Error:', err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
