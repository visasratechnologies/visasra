import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAdminFromRequest } from '@/lib/jwt';
import { serializeCustomOrder } from '@/lib/customOrderHelpers';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const adminSession = await getAdminFromRequest(req);
    if (!adminSession) {
      return NextResponse.json({ error: 'Unauthorized: Valid admin token required' }, { status: 401 });
    }

    const customOrders = await prisma.customOrder.findMany({
      include: {
        user: {
          select: { id: true, name: true, email: true, phone: true },
        },
        items: {
          orderBy: { sortOrder: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({
      customOrders: customOrders.map(serializeCustomOrder),
    });
  } catch (err: unknown) {
    console.error('[GET /api/admin/custom-orders] Error:', err);
    return NextResponse.json({ error: 'Failed to fetch custom orders' }, { status: 500 });
  }
}
