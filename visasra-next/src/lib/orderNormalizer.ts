/* eslint-disable @typescript-eslint/no-explicit-any */

export interface NormalizedProductOption {
  id: string;
  image: string;
  images: string[];
  colorName: string | null;
  colorHex: string | null;
  price: number;
  description: string;
  status: string;
  createdAt: string | null;
}

export interface NormalizedOrderItem {
  id: string;
  itemId: string;
  name: string;
  category: string | null;
  qty: number;
  estMin: number;
  estMax: number;
  image: string | null;
  notes: string | null;
  sourceType: string;
  sourceUrl: string | null;
  onlinePlatform: string | null;
  onlineOrderStatus: string;
  onlineOrderNumber: string | null;
  onlineTrackingNumber: string | null;
  onlinePurchaseNotes: string | null;
  status: string;
  approvedAmount?: number;
  workerNote: string | null;
  rejectionReason: string | null;
  rejectedAt: string | null;
  replacedItemId: string | null;
  shopPaymentStatus: string;
  shopPaymentQr?: string;
  shopPaymentProof?: string;
  shopPaymentAmount?: number;
  qrSentAt: string | null;
  paymentNudgeAt: string | null;
  collectedAt: string | null;
  billImage: string | null;
  options: NormalizedProductOption[];
}

export function serializeProductOption(opt: any): NormalizedProductOption {
  const images =
    Array.isArray(opt.images) && opt.images.length > 0
      ? opt.images.filter((u: unknown): u is string => typeof u === 'string' && u.trim().length > 0)
      : [opt.image].filter(Boolean);

  return {
    id: opt.id,
    image: opt.image,
    images,
    colorName: opt.colorName || null,
    colorHex: opt.colorHex || null,
    price: Number(opt.price) || 0,
    description: opt.description || '',
    status: opt.status,
    createdAt: opt.createdAt ? new Date(opt.createdAt).toISOString() : null,
  };
}

export function serializeOrderItem(
  it: any,
  opts: { includeShopQr?: boolean } = {}
): NormalizedOrderItem {
  const estMin = Number(it.estMin) || 0;
  const estMaxRaw = it.estMax !== undefined && it.estMax !== null ? Number(it.estMax) : estMin;
  const estMax = Number.isNaN(estMaxRaw) ? estMin : estMaxRaw;

  const base: NormalizedOrderItem = {
    id: it.id,
    itemId: it.id,
    name: it.name,
    category: it.category || null,
    qty: Number(it.qty) || 1,
    estMin,
    estMax,
    image: it.image || null,
    notes: it.notes || null,
    sourceType: it.sourceType || 'market',
    sourceUrl: it.sourceUrl || null,
    onlinePlatform: it.onlinePlatform || null,
    onlineOrderStatus: it.onlineOrderStatus || 'none',
    onlineOrderNumber: it.onlineOrderNumber || null,
    onlineTrackingNumber: it.onlineTrackingNumber || null,
    onlinePurchaseNotes: it.onlinePurchaseNotes || null,
    status: it.status,
    approvedAmount:
      it.approvedAmount !== null && it.approvedAmount !== undefined
        ? Number(it.approvedAmount)
        : undefined,
    workerNote: it.workerNote || null,
    rejectionReason: it.rejectionReason || null,
    rejectedAt: it.rejectedAt ? new Date(it.rejectedAt).toISOString() : null,
    replacedItemId: it.replacedItemId || null,
    shopPaymentStatus: it.shopPaymentStatus || 'none',
    shopPaymentProof: it.shopPaymentProof || undefined,
    shopPaymentAmount:
      it.shopPaymentAmount !== null && it.shopPaymentAmount !== undefined
        ? Number(it.shopPaymentAmount)
        : undefined,
    qrSentAt: it.qrSentAt ? new Date(it.qrSentAt).toISOString() : null,
    paymentNudgeAt: it.paymentNudgeAt ? new Date(it.paymentNudgeAt).toISOString() : null,
    collectedAt: it.collectedAt ? new Date(it.collectedAt).toISOString() : null,
    billImage: it.billImage || null,
    options: Array.isArray(it.options) ? it.options.map(serializeProductOption) : [],
  };

  if (opts.includeShopQr) {
    base.shopPaymentQr = it.shopPaymentQr || undefined;
  }

  return base;
}

export function sanitizeWorkerSession(s: any) {
  if (!s) return null;
  const order = s.order;
  const rawAddr = order?.shippingAddress as Record<string, unknown> | null;
  const safeAddr = rawAddr
    ? {
        city: String(rawAddr.city || 'Overseas Destination'),
        country: String(rawAddr.country || 'International'),
      }
    : null;

  return {
    ...s,
    slotTier: s.slotTier || order?.slotTier || 'local',
    slotDurationHours: s.slotDurationHours || 3,
    lateMinutes: Number(s.lateMinutes || 0),
    locationSharingEnabled: s.locationSharingEnabled !== false,
    user: {
      name: s.user?.name || 'Visasra Client',
    },
    order: order
      ? {
          id: order.id,
          orderNumber: order.orderNumber,
          slotDate: order.slotDate,
          slotLabel: order.slotLabel,
          slotTier: order.slotTier || s.slotTier || 'local',
          orderType: order.orderType || 'market',
          totalAmount: Number(order.totalAmount) || 0,
          customerNotes: order.customerNotes || null,
          shippingAddress: safeAddr,
          items: Array.isArray(order.items)
            ? order.items.map((it: any) => serializeOrderItem(it, { includeShopQr: true }))
            : [],
        }
      : null,
  };
}
