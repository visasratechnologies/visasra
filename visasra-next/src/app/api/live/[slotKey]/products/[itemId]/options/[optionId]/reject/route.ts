import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { broadcastLiveEvent } from '@/lib/eventBus';

export const preferredRegion = 'sin1';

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

    const targetOption = await prisma.productOption.findUnique({
      where: { id: optionId },
      select: {
        id: true,
        price: true,
        status: true,
        orderItem: {
          select: {
            id: true,
            name: true,
            qty: true,
            approvedAmount: true,
            shopPaymentStatus: true,
            status: true,
            order: { select: { userId: true } },
          },
        },
      },
    });

    if (!targetOption) {
      return NextResponse.json({ error: 'Product option not found' }, { status: 404 });
    }

    const { orderItem } = targetOption;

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

    if (wasApproved && refundAmount > 0) {
      const [updatedUser] = await prisma.$transaction([
        prisma.user.update({
          where: { id: userId },
          data: { walletBalance: { increment: refundAmount } },
          select: { walletBalance: true },
        }),
        prisma.walletTransaction.create({
          data: {
            userId,
            type: 'credit',
            amount: refundAmount,
            note: `Refund: Decision undone for ${orderItem.name}`,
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
      const [, remainingOptions] = await Promise.all([
        prisma.productOption.update({
          where: { id: optionId },
          data: { status: 'rejected' },
        }),
        prisma.productOption.findMany({
          where: { orderItemId: itemId, id: { not: optionId } },
          select: { status: true },
        }),
      ]);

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

    broadcastLiveEvent(decodedKey, 'option_decision', {
      itemId,
      optionId,
      decision: 'rejected',
      reason: rejectionReason,
      refundedAmount: wasApproved ? refundAmount : 0,
    });

    return NextResponse.json({
      success: true,
      itemId,
      optionId,
      reason: rejectionReason,
      wallet: updatedWalletBalance !== null ? { balance: updatedWalletBalance } : undefined,
      refundedAmount: wasApproved ? refundAmount : 0,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Reject failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
