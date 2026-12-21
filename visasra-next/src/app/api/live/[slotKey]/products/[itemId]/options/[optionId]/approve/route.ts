import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { broadcastLiveEvent } from '@/lib/eventBus';

export const preferredRegion = 'sin1';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ slotKey: string; itemId: string; optionId: string }> }
) {
  let decodedKey = '';
  let targetUserId = '';

  try {
    const { slotKey, itemId, optionId } = await params;
    decodedKey = decodeURIComponent(slotKey);

    // Fast single-query lookup instead of loading full session tree
    const targetOption = await prisma.productOption.findUnique({
      where: { id: optionId },
      select: {
        id: true,
        price: true,
        status: true,
        orderItemId: true,
        orderItem: {
          select: {
            id: true,
            name: true,
            qty: true,
            order: {
              select: {
                id: true,
                userId: true,
                user: { select: { walletBalance: true } },
              },
            },
          },
        },
      },
    });

    if (!targetOption || targetOption.orderItemId !== itemId) {
      return NextResponse.json({ error: 'Option not found' }, { status: 404 });
    }

    const item = targetOption.orderItem;
    targetUserId = item.order.userId;

    if (targetOption.status === 'approved') {
      return NextResponse.json({
        success: true,
        itemId,
        optionId,
        wallet: { balance: Number(item.order.user.walletBalance) },
      });
    }

    const totalAmount = Number(targetOption.price) * item.qty;

    if (Number(item.order.user.walletBalance) < totalAmount) {
      return NextResponse.json(
        { error: 'Insufficient funds in wallet', code: 'INSUFFICIENT_FUNDS' },
        { status: 402 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const freshOption = await tx.productOption.findUnique({
        where: { id: optionId },
        select: { status: true },
      });
      if (!freshOption) throw new Error('OPTION_NOT_FOUND');
      if (freshOption.status === 'approved') throw new Error('ALREADY_APPROVED');

      const debitResult = await tx.user.updateMany({
        where: { id: targetUserId, walletBalance: { gte: totalAmount } },
        data: { walletBalance: { decrement: totalAmount } },
      });
      if (debitResult.count === 0) throw new Error('INSUFFICIENT_FUNDS');

      const [updatedUser, walletTx] = await Promise.all([
        tx.user.findUniqueOrThrow({
          where: { id: targetUserId },
          select: { walletBalance: true },
        }),
        tx.walletTransaction.create({
          data: {
            userId: targetUserId,
            type: 'debit',
            amount: totalAmount,
            note: `Approved: ${item.name}`,
          },
        }),
        tx.orderItem.update({
          where: { id: itemId },
          data: { status: 'approved', approvedAmount: totalAmount },
        }),
        tx.productOption.update({
          where: { id: optionId },
          data: { status: 'approved' },
        }),
        tx.productOption.updateMany({
          where: {
            orderItemId: itemId,
            id: { not: optionId },
            status: { not: 'rejected' },
          },
          data: { status: 'not_chosen' },
        }),
      ]);

      return { updatedUser, walletTx };
    });

    broadcastLiveEvent(decodedKey, 'option_decision', {
      itemId,
      optionId,
      decision: 'approved',
      totalAmount,
    });

    return NextResponse.json({
      success: true,
      itemId,
      optionId,
      totalAmount,
      wallet: {
        balance: Number(result.updatedUser.walletBalance),
        transaction: {
          id: result.walletTx.id,
          type: result.walletTx.type,
          amount: Number(result.walletTx.amount),
          note: result.walletTx.note,
          date: result.walletTx.date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
        },
      },
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'INSUFFICIENT_FUNDS') {
      return NextResponse.json(
        { error: 'Insufficient funds in wallet', code: 'INSUFFICIENT_FUNDS' },
        { status: 402 }
      );
    }
    if (err instanceof Error && err.message === 'ALREADY_APPROVED') {
      const user = targetUserId
        ? await prisma.user.findUnique({ where: { id: targetUserId }, select: { walletBalance: true } }).catch(() => null)
        : null;
      return NextResponse.json({
        success: true,
        wallet: { balance: user ? Number(user.walletBalance) : 0 },
      });
    }
    const message = err instanceof Error ? err.message : 'Approval failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
