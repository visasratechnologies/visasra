import { after, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromRequest, createSession } from '@/lib/session';
import { getAdminFromRequest } from '@/lib/jwt';
import { verifyRazorpayPaymentSignature } from '@/lib/razorpayServer';
import { notifyAdminNewOrder } from '@/lib/orderEmails';
import { serializeOrderItem } from '@/lib/orderNormalizer';
import {
  getNowInIST,
  getSlotFeeForDuration,
  isStartHourValid,
  MAX_ITEMS_FOR_1H_SLOT,
  parseSlotStartHourFromWindow,
  type SlotDuration,
} from '@/lib/slotSchedule';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const preferredRegion = 'sin1';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);

    // If requesting all orders, caller MUST be an authenticated Admin
    if (searchParams.get('all') === 'true') {
      const admin = await getAdminFromRequest(req);
      if (!admin) {
        return NextResponse.json({ error: 'Unauthorized: Admin privileges required' }, { status: 401 });
      }
      const rawAdminOrders = await prisma.order.findMany({
        include: {
          items: {
            include: { options: { orderBy: { createdAt: 'asc' } } },
            orderBy: { id: 'asc' },
          },
          liveSession: {
            include: {
              worker: {
                select: {
                  id: true,
                  name: true,
                  phone: true,
                  rating: true,
                  currentLat: true,
                  currentLng: true,
                  photo: true,
                },
              },
            },
          },
          stageHistory: true,
        },
        orderBy: { createdAt: 'desc' },
      });
      const orders = rawAdminOrders.map((o) => ({
        ...o,
        totalAmount: Number(o.totalAmount) || 0,
        shippingFee: o.shippingFee !== null && o.shippingFee !== undefined ? Number(o.shippingFee) : null,
        customsFee: o.customsFee !== null && o.customsFee !== undefined ? Number(o.customsFee) : null,
        parcelWeightKg: o.parcelWeightKg !== null && o.parcelWeightKg !== undefined ? Number(o.parcelWeightKg) : null,
        items: o.items.map((it) => serializeOrderItem(it, { includeShopQr: true })),
      }));
      return NextResponse.json(
      { success: true, orders },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        },
      }
    );
    }

    // Customer requests MUST be authenticated (via session token, header, or query)
    let authUser = await getUserFromRequest(req);
    if (!authUser) {
      const headerEmail = req.headers.get('x-user-email');
      const headerUserId = req.headers.get('x-user-id');
      const queryEmail = searchParams.get('email');
      const queryUserId = searchParams.get('userId');

      const targetEmail = headerEmail || queryEmail;
      const targetUserId = headerUserId || queryUserId;

      if (targetEmail || targetUserId) {
        authUser = await prisma.user.findFirst({
          where: {
            OR: [
              ...(targetEmail ? [{ email: targetEmail.toLowerCase().trim() }] : []),
              ...(targetUserId ? [{ id: targetUserId.trim() }] : []),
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
    }

    if (!authUser) {
      return NextResponse.json({ success: true, orders: [] });
    }

    const rawOrders = await prisma.order.findMany({
      where: { userId: authUser.id },
      include: {
        items: {
          include: {
            options: { orderBy: { createdAt: 'asc' } },
          },
          orderBy: { id: 'asc' },
        },
        liveSession: {
          include: {
            worker: {
              select: {
                id: true,
                name: true,
                phone: true,
                rating: true,
                photo: true,
              },
            },
          },
        },
        stageHistory: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const orders = rawOrders.map((o) => ({
      ...o,
      totalAmount: Number(o.totalAmount) || 0,
      shippingFee: o.shippingFee !== null && o.shippingFee !== undefined ? Number(o.shippingFee) : null,
      customsFee: o.customsFee !== null && o.customsFee !== undefined ? Number(o.customsFee) : null,
      parcelWeightKg: o.parcelWeightKg !== null && o.parcelWeightKg !== undefined ? Number(o.parcelWeightKg) : null,
      items: o.items.map((it) => serializeOrderItem(it, { includeShopQr: false })),
    }));

    return NextResponse.json(
      { success: true, orders },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        },
      }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch orders';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { userId, slotKey, slotDate, slotWindow, slotLabel, items, shippingAddress } = body;

    let authUser = await getUserFromRequest(req);
    const hadSessionToken = Boolean(authUser);
    if (!authUser) {
      const headerEmail = req.headers.get('x-user-email');
      const headerUserId = req.headers.get('x-user-id');
      const targetEmail = headerEmail || (typeof body.email === 'string' ? body.email : null);
      const targetUserIdInput = headerUserId || (typeof body.userId === 'string' ? body.userId : null);

      if (targetEmail || targetUserIdInput) {
        authUser = await prisma.user.findFirst({
          where: {
            OR: [
              ...(targetEmail ? [{ email: targetEmail.toLowerCase().trim() }] : []),
              ...(targetUserIdInput ? [{ id: targetUserIdInput.trim() }] : []),
            ],
          },
        });
      }
    }

    if (!authUser) {
      return NextResponse.json({ error: 'Unauthorized: Valid customer session required to place orders' }, { status: 401 });
    }
    const targetUserId = authUser.id;

    // Only mint a fresh session token if the request didn't already authenticate via session token
    let sessionToken: string | undefined = undefined;
    if (!hadSessionToken) {
      try {
        const newSession = await createSession(targetUserId, req);
        sessionToken = newSession.token;
      } catch (e) {
        console.warn('Session auto-heal warning:', e);
      }
    }

    if (!slotKey || !items || !items.length) {
      return NextResponse.json({ error: 'Missing required order details' }, { status: 400 });
    }

    // Process items cleanly: catalog ('catalog'), upload ('mind'), and store link ('online') stay strictly separated
    interface IncomingItem {
      name: string;
      category?: string;
      categoryName?: string;
      qty?: number;
      estMin?: number;
      estMax?: number;
      priceMin?: number;
      priceMax?: number;
      image?: string;
      notes?: string;
      sourceType?: string;
      sourceUrl?: string;
      onlinePlatform?: string;
    }

    const processedItems = (items as IncomingItem[]).map((it) => {
      const explicitUrl = it.sourceUrl?.trim() || '';
      const notesUrl = it.notes?.match(/https?:\/\/[^\s]+/)?.[0] || '';
      const finalUrl = explicitUrl || notesUrl;
      const fullText = `${it.name} ${it.notes || ''} ${finalUrl}`.toLowerCase();
      const isMapsUrl = /maps\.app\.goo\.gl|google\.[a-z.]+\/maps|goo\.gl\/maps|maps\.google\./i.test(finalUrl);

      // Catalog and custom upload ('mind') items are ALWAYS sourced in-store, never hijacked as online concierge
      const isExplicitMarket = it.sourceType === 'catalog' || it.sourceType === 'mind' || it.sourceType === 'market';
      const isOnline =
        it.sourceType === 'online' ||
        (!isExplicitMarket &&
          ((Boolean(finalUrl) && !isMapsUrl) ||
            /amazon|flipkart|myntra|ajio|meesho|tatacliq|nykaa|croma|reliancedigital/i.test(fullText)));

      let detectedPlatform = it.onlinePlatform || '';
      if (!detectedPlatform && isOnline) {
        if (/amazon/i.test(fullText)) detectedPlatform = 'Amazon';
        else if (/flipkart/i.test(fullText)) detectedPlatform = 'Flipkart';
        else if (/myntra/i.test(fullText)) detectedPlatform = 'Myntra';
        else if (/ajio/i.test(fullText)) detectedPlatform = 'Ajio';
        else if (/meesho/i.test(fullText)) detectedPlatform = 'Meesho';
        else if (/tatacliq/i.test(fullText)) detectedPlatform = 'Tata CLiQ';
        else if (/nykaa/i.test(fullText)) detectedPlatform = 'Nykaa';
        else detectedPlatform = 'Online Store';
      }

      const rawMin = it.estMin !== undefined && it.estMin !== null ? Number(it.estMin) : it.priceMin !== undefined && it.priceMin !== null ? Number(it.priceMin) : NaN;
      const rawMax = it.estMax !== undefined && it.estMax !== null ? Number(it.estMax) : it.priceMax !== undefined && it.priceMax !== null ? Number(it.priceMax) : NaN;
      const resolvedMin = !Number.isNaN(rawMin) ? Math.max(0, rawMin) : 0;
      const resolvedMax = !Number.isNaN(rawMax) ? Math.max(resolvedMin, rawMax) : resolvedMin;
      const rawImg = typeof it.image === 'string' ? it.image.trim() : '';
      const cleanImage = rawImg && !rawImg.startsWith('/images/categories/') ? rawImg : null;

      return {
        name: it.name,
        category: it.category || it.categoryName || (isOnline ? 'Online Concierge' : 'General'),
        qty: it.qty || 1,
        estMin: resolvedMin,
        estMax: resolvedMax,
        image: cleanImage,
        notes: it.notes || null,
        sourceType: isOnline ? 'online' : (it.sourceType || 'catalog'),
        sourceUrl: finalUrl || null,
        onlinePlatform: isOnline ? (detectedPlatform || 'Online Store') : null,
        onlineOrderStatus: isOnline ? 'pending_admin' : 'none',
        status: 'waiting',
      };
    });

    const hasOnline = processedItems.some((i) => i.sourceType === 'online');
    const hasMarket = processedItems.some((i) => i.sourceType !== 'online');
    const orderType: 'online' | 'market' | 'hybrid' = hasOnline && hasMarket ? 'hybrid' : (hasOnline ? 'online' : 'market');

    const orderNumber = `VIS-${Math.floor(100000 + Math.random() * 900000)}`;

    // Guarantee every new order gets an isolated unique slotKey (no cross-order collisions)
    const worker = hasMarket
      ? await prisma.worker.findFirst({
          where: { status: 'active', kycStatus: 'verified' },
          select: { id: true, name: true },
        })
      : null;

    const finalSlotKey = `${slotKey}|${orderNumber}`;

    const stages = orderType === 'online'
      ? [
          { stageKey: 'slot_confirmed', title: 'Online Order Confirmed', status: 'done', note: 'Order captured in system for admin procurement' },
          { stageKey: 'admin_procurement', title: 'Admin Online Procurement', status: 'current', note: 'Visasra Ops team purchasing directly from Amazon/Flipkart' },
          { stageKey: 'purchased', title: 'Ordered from Retailer', status: 'pending', note: 'Awaiting retailer shipment to Visasra Hub' },
          { stageKey: 'packed', title: 'Quality Check & Consolidation', status: 'pending', note: 'Package verified at hub and prepped for dispatch' },
          { stageKey: 'shipped', title: 'International Express Shipping', status: 'pending', note: 'Dispatched via DHL/FedEx to your destination' },
          { stageKey: 'out_for_delivery', title: 'Delivered to Doorstep', status: 'pending', note: 'Final doorstep delivery' },
        ]
      : [
          { stageKey: 'slot_confirmed', title: 'Slot Confirmed', status: 'done', note: 'Slot reserved for your shopping window' },
          { stageKey: 'worker_assigned', title: 'Personal Shopper Assigned', status: worker ? 'done' : 'current', note: worker ? `${worker.name} assigned to your order` : 'Assigning nearest verified shopper' },
          { stageKey: 'shopping', title: 'Live Shopping at Market', status: 'pending' },
          { stageKey: 'purchased', title: 'Items Purchased & Verified', status: 'pending' },
          { stageKey: 'packed', title: 'Quality Check & Secure Packing', status: 'pending' },
          { stageKey: 'shipped', title: 'International Express Shipping', status: 'pending' },
          { stageKey: 'out_for_delivery', title: 'Delivered to Doorstep', status: 'pending' },
        ];

    const winMatch = /^h(\d+)-/.exec(String(slotWindow || ''));
    const rawDur = Number(body.slotDurationHours) || (winMatch ? Number(winMatch[1]) : 3) || 3;
    const validDuration: SlotDuration =
      rawDur === 1 || rawDur === 2 || rawDur === 3 || rawDur === 5 ? rawDur : 3;

    if (validDuration === 1 && processedItems.length > MAX_ITEMS_FOR_1H_SLOT) {
      return NextResponse.json(
        { error: `1-hour quick slots support up to ${MAX_ITEMS_FOR_1H_SLOT} items. Please pick a 2, 3, or 5 hour slot.` },
        { status: 400 }
      );
    }

    const effectiveDate =
      typeof slotDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(slotDate)
        ? slotDate
        : getNowInIST().dateIso;
    const parsedStartHour = parseSlotStartHourFromWindow(slotWindow, slotLabel);
    if (parsedStartHour !== null && !isStartHourValid(effectiveDate, parsedStartHour, validDuration)) {
      return NextResponse.json(
        {
          error:
            'This shopping time has passed or ends after 9:00 PM IST. Please pick an upcoming slot window.',
        },
        { status: 400 }
      );
    }

    const slotFee = getSlotFeeForDuration(validDuration);
    const merchandiseBudget = processedItems.reduce((acc, it) => acc + (Number(it.estMax ?? it.estMin ?? 0)) * (it.qty || 1), 0);

    const customerNotes = body.customerNotes || body.itemRequirement || (shippingAddress && shippingAddress.deliveryNotes) || null;
    const preferredStoreName = typeof body.preferredStore === 'string' && body.preferredStore.trim()
      ? body.preferredStore.trim()
      : null;
    const slotTier = body.slotTier === 'premium' || preferredStoreName ? 'premium' : 'local';
    const slotDurationHours = validDuration;

    // Optional atomic Razorpay shortfall top-up bundled into booking (eliminates extra roundtrip)
    const rawTopup = body.razorpayTopup;
    let verifiedTopup: { amount: number; paymentId: string; note: string } | null = null;
    if (rawTopup && Number(rawTopup.amount) > 0) {
      const topupAmount = Number(rawTopup.amount);
      const sigCheck = verifyRazorpayPaymentSignature(rawTopup);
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
        return NextResponse.json({ error: 'This Razorpay payment has already been processed.' }, { status: 409 });
      }
      verifiedTopup = {
        amount: topupAmount,
        paymentId: sigCheck.paymentId,
        note: String(rawTopup.note || `Sourcing Deposit & Slot Booking (${effectiveDate}) · Razorpay: ${sigCheck.paymentId}`),
      };
    }

    const netBalanceDelta = (verifiedTopup ? verifiedTopup.amount : 0) - slotFee;

    // Atomically apply any top-up + debit slot fee, log transaction(s), clear cart, and create order
    const txOps = [
      prisma.user.update({
        where: { id: targetUserId },
        data: {
          walletBalance: netBalanceDelta >= 0 ? { increment: netBalanceDelta } : { decrement: Math.abs(netBalanceDelta) },
        },
      }),
      ...(verifiedTopup
        ? [
            prisma.walletTransaction.create({
              data: {
                userId: targetUserId,
                type: 'credit',
                amount: verifiedTopup.amount,
                razorpayPaymentId: verifiedTopup.paymentId,
                note: verifiedTopup.note,
              },
            }),
          ]
        : []),
      prisma.walletTransaction.create({
        data: {
          userId: targetUserId,
          type: 'debit',
          amount: slotFee,
          note: `Slot Booking Fee for Dedicated Shopper (${slotLabel || 'Sourcing Slot'})`,
        },
      }),
      // Atomically clear customer cart in PostgreSQL upon successful checkout
      prisma.cartItem.deleteMany({
        where: {
          cart: {
            userId: targetUserId,
          },
        },
      }),
      prisma.order.create({
        data: {
          orderNumber,
          userId: targetUserId,
          slotKey: finalSlotKey,
          slotDate: slotDate || new Date().toISOString().split('T')[0],
          slotWindow: slotWindow || 't3',
          slotLabel: slotLabel || (orderType === 'online' ? 'Online Concierge Order' : '2:00 PM – 4:00 PM'),
          status: 'confirmed',
          trackingStage: orderType === 'online' ? 'admin_procurement' : 'slot_confirmed',
          orderType,
          slotTier,
          totalAmount: merchandiseBudget,
          customerNotes,
          shippingAddress: shippingAddress || {},
          items: {
            create: processedItems,
          },
          stageHistory: {
            create: stages,
          },
          // Only create a LiveSession if there are physical market items for gig workers!
          // For pure online orders, no liveSession is created so gig workers never see it.
          ...(hasMarket
            ? {
                liveSession: {
                  create: {
                    slotKey: finalSlotKey,
                    userId: targetUserId,
                    workerId: worker ? worker.id : null,
                    status: 'scheduled',
                    stage: 'scheduled',
                    slotTier,
                    slotDurationHours,
                    storeName: preferredStoreName,
                    storeAddress: preferredStoreName ? 'Hyderabad, Telangana' : null,
                    storeLat: null,
                    storeLng: null,
                    workerLat: null,
                    workerLng: null,
                  },
                },
              }
            : {}),
        },
        include: {
          items: {
            include: { options: { orderBy: { createdAt: 'asc' } } },
            orderBy: { id: 'asc' },
          },
          liveSession: true,
          stageHistory: true,
        },
      }),
    ];

    const txResults = await prisma.$transaction(txOps);
    const updatedUser = txResults[0] as { walletBalance: unknown };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rawCreatedOrder = txResults[txResults.length - 1] as any;
    const order = rawCreatedOrder
      ? {
          ...rawCreatedOrder,
          totalAmount: Number(rawCreatedOrder.totalAmount) || 0,
          items: Array.isArray(rawCreatedOrder.items)
            ? rawCreatedOrder.items.map((it: unknown) => serializeOrderItem(it, { includeShopQr: false }))
            : [],
        }
      : null;

    const formattedAddress = shippingAddress
      ? [
          shippingAddress.line1,
          shippingAddress.line2,
          shippingAddress.city,
          shippingAddress.region,
          shippingAddress.zip,
          shippingAddress.country,
        ]
          .filter(Boolean)
          .join(', ')
      : '';

    after(async () => {
      if (shippingAddress && shippingAddress.line1 && shippingAddress.city && shippingAddress.zip) {
        try {
          const existingAddr = await prisma.userAddress.findFirst({
            where: {
              userId: targetUserId,
              line1: String(shippingAddress.line1).trim(),
              zip: String(shippingAddress.zip).trim(),
            },
            select: { id: true },
          });
          if (!existingAddr) {
            await prisma.userAddress.create({
              data: {
                userId: targetUserId,
                name: String(shippingAddress.name || 'Recipient').trim(),
                label: String(shippingAddress.label || 'Home').trim(),
                phone: shippingAddress.phone ? String(shippingAddress.phone).trim() : null,
                line1: String(shippingAddress.line1).trim(),
                line2: shippingAddress.line2 ? String(shippingAddress.line2).trim() : null,
                city: String(shippingAddress.city).trim(),
                region: shippingAddress.region ? String(shippingAddress.region).trim() : null,
                zip: String(shippingAddress.zip).trim(),
                country: String(shippingAddress.country || 'India').trim(),
                isDefault: false,
              },
            });
          }
        } catch {
          // Non-critical address auto-save
        }
      }
      await notifyAdminNewOrder({
        orderNumber,
        customerName: authUser?.name || shippingAddress?.name || 'Customer',
        customerEmail: authUser?.email,
        customerPhone: shippingAddress?.phone || authUser?.phone,
        slotLabel: slotLabel || slotWindow,
        orderType,
        totalAmount: merchandiseBudget,
        slotFee,
        deliveryAddress: formattedAddress,
        customerNotes,
        items: processedItems.map((it) => ({
          name: it.name,
          qty: it.qty,
          estMin: it.estMin,
          estMax: it.estMax,
          sourceType: it.sourceType,
          sourceUrl: it.sourceUrl,
        })),
      });
    });

    return NextResponse.json({
      success: true,
      order,
      newWalletBalance: Number(updatedUser.walletBalance) || 0,
      token: sessionToken,
    });
  } catch (err: unknown) {
    console.error('Order creation error:', err);
    const message = err instanceof Error ? err.message : 'Failed to place order';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
