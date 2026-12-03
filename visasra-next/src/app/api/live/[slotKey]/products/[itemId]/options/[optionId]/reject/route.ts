import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { broadcastLiveEvent } from '@/lib/eventBus';
import { fetchSerializedLiveSession } from '@/lib/liveSessionHelpers';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ slotKey: string; itemId: string; optionId: string }> }
) {
  try {
    const { slotKey, itemId, optionId } = await params;
    const decodedKey = decodeURIComponent(slotKey);
    const body = await req.json().catch(() => ({}));
    const rejectionReason = typeof body?.reason === 'string' && body.reason.trim()
      ? body.reason.trim()
      : null;

    // 1. Fetch target option with related order item and order
    const targetOption = await prisma.productOption.findUnique({
      where: { id: optionId },
      include: {
        orderItem: {
          include: {
            order: true,
          },
        },
      },
    });

    if (!targetOption) {
      return NextResponse.json({ error: 'Product option not found' }, { status: 404 });
    }

    const { orderItem } = targetOption;

    // 2. Prevent undoing decisions if already bought at store counter
    if (orderItem.shopPaymentStatus === 'paid' || orderItem.status === 'purchased') {
      return NextResponse.json(
        { error: 'Cannot undo decision: Item has already been billed and purchased at the merchant counter' },
        { status: 400 }
      );
    }

    const wasApproved = targetOption.status === 'approved';
    const refundAmount = wasApproved
      ? Number(orderItem.approvedAmount ? orderItem.approvedAmount : (Number(targetOption.price) * orderItem.qty))
      : 0;
    const userId = orderItem.order.userId;

    let updatedWalletBalance: number | null = null;

    // 3. Atomic transaction: Refund wallet if previously approved, update statuses
    if (wasApproved && refundAmount > 0) {
      const [updatedUser] = await prisma.$transaction([
        prisma.user.update({
          where: { id: userId },
          data: {
            walletBalance: { increment: refundAmount },
          },
        }),
        prisma.walletTransaction.create({
          data: {
            userId,
            type: 'credit',
            amount: refundAmount,
            note: `Refund: Decision undone for ${orderItem.name} (Option rejected)`,
          },
        }),
        prisma.productOption.update({
          where: { id: optionId },
          data: { status: 'rejected' },
        }),
        prisma.orderItem.update({
          where: { id: itemId },
          data: {
            status: 'needs_options',
            approvedAmount: null,
            rejectionReason: rejectionReason || undefined,
            rejectedAt: new Date(),
          },
        }),
      ]);
      updatedWalletBalance = Number(updatedUser.walletBalance);
    } else {
      // Just mark as rejected
      await prisma.productOption.update({
        where: { id: optionId },
        data: { status: 'rejected' },
      });

      // Check if any other options are still active
      const remainingOptions = await prisma.productOption.findMany({
        where: { orderItemId: itemId, id: { not: optionId } },
      });

      const hasPendingOrApproved = remainingOptions.some(
        (o) => o.status === 'pending' || o.status === 'approved'
      );

      if (!hasPendingOrApproved) {
        await prisma.orderItem.update({
          where: { id: itemId },
          data: {
            status: 'needs_options',
            rejectionReason: rejectionReason || undefined,
            rejectedAt: new Date(),
          },
        });
      } else if (rejectionReason) {
        await prisma.orderItem.update({
          where: { id: itemId },
          data: {
            rejectionReason,
            rejectedAt: new Date(),
          },
        });
      }
    }

    const responseSession = await fetchSerializedLiveSession(decodedKey);

    // Broadcast option decision via SSE bus to field worker immediately
    broadcastLiveEvent(decodedKey, 'option_decision', {
      itemId,
      optionId,
      decision: 'rejected',
      reason: rejectionReason,
      refundedAmount: wasApproved ? refundAmount : 0,
    });

    return NextResponse.json({
      success: true,
      session: responseSession,
      wallet: updatedWalletBalance !== null ? { balance: updatedWalletBalance } : undefined,
      refundedAmount: wasApproved ? refundAmount : 0,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Reject failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
