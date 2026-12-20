import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAdminFromRequest } from '@/lib/jwt';
import { serializeCustomOrder } from '@/lib/customOrderHelpers';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const adminSession = await getAdminFromRequest(req);
    if (!adminSession) {
      return NextResponse.json({ error: 'Unauthorized: Valid admin token required' }, { status: 401 });
    }

    const { id } = await context.params;
    const body = await req.json();
    const { action } = body;

    const existing = await prisma.customOrder.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Custom order not found' }, { status: 404 });
    }

    if (action === 'send_quote') {
      if (existing.paymentStatus === 'paid') {
        return NextResponse.json(
          { error: 'Customer has already paid 100% of this quotation.' },
          { status: 400 }
        );
      }

      const productCost = Math.max(0, Number(body.productCost) || 0);
      const customisationCharges = Math.max(0, Number(body.customisationCharges) || 0);
      const packagingCharges = Math.max(0, Number(body.packagingCharges) || 0);
      const deliveryCharges = Math.max(0, Number(body.deliveryCharges) || 0);
      const serviceFee = Math.max(0, Number(body.serviceFee) || 0);
      const totalQuotedAmount =
        productCost + customisationCharges + packagingCharges + deliveryCharges + serviceFee;

      if (totalQuotedAmount <= 0) {
        return NextResponse.json(
          { error: 'Total quotation amount must be greater than ₹0' },
          { status: 400 }
        );
      }

      if (!body.quotationPdfUrl?.trim()) {
        return NextResponse.json(
          { error: 'Please upload the Quotation PDF before sending the quote' },
          { status: 400 }
        );
      }

      const updated = await prisma.customOrder.update({
        where: { id },
        data: {
          quotationPdfUrl: String(body.quotationPdfUrl).trim(),
          quotationPdfName: body.quotationPdfName ? String(body.quotationPdfName).trim() : 'Visasra-Quotation.pdf',
          productCost,
          customisationCharges,
          packagingCharges,
          deliveryCharges,
          serviceFee,
          totalQuotedAmount,
          estimatedDeliveryDate: body.estimatedDeliveryDate ? String(body.estimatedDeliveryDate).trim() : null,
          adminQuoteNote: body.adminQuoteNote ? String(body.adminQuoteNote).trim() : null,
          status: 'quoted',
          quotedAt: new Date(),
        },
        include: {
          user: { select: { id: true, name: true, email: true, phone: true } },
          items: { orderBy: { sortOrder: 'asc' } },
        },
      });

      return NextResponse.json({ success: true, customOrder: serializeCustomOrder(updated) });
    }

    if (action === 'update_fulfillment') {
      const nextStatus = body.status ? String(body.status) : existing.status;

      const paidRequiredStatuses = ['confirmed', 'in_production', 'packed', 'shipped', 'delivered'];
      if (paidRequiredStatuses.includes(nextStatus) && existing.paymentStatus !== 'paid') {
        return NextResponse.json(
          { error: 'Cannot start buying/production/shipping until customer pays 100% of the quotation.' },
          { status: 400 }
        );
      }

      const updateData: Record<string, unknown> = {
        status: nextStatus,
      };

      if (Array.isArray(body.finishedPhotos)) {
        updateData.finishedPhotos = body.finishedPhotos;
      }
      if (body.parcelWeightKg !== undefined) {
        updateData.parcelWeightKg = body.parcelWeightKg ? Number(body.parcelWeightKg) : null;
      }
      if (body.parcelDimensions !== undefined) {
        updateData.parcelDimensions = body.parcelDimensions ? String(body.parcelDimensions).trim() : null;
      }
      if (body.carrier !== undefined) {
        updateData.carrier = body.carrier ? String(body.carrier).trim() : null;
      }
      if (body.trackingNumber !== undefined) {
        updateData.trackingNumber = body.trackingNumber ? String(body.trackingNumber).trim() : null;
      }
      if (body.trackingUrl !== undefined) {
        updateData.trackingUrl = body.trackingUrl ? String(body.trackingUrl).trim() : null;
      }
      if (nextStatus === 'packed' && !existing.packedAt) {
        updateData.packedAt = new Date();
      }
      if (nextStatus === 'shipped' && !existing.shippedAt) {
        updateData.shippedAt = new Date();
      }
      if (nextStatus === 'delivered' && !existing.deliveredAt) {
        updateData.deliveredAt = new Date();
      }

      const updated = await prisma.customOrder.update({
        where: { id },
        data: updateData,
        include: {
          user: { select: { id: true, name: true, email: true, phone: true } },
          items: { orderBy: { sortOrder: 'asc' } },
        },
      });

      return NextResponse.json({ success: true, customOrder: serializeCustomOrder(updated) });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err: unknown) {
    console.error('[PATCH /api/admin/custom-orders/[id]] Error:', err);
    return NextResponse.json({ error: 'Failed to update custom order' }, { status: 500 });
  }
}
