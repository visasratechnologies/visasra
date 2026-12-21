import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const preferredRegion = 'sin1';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ slotKey: string }> }
) {
  try {
    const { slotKey } = await params;
    const decodedKey = decodeURIComponent(slotKey);

    const order = await prisma.order.findFirst({
      where: {
        OR: [
          { slotKey: decodedKey },
          { orderNumber: decodedKey },
        ],
      },
      include: {
        items: true,
        stageHistory: {
          orderBy: { updatedAt: 'asc' },
        },
        liveSession: {
          include: {
            worker: {
              select: {
                name: true,
                rating: true,
                ordersDone: true,
                phone: true,
                photo: true,
              },
            },
          },
        },
      },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found for slot' }, { status: 404 });
    }

    const worker = order.liveSession?.worker;

    const defaultStages = [
      { key: 'slot_confirmed', title: 'Slot Confirmed & Scheduled', status: 'done', note: 'Customer slot locked with priority personal shopper reservation' },
      { key: 'worker_assigned', title: 'Personal Shopper Assigned', status: 'done', note: worker ? `${worker.name} (${worker.phone || 'Dedicated Sourcing Specialist'})` : 'Assigned from Ground Shoppers Hub' },
      { key: 'shopping', title: 'In-Store Verification & Sourcing', status: order.trackingStage === 'shopping' ? 'current' : (order.status === 'confirmed' ? 'current' : 'done'), note: order.liveSession?.storeName || 'Active at Local Store' },
      { key: 'purchased', title: 'Purchased & Billed at Merchant Counter', status: ['purchased', 'packed', 'shipped', 'delivered'].includes(order.status) ? 'done' : 'pending', expected: order.slotDate },
      { key: 'packed', title: 'Quality Check & Packed for International Transit', status: ['packed', 'shipped', 'delivered'].includes(order.status) ? 'done' : 'pending', note: 'At Visasra Central Export Hub, Hyderabad' },
      { key: 'shipped', title: 'Customs Cleared & International Air Cargo', status: ['shipped', 'delivered'].includes(order.status) ? 'done' : 'pending', expected: 'International Express Airway Bill' },
      { key: 'out_for_delivery', title: 'Delivered to Doorstep Overseas', status: order.status === 'delivered' ? 'done' : 'pending', note: 'Signature delivery via DHL / FedEx Global' },
    ];

    const stages = order.stageHistory.length
      ? order.stageHistory.map((s) => ({
          key: s.stageKey,
          title: s.title || defaultStages.find((d) => d.key === s.stageKey)?.title || s.stageKey,
          status: s.status,
          expected: s.expected || undefined,
          note: s.note || undefined,
          updatedAt: s.updatedAt,
        }))
      : defaultStages;

    return NextResponse.json({
      slotKey: order.slotKey,
      orderNumber: order.orderNumber,
      orderType: order.orderType,
      orderStatus: order.status,
      trackingStage: order.trackingStage,
      slotDate: order.slotDate,
      slotLabel: order.slotLabel,
      totalAmount: Number(order.totalAmount) || 0,
      customerNotes: order.customerNotes,
      carrier: order.carrier,
      trackingNumber: order.trackingNumber,
      trackingUrl: order.trackingUrl,
      parcelWeightKg: order.parcelWeightKg !== null && order.parcelWeightKg !== undefined ? Number(order.parcelWeightKg) : null,
      parcelDimensions: order.parcelDimensions,
      parcelPhoto: order.parcelPhoto,
      shippingFee: order.shippingFee !== null && order.shippingFee !== undefined ? Number(order.shippingFee) : null,
      customsFee: order.customsFee !== null && order.customsFee !== undefined ? Number(order.customsFee) : null,
      shippingPaymentStatus: order.shippingPaymentStatus,
      shippingRequestedAt: order.shippingRequestedAt,
      shippingPaidAt: order.shippingPaidAt,
      shippingNote: order.shippingNote,
      shippedAt: order.shippedAt,
      deliveredAt: order.deliveredAt,
      items: order.items.map((it) => ({
        ...it,
        estMin: Number(it.estMin) || 0,
        estMax: Number(it.estMax) || 0,
        approvedAmount: it.approvedAmount !== null && it.approvedAmount !== undefined ? Number(it.approvedAmount) : undefined,
        shopPaymentAmount: it.shopPaymentAmount !== null && it.shopPaymentAmount !== undefined ? Number(it.shopPaymentAmount) : undefined,
      })),
      stages,
      shopper: worker
        ? {
            name: worker.name,
            rating: worker.rating,
            ordersDone: worker.ordersDone,
            phone: worker.phone,
            photo: worker.photo,
          }
        : null,
      store: {
        name: order.liveSession?.storeName || null,
        address: order.liveSession?.storeAddress || null,
        lat: order.liveSession?.storeLat ?? null,
        lng: order.liveSession?.storeLng ?? null,
      },
      // Shopper live GPS coordinates are restricted to Visasra Admin / Ops only
      workerLocation: null,
    }, {
      headers: {
        'Cache-Control': 'private, s-maxage=5, stale-while-revalidate=15',
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch tracking';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
