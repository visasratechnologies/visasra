import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAdminFromRequest } from '@/lib/jwt';

export const preferredRegion = 'sin1';

export async function POST(req: Request) {
  try {
    const admin = await getAdminFromRequest(req);
    if (!admin) {
      return NextResponse.json(
        { error: 'Unauthorized: Admin authentication required' },
        { status: 401 }
      );
    }

    const { itemId, itemIds, proofUrl } = await req.json();
    const targetIds: string[] = Array.isArray(itemIds) && itemIds.length > 0
      ? itemIds.map(String)
      : itemId
        ? [String(itemId)]
        : [];

    if (targetIds.length === 0) {
      return NextResponse.json({ error: 'Item ID is required' }, { status: 400 });
    }

    const result = await prisma.orderItem.updateMany({
      where: { id: { in: targetIds } },
      data: {
        shopPaymentStatus: 'paid',
        paymentNudgeAt: null,
        shopPaymentProof: proofUrl || null,
      },
    });

    return NextResponse.json({ success: true, count: result.count });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Payment clearance failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
