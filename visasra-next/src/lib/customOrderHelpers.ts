import type { CustomOrder as CustomOrderDto } from '@/types/customer';

/**
 * Serializes a Prisma CustomOrder record (including Decimal fields and items)
 * into a JSON-safe DTO matching `CustomOrder` on the client.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function serializeCustomOrder(order: any): CustomOrderDto {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    userId: order.userId,
    mode: order.mode,
    status: order.status,
    requiredDeliveryDate: order.requiredDeliveryDate ?? null,
    eventDate: order.eventDate ?? null,
    deliveryAddress: order.deliveryAddress ?? null,
    cityArea: order.cityArea ?? null,
    preferredDeliveryTime: order.preferredDeliveryTime ?? null,
    contactNumber: order.contactNumber ?? null,
    customerNotes: order.customerNotes ?? null,
    quotationPdfUrl: order.quotationPdfUrl ?? null,
    quotationPdfName: order.quotationPdfName ?? null,
    productCost: Number(order.productCost ?? 0),
    customisationCharges: Number(order.customisationCharges ?? 0),
    packagingCharges: Number(order.packagingCharges ?? 0),
    deliveryCharges: Number(order.deliveryCharges ?? 0),
    serviceFee: Number(order.serviceFee ?? 0),
    totalQuotedAmount: Number(order.totalQuotedAmount ?? 0),
    estimatedDeliveryDate: order.estimatedDeliveryDate ?? null,
    adminQuoteNote: order.adminQuoteNote ?? null,
    customerRevisionNote: order.customerRevisionNote ?? null,
    quotedAt: order.quotedAt ? new Date(order.quotedAt).toISOString() : null,
    paymentStatus: order.paymentStatus,
    paidAmount: Number(order.paidAmount ?? 0),
    paidAt: order.paidAt ? new Date(order.paidAt).toISOString() : null,
    finishedPhotos: Array.isArray(order.finishedPhotos) ? order.finishedPhotos : [],
    parcelWeightKg: order.parcelWeightKg ?? null,
    parcelDimensions: order.parcelDimensions ?? null,
    carrier: order.carrier ?? null,
    trackingNumber: order.trackingNumber ?? null,
    trackingUrl: order.trackingUrl ?? null,
    packedAt: order.packedAt ? new Date(order.packedAt).toISOString() : null,
    shippedAt: order.shippedAt ? new Date(order.shippedAt).toISOString() : null,
    deliveredAt: order.deliveredAt ? new Date(order.deliveredAt).toISOString() : null,
    createdAt: new Date(order.createdAt).toISOString(),
    updatedAt: new Date(order.updatedAt).toISOString(),
    ...(order.user ? { user: order.user } : {}),
    items: Array.isArray(order.items)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ? order.items.map((it: any) => ({
          id: it.id,
          customOrderId: it.customOrderId,
          sortOrder: Number(it.sortOrder ?? 0),
          productName: it.productName,
          referenceImage: it.referenceImage,
          productDescription: it.productDescription,
          productCategory: it.productCategory,
          brand: it.brand ?? null,
          quantity: Number(it.quantity ?? 1),
          budgetType: it.budgetType || 'per_piece',
          approxBudget: Number(it.approxBudget ?? 0),
          vendorMode: it.vendorMode || 'specific',
          vendorName: it.vendorName ?? null,
          shopLocation: it.shopLocation ?? null,
          vendorPhone: it.vendorPhone ?? null,
          productLink: it.productLink ?? null,
          productScreenshot: it.productScreenshot ?? null,
          customisationTypes: Array.isArray(it.customisationTypes) ? it.customisationTypes : [],
          specialInstructions: it.specialInstructions ?? null,
          designFiles: Array.isArray(it.designFiles) ? it.designFiles : [],
        }))
      : [],
  };
}
