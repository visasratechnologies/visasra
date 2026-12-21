import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getWorkerFromRequest } from '@/lib/jwt';
import { broadcastLiveEvent } from '@/lib/eventBus';
import { computeGoLiveTiming } from '@/lib/liveSessionHelpers';
import { sanitizeWorkerSession } from '@/lib/orderNormalizer';
import { getWorkerPayForDuration } from '@/lib/slotSchedule';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const preferredRegion = 'sin1';

function getNextWednesdayLabel(from = new Date()) {
  const day = from.getDay(); // 0=Sun..3=Wed..6=Sat
  const daysUntilWed = (3 - day + 7) % 7 || 7;
  const nextWed = new Date(from.getTime() + daysUntilWed * 86400000);
  return nextWed.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

export async function GET(req: Request) {
  try {
    const authWorker = await getWorkerFromRequest(req);
    const { searchParams } = new URL(req.url);
    const queryWorkerId = searchParams.get('workerId');

    const targetWorkerId = authWorker?.workerId || queryWorkerId;
    if (!targetWorkerId) {
      return NextResponse.json({ error: 'Unauthorized: Partner session token required' }, { status: 401 });
    }

    const [sessions, rawWorker] = await Promise.all([
      prisma.liveSession.findMany({
        where: {
          OR: [
            { workerId: targetWorkerId },
            {
              workerId: null,
              status: { not: 'completed' },
              order: {
                status: { notIn: ['cancelled', 'shipped', 'delivered', 'packed', 'completed'] },
              },
            },
          ],
          order: {
            orderType: { not: 'online' },
          },
        },
        include: {
          user: { select: { name: true, phone: true } },
          worker: {
            select: {
              id: true,
              name: true,
              phone: true,
              rating: true,
              status: true,
              currentLat: true,
              currentLng: true,
            },
          },
          order: {
            include: {
              items: {
                include: {
                  options: {
                    orderBy: { createdAt: 'asc' },
                  },
                },
                orderBy: { id: 'asc' },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.worker.findUnique({
        where: { id: targetWorkerId },
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
          rating: true,
          ordersDone: true,
          status: true,
          kycStatus: true,
          kycReason: true,
          walletBalance: true,
          aadhaarNumber: true,
          panNumber: true,
          drivingLicenseNumber: true,
          currentAddress: true,
          permanentAddress: true,
          altPhone: true,
          bankAccountNumber: true,
          bankIfscCode: true,
          bankName: true,
          bankBranch: true,
          payoutUpi: true,
          currentLat: true,
          currentLng: true,
        },
      }),
    ]);

    const worker = rawWorker
      ? {
        ...rawWorker,
        walletBalance: Number(rawWorker.walletBalance),
        aadhaarNumber: rawWorker.aadhaarNumber
          ? `XXXX-XXXX-${rawWorker.aadhaarNumber.replace(/\D/g, '').slice(-4)}`
          : null,
        panNumber: rawWorker.panNumber
          ? `XXXXX${rawWorker.panNumber.trim().slice(-4)}`
          : null,
        bankAccountNumber: rawWorker.bankAccountNumber
          ? `XXXXXXXX${rawWorker.bankAccountNumber.replace(/\D/g, '').slice(-4)}`
          : null,
      }
      : null;

    // Sanitize sessions to protect customer private residence & phone while preserving ALL items identically
    const sanitizedSessions = sessions.map((s) => sanitizeWorkerSession(s));

    return NextResponse.json(
      {
        success: true,
        sessions: sanitizedSessions,
        worker,
        nextPayoutLabel: getNextWednesdayLabel(),
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        },
      }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch worker jobs';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authWorker = await getWorkerFromRequest(req);
    const body = await req.json();
    const {
      slotKey,
      action,
      stage,
      workerId,
      itemId,
      optionId,
      optionData,
      qrData,
      lat,
      lng,
      storeName,
      storeAddress,
      storeLat,
      storeLng,
      kycData,
      isOnline,
      payoutAmount,
      locationSharingEnabled,
      workerNote,
      billImage,
      newItem,
      replacedItemId,
      handoverOtp,
    } = body;
    const rawHandoverOtp = handoverOtp ?? body.otp;

    const effectiveWorkerId = authWorker?.workerId || workerId;
    if (!effectiveWorkerId) {
      return NextResponse.json({ error: 'Unauthorized: Partner credentials required' }, { status: 401 });
    }

    if (authWorker && workerId && authWorker.workerId !== workerId) {
      return NextResponse.json({ error: 'Forbidden: Cannot act on behalf of another partner' }, { status: 403 });
    }

    // Global worker actions
    if (action === 'toggle_online' && effectiveWorkerId) {
      const updatedWorker = await prisma.worker.update({
        where: { id: effectiveWorkerId },
        data: { status: isOnline ? 'active' : 'offline' },
      });
      return NextResponse.json({ success: true, worker: { ...updatedWorker, walletBalance: Number(updatedWorker.walletBalance) } });
    }

    if (action === 'update_kyc' && effectiveWorkerId && kycData) {
      const updatedWorker = await prisma.worker.update({
        where: { id: effectiveWorkerId },
        data: {
          kycStatus: 'pending',
          kycReason: null,
          aadhaarNumber: kycData.aadhaarNumber,
          aadhaarFront: kycData.docs?.af || kycData.aadhaarFront,
          aadhaarBack: kycData.docs?.ab || kycData.aadhaarBack,
          panNumber: kycData.panNumber,
          panDoc: kycData.docs?.pan || kycData.panDoc,
          drivingLicenseNumber: kycData.drivingLicenseNumber,
          drivingLicenseDoc: kycData.docs?.dl || kycData.drivingLicenseDoc,
          currentAddress: kycData.currentAddress,
          permanentAddress: kycData.permanentAddress,
          altPhone: kycData.altPhone,
          selfie: kycData.docs?.ph || kycData.selfie,
        },
      });
      return NextResponse.json({ success: true, worker: { ...updatedWorker, walletBalance: Number(updatedWorker.walletBalance) } });
    }

    if (action === 'request_payout') {
      const currentWorker = await prisma.worker.findUnique({ where: { id: effectiveWorkerId } });
      if (!currentWorker) {
        return NextResponse.json({ error: 'Worker not found' }, { status: 404 });
      }
      if (!currentWorker.payoutUpi && !currentWorker.bankAccountNumber) {
        return NextResponse.json(
          { error: 'Please save your Payout UPI or Bank Account in Profile before requesting withdrawal.' },
          { status: 400 }
        );
      }
      const reqAmount = Number(payoutAmount);
      if (isNaN(reqAmount) || reqAmount <= 0) {
        return NextResponse.json({ error: 'Invalid payout amount' }, { status: 400 });
      }
      if (Number(currentWorker.walletBalance) < reqAmount) {
        return NextResponse.json(
          { error: `Insufficient wallet balance. You have ₹${Number(currentWorker.walletBalance).toLocaleString('en-IN')}, but requested ₹${reqAmount.toLocaleString('en-IN')}.` },
          { status: 400 }
        );
      }
      return NextResponse.json({
        success: true,
        message: `Payout request for ₹${reqAmount.toLocaleString('en-IN')} queued for ${currentWorker.payoutUpi || currentWorker.bankAccountNumber}.`,
        worker: {
          ...currentWorker,
          walletBalance: Number(currentWorker.walletBalance),
          aadhaarNumber: currentWorker.aadhaarNumber ? `XXXX-XXXX-${currentWorker.aadhaarNumber.replace(/\D/g, '').slice(-4)}` : null,
          panNumber: currentWorker.panNumber ? `XXXXX${currentWorker.panNumber.trim().slice(-4)}` : null,
          bankAccountNumber: currentWorker.bankAccountNumber ? `XXXXXXXX${currentWorker.bankAccountNumber.replace(/\D/g, '').slice(-4)}` : null,
        },
      });
    }

    // Real-time GPS Location Ping
    if (action === 'update_location' && lat !== undefined && lng !== undefined) {
      const numLat = Number(lat);
      const numLng = Number(lng);
      if (!isNaN(numLat) && !isNaN(numLng)) {
        await prisma.worker.update({
          where: { id: effectiveWorkerId },
          data: { currentLat: numLat, currentLng: numLng },
        });
        if (slotKey) {
          const decodedKey = decodeURIComponent(slotKey);
          const targetSession = await prisma.liveSession.findUnique({
            where: { slotKey: decodedKey },
            select: { locationSharingEnabled: true, stage: true },
          });
          if (
            targetSession &&
            targetSession.locationSharingEnabled !== false &&
            targetSession.stage !== 'heading_to_dark_store' &&
            targetSession.stage !== 'packed'
          ) {
            await prisma.liveSession.updateMany({
              where: { slotKey: decodedKey },
              data: { workerLat: numLat, workerLng: numLng },
            });
            broadcastLiveEvent(decodedKey, 'location_updated', { lat: numLat, lng: numLng });
          }
        } else {
          const activeSessions = await prisma.liveSession.findMany({
            where: {
              workerId: effectiveWorkerId,
              locationSharingEnabled: true,
              stage: { in: ['assigned', 'shopping', 'purchased'] },
            },
            select: { slotKey: true },
          });
          if (activeSessions.length > 0) {
            await prisma.liveSession.updateMany({
              where: {
                workerId: effectiveWorkerId,
                locationSharingEnabled: true,
                stage: { in: ['assigned', 'shopping', 'purchased'] },
              },
              data: { workerLat: numLat, workerLng: numLng },
            });
            activeSessions.forEach((s) =>
              broadcastLiveEvent(s.slotKey, 'location_updated', { lat: numLat, lng: numLng })
            );
          }
        }
        return NextResponse.json({ success: true, message: 'Location updated', lat: numLat, lng: numLng });
      }
    }

    if (!slotKey) {
      return NextResponse.json({ error: 'slotKey required' }, { status: 400 });
    }

    const decodedKey = decodeURIComponent(slotKey);
    const session = await prisma.liveSession.findUnique({
      where: { slotKey: decodedKey },
      include: { order: { include: { items: { include: { options: true } } } } },
    });

    if (!session) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    // 1. Accept Slot (Enforces one active live slot rule before going live)
    if (action === 'accept') {
      if (session.order?.orderType === 'online') {
        return NextResponse.json({ error: 'This is an online concierge order managed directly by Visasra Admin ops.' }, { status: 403 });
      }
      if (session.workerId && session.workerId !== effectiveWorkerId) {
        return NextResponse.json({ error: 'Sorry — another shopper just accepted this slot' }, { status: 409 });
      }
      const existingLive = await prisma.liveSession.findFirst({
        where: {
          workerId: effectiveWorkerId,
          slotKey: { not: decodedKey },
          status: 'live',
          stage: { in: ['shopping', 'purchased', 'heading_to_dark_store'] },
        },
        select: { slotKey: true },
      });
      if (existingLive) {
        return NextResponse.json(
          { error: 'One slot at a time: finish your active live slot before accepting another.' },
          { status: 409 }
        );
      }

      const handoverOtpCode = session.handoverOtp || String(Math.floor(1000 + Math.random() * 9000));
      await prisma.liveSession.update({
        where: { slotKey: decodedKey },
        data: {
          workerId: effectiveWorkerId,
          stage: 'assigned',
          status: 'scheduled',
          handoverOtp: handoverOtpCode,
        },
      });
      if (session.orderId) {
        await prisma.order.update({
          where: { id: session.orderId },
          data: { trackingStage: 'worker_assigned' },
        });
      }
    }

    // 2. Go Live (Starts full window from go-live time, logs lateMinutes, starts live GPS sharing)
    if (action === 'go_live') {
      const existingLive = await prisma.liveSession.findFirst({
        where: {
          workerId: effectiveWorkerId,
          slotKey: { not: decodedKey },
          status: 'live',
          stage: { in: ['shopping', 'purchased', 'heading_to_dark_store'] },
        },
        select: { slotKey: true },
      });
      if (existingLive) {
        return NextResponse.json(
          { error: 'Finish your current live slot before starting a new slot.' },
          { status: 409 }
        );
      }

      const timing = computeGoLiveTiming(
        decodedKey,
        session.slotDurationHours || 3,
        new Date(),
        session.order?.slotDate,
        session.order?.slotLabel
      );

      if (!session.onlineStartedAt) {
        if (timing.isTooEarly) {
          const unlockLabel = timing.scheduledStartAt.toLocaleTimeString('en-IN', {
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
            timeZone: 'Asia/Kolkata',
          });
          return NextResponse.json(
            { error: `Slot starts at ${unlockLabel}. You cannot go live before your scheduled start time.` },
            { status: 400 }
          );
        }
        if (timing.isExpired) {
          return NextResponse.json(
            {
              error:
                'Check-in window expired (more than 2 hours past scheduled start). Contact Visasra Admin to reassign or reschedule.',
            },
            { status: 400 }
          );
        }
      }
      const shareLoc = locationSharingEnabled !== false;
      const numLat = lat !== undefined && !isNaN(Number(lat)) ? Number(lat) : undefined;
      const numLng = lng !== undefined && !isNaN(Number(lng)) ? Number(lng) : undefined;

      await Promise.all([
        prisma.worker.update({
          where: { id: effectiveWorkerId },
          data: {
            status: 'active',
            ...(numLat !== undefined && numLng !== undefined ? { currentLat: numLat, currentLng: numLng } : {}),
          },
        }),
        prisma.liveSession.update({
          where: { slotKey: decodedKey },
          data: {
            workerId: effectiveWorkerId,
            stage: 'shopping',
            status: 'live',
            onlineStartedAt: session.onlineStartedAt || timing.onlineStartedAt,
            windowEndsAt: session.windowEndsAt || timing.windowEndsAt,
            lateMinutes: session.onlineStartedAt ? session.lateMinutes : timing.lateMinutes,
            locationSharingEnabled: shareLoc,
            ...(shareLoc && numLat !== undefined && numLng !== undefined
              ? { workerLat: numLat, workerLng: numLng }
              : {}),
          },
        }),
        ...(session.orderId
          ? [
              prisma.order.update({
                where: { id: session.orderId },
                data: { trackingStage: 'shopping', status: 'shopping' },
              }),
              prisma.orderTrackingStage.updateMany({
                where: { orderId: session.orderId, stageKey: 'shopping' },
                data: { status: 'current' },
              }),
            ]
          : []),
      ]);

      broadcastLiveEvent(decodedKey, 'stage_changed', {
        stage: 'shopping',
        onlineStartedAt: timing.onlineStartedAt.toISOString(),
        windowEndsAt: timing.windowEndsAt.toISOString(),
        lateMinutes: timing.lateMinutes,
      });
    }

    // 2b. Toggle live location sharing within active slot (supports both locationSharingEnabled and enabled)
    if (action === 'toggle_slot_location') {
      const enabled =
        locationSharingEnabled !== undefined
          ? Boolean(locationSharingEnabled)
          : body.enabled !== undefined
            ? Boolean(body.enabled)
            : true;
      await prisma.liveSession.update({
        where: { slotKey: decodedKey },
        data: { locationSharingEnabled: enabled },
      });
      broadcastLiveEvent(decodedKey, 'session_refresh', { locationSharingEnabled: enabled });
    }

    // 3. Optional Set Store (kept backward compatible for Admin / Premium routes)
    if (action === 'set_store') {
      const cleanName = typeof storeName === 'string' ? storeName.trim() : '';
      const cleanAddr = typeof storeAddress === 'string' ? storeAddress.trim() : cleanName;
      if (cleanName) {
        const parsedLat = storeLat !== undefined && storeLat !== null && !isNaN(Number(storeLat)) ? Number(storeLat) : undefined;
        const parsedLng = storeLng !== undefined && storeLng !== null && !isNaN(Number(storeLng)) ? Number(storeLng) : undefined;
        await prisma.liveSession.update({
          where: { slotKey: decodedKey },
          data: {
            storeName: cleanName,
            storeAddress: cleanAddr || cleanName,
            ...(parsedLat !== undefined && parsedLng !== undefined ? { storeLat: parsedLat, storeLng: parsedLng } : {}),
          },
        });
        broadcastLiveEvent(decodedKey, 'session_refresh', { storeName: cleanName, storeAddress: cleanAddr });
      }
    }

    // 4. Legacy start_trip / arrive fallback
    if (action === 'start_trip' || action === 'arrive' || (action === 'update_stage' && stage)) {
      const nextStage = action === 'start_trip' ? 'shopping' : action === 'arrive' ? 'shopping' : stage;
      if (['purchased', 'heading_to_dark_store', 'packed'].includes(String(nextStage))) {
        const marketItems = (session.order?.items || []).filter((i) => i.sourceType !== 'online');
        const hasPending = marketItems.some((i) => i.status === 'waiting' || i.status === 'options_ready' || i.status === 'approved');
        const hasPurchased = marketItems.some((i) => i.status === 'purchased' || Boolean(i.collectedAt));
        if (hasPending || !hasPurchased) {
          return NextResponse.json(
            { error: 'Complete customer approval, store payment, and item collection before finishing shopping.' },
            { status: 400 }
          );
        }
      }
      await prisma.liveSession.update({
        where: { slotKey: decodedKey },
        data: {
          stage: nextStage,
          status: nextStage === 'packed' ? 'completed' : 'live',
        },
      });
      if (session.orderId) {
        await prisma.order.update({
          where: { id: session.orderId },
          data: { trackingStage: nextStage, status: nextStage },
        });
      }
      broadcastLiveEvent(decodedKey, 'stage_changed', { stage: nextStage });
    }

    // 5. Upload option photo(s) & colour/price (supports nested optionData or top-level fields from WorkerSlotFlow)
    const effectiveOptionData =
      optionData ||
      (body.image || body.images || body.price !== undefined || body.description || body.colorName || body.colorHex
        ? {
            image: body.image,
            images: body.images,
            colorName: body.colorName,
            colorHex: body.colorHex,
            price: body.price,
            description: body.description,
          }
        : null);

    if (action === 'upload_option' && itemId && effectiveOptionData) {
      const photos: string[] = Array.isArray(effectiveOptionData.images) && effectiveOptionData.images.length > 0
        ? effectiveOptionData.images.filter((u: unknown): u is string => typeof u === 'string' && u.trim().length > 0).slice(0, 4)
        : (typeof effectiveOptionData.image === 'string' && effectiveOptionData.image.trim()
            ? [effectiveOptionData.image.trim()]
            : []);

      if (photos.length === 0) {
        return NextResponse.json(
          { error: 'Please upload at least one product photo before sending.' },
          { status: 400 }
        );
      }

      const colorName = typeof effectiveOptionData.colorName === 'string' && effectiveOptionData.colorName.trim()
        ? effectiveOptionData.colorName.trim()
        : null;
      const colorHex = typeof effectiveOptionData.colorHex === 'string' && effectiveOptionData.colorHex.trim()
        ? effectiveOptionData.colorHex.trim()
        : null;

      const targetItem = session.order?.items.find((i) => i.id === itemId);
      const shouldShareNow = Boolean(body.autoShare) || targetItem?.status === 'options_ready';
      const nextStatus = shouldShareNow ? 'options_ready' : 'waiting';

      await Promise.all([
        prisma.productOption.create({
          data: {
            orderItemId: itemId,
            image: photos[0],
            images: photos,
            colorName,
            colorHex,
            price: Number(effectiveOptionData.price) || 1000,
            description: effectiveOptionData.description || (colorName ? `${colorName} · Verified in store` : 'Verified in store'),
            status: 'pending',
          },
        }),
        prisma.orderItem.update({
          where: { id: itemId },
          data: {
            status: nextStatus,
            ...(typeof workerNote === 'string' ? { workerNote: workerNote.trim() || null } : {}),
          },
        }),
        ...(shouldShareNow
          ? [
              prisma.liveSession.update({
                where: { slotKey: decodedKey },
                data: { status: 'live', stage: 'shopping' },
              }),
            ]
          : []),
      ]);

      broadcastLiveEvent(decodedKey, 'option_created', { itemId, option: effectiveOptionData, status: nextStatus });
    }

    // 5a-batch. Upload multiple photo options for one item atomically
    if (action === 'upload_options_batch' && itemId && Array.isArray(body.options) && body.options.length > 0) {
      const incoming = body.options as Array<{
        image?: string;
        images?: string[];
        colorName?: string;
        colorHex?: string;
        price?: number;
        description?: string;
      }>;
      const validOptions = incoming
        .map((o) => {
          const photos =
            Array.isArray(o.images) && o.images.length > 0
              ? o.images.filter((u): u is string => typeof u === 'string' && u.trim().length > 0).slice(0, 4)
              : typeof o.image === 'string' && o.image.trim()
                ? [o.image.trim()]
                : [];
          const priceNum = Number(o.price);
          if (photos.length === 0 || !priceNum || priceNum <= 0) return null;
          const colorName = typeof o.colorName === 'string' && o.colorName.trim() ? o.colorName.trim() : null;
          const colorHex = typeof o.colorHex === 'string' && o.colorHex.trim() ? o.colorHex.trim() : null;
          return {
            orderItemId: itemId,
            image: photos[0],
            images: photos,
            colorName,
            colorHex,
            price: priceNum,
            description: o.description?.trim() || (colorName ? `${colorName} · Verified in store` : 'Verified in store'),
            status: 'pending',
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      if (validOptions.length === 0) {
        return NextResponse.json(
          { error: 'Add at least 1 option with photo and valid ₹ price before sending.' },
          { status: 400 }
        );
      }

      await prisma.$transaction([
        ...validOptions.map((data) => prisma.productOption.create({ data })),
        prisma.orderItem.update({
          where: { id: itemId },
          data: {
            status: 'options_ready',
            ...(typeof workerNote === 'string' ? { workerNote: workerNote.trim() || null } : {}),
          },
        }),
        prisma.liveSession.update({
          where: { slotKey: decodedKey },
          data: { status: 'live', stage: 'shopping' },
        }),
      ]);

      broadcastLiveEvent(decodedKey, 'option_created', { itemId, count: validOptions.length, status: 'options_ready' });
    }

    // 5b. Update an existing option (Screen 07 "Edit")
    if (action === 'update_option' && optionId && effectiveOptionData) {
      const photos: string[] = Array.isArray(effectiveOptionData.images) && effectiveOptionData.images.length > 0
        ? effectiveOptionData.images.filter((u: unknown): u is string => typeof u === 'string' && u.trim().length > 0).slice(0, 4)
        : (effectiveOptionData.image ? [effectiveOptionData.image] : []);

      await prisma.productOption.update({
        where: { id: optionId },
        data: {
          ...(photos.length > 0 ? { image: photos[0], images: photos } : {}),
          ...(effectiveOptionData.colorName !== undefined ? { colorName: effectiveOptionData.colorName || null } : {}),
          ...(effectiveOptionData.colorHex !== undefined ? { colorHex: effectiveOptionData.colorHex || null } : {}),
          ...(effectiveOptionData.price !== undefined ? { price: Number(effectiveOptionData.price) || 0 } : {}),
          ...(effectiveOptionData.description !== undefined ? { description: effectiveOptionData.description } : {}),
        },
      });
      broadcastLiveEvent(decodedKey, 'session_refresh', { itemId, optionId });
    }

    // 6. Remove Option
    if (action === 'remove_option' && optionId) {
      await prisma.productOption.delete({
        where: { id: optionId },
      });
      broadcastLiveEvent(decodedKey, 'session_refresh', { itemId, optionId });
    }

    // 7. Share options with customer (repeatable n times!)
    if (action === 'share_options' && itemId) {
      await prisma.orderItem.update({
        where: { id: itemId },
        data: {
          status: 'options_ready',
          ...(typeof workerNote === 'string' ? { workerNote: workerNote.trim() || null } : {}),
        },
      });
      await prisma.liveSession.update({
        where: { slotKey: decodedKey },
        data: { status: 'live', stage: 'shopping' },
      });
      if (session.orderId) {
        await prisma.order.update({
          where: { id: session.orderId },
          data: { trackingStage: 'shopping', status: 'shopping' },
        });
      }
      broadcastLiveEvent(decodedKey, 'option_created', { itemId, status: 'options_ready' });
    }

    // 7b. Add new item OR source replacement item for a rejected product (supports nested newItem or top-level fields)
    const flatItemName = typeof body.newName === 'string' && body.newName.trim()
      ? body.newName.trim()
      : typeof body.name === 'string' && body.name.trim()
        ? body.name.trim()
        : '';
    const effectiveNewItem = newItem?.name?.trim()
      ? newItem
      : flatItemName
        ? {
            name: flatItemName,
            qty: body.qty,
            estMin: body.estMin,
            estMax: body.estMax,
            notes: body.notes,
            image: body.image,
            category: body.category,
          }
        : null;
    const effectiveReplacedItemId =
      replacedItemId || (action === 'source_replacement' && itemId ? String(itemId) : null);

    if ((action === 'add_item' || action === 'source_replacement') && session.orderId && effectiveNewItem?.name?.trim()) {
      const createdItem = await prisma.orderItem.create({
        data: {
          orderId: session.orderId,
          name: String(effectiveNewItem.name).trim(),
          category: effectiveNewItem.category ? String(effectiveNewItem.category).trim() : 'Market',
          qty: Number(effectiveNewItem.qty) || 1,
          estMin: Number(effectiveNewItem.estMin) || 500,
          estMax: Number(effectiveNewItem.estMax) || Number(effectiveNewItem.estMin) || 2000,
          notes: effectiveNewItem.notes ? String(effectiveNewItem.notes).trim() : null,
          image: effectiveNewItem.image || null,
          sourceType: 'market',
          status: 'waiting',
          replacedItemId: effectiveReplacedItemId ? String(effectiveReplacedItemId) : null,
        },
      });
      broadcastLiveEvent(decodedKey, 'session_refresh', { addedItemId: createdItem.id, replacedItemId: effectiveReplacedItemId });
      // Return early with createdItemId + newItem so UI can open the new item directly
      const refreshed = await prisma.liveSession.findUnique({
        where: { slotKey: decodedKey },
        include: {
          user: { select: { name: true, phone: true } },
          worker: true,
          order: { include: { items: { include: { options: { orderBy: { createdAt: 'asc' } } }, orderBy: { id: 'asc' } } } },
        },
      });
      return NextResponse.json({ success: true, createdItemId: createdItem.id, newItem: createdItem, session: sanitizeWorkerSession(refreshed) });
    }

    // 8. Upload Shop QR & price to Admin (supports single itemId OR batch itemIds[] from same store)
    const effectiveQrImage = qrData?.qr || body.qrImage;
    const effectiveQrAmount = Number(qrData?.amount ?? body.amount);
    const qrTargetIds: string[] = Array.isArray(body.itemIds) && body.itemIds.length > 0
      ? body.itemIds.map(String)
      : itemId
        ? [String(itemId)]
        : [];

    if (action === 'upload_qr' && qrTargetIds.length > 0 && effectiveQrImage) {
      const orderItems = session.order?.items || [];
      const matchedItems = orderItems.filter((it) => qrTargetIds.includes(it.id) && it.sourceType !== 'online');
      if (matchedItems.length === 0) {
        return NextResponse.json({ error: 'Select at least one approved in-store item for this QR.' }, { status: 400 });
      }

      const nowTime = new Date();
      const totalRequested = Number.isFinite(effectiveQrAmount) && effectiveQrAmount > 0
        ? effectiveQrAmount
        : matchedItems.reduce((s, it) => s + (Number(it.approvedAmount || it.estMin) || 0), 0);

      // Proportionally distribute counter total across selected items so sum(shopPaymentAmount) === exact QR bill total
      const weights = matchedItems.map((it) => Math.max(1, Number(it.approvedAmount || it.estMin) || 1));
      const weightSum = weights.reduce((a, b) => a + b, 0) || matchedItems.length;
      let allocatedSoFar = 0;

      await prisma.$transaction(
        matchedItems.map((it, idx) => {
          const share =
            totalRequested > 0
              ? idx === matchedItems.length - 1
                ? Math.max(0, Math.round((totalRequested - allocatedSoFar) * 100) / 100)
                : Math.round(((totalRequested * weights[idx]) / weightSum) * 100) / 100
              : undefined;
          if (typeof share === 'number') allocatedSoFar += share;
          return prisma.orderItem.update({
            where: { id: it.id },
            data: {
              shopPaymentStatus: 'qr_uploaded',
              shopPaymentQr: String(effectiveQrImage),
              shopPaymentAmount: share,
              qrSentAt: nowTime,
              paymentNudgeAt: null,
            },
          });
        })
      );
      broadcastLiveEvent(decodedKey, 'qr_uploaded', { itemIds: matchedItems.map((i) => i.id), amount: totalRequested });
    }

    // 8b. Nudge Admin to check shop QR payment (supports single itemId OR batch itemIds[])
    const nudgeIds: string[] = Array.isArray(body.itemIds) && body.itemIds.length > 0
      ? body.itemIds.map(String)
      : itemId
        ? [String(itemId)]
        : [];
    if (action === 'nudge_payment' && nudgeIds.length > 0) {
      await prisma.orderItem.updateMany({
        where: { id: { in: nudgeIds } },
        data: { paymentNudgeAt: new Date() },
      });
      broadcastLiveEvent(decodedKey, 'payment_nudge', { itemId: nudgeIds[0], itemIds: nudgeIds });
    }

    // 8c. Attach store bill photo (Screen 11, 12, 13)
    if (action === 'upload_bill' && itemId && billImage) {
      await prisma.orderItem.update({
        where: { id: itemId },
        data: { billImage: String(billImage) },
      });
      broadcastLiveEvent(decodedKey, 'session_refresh', { itemId, billAttached: true });
    }

    // 9. Mark item(s) collected / bought (supports single itemId OR batch itemIds[] from a paid QR group)
    const collectTargetIds: string[] = Array.isArray(body.itemIds) && body.itemIds.length > 0
      ? body.itemIds.map(String)
      : itemId
        ? [String(itemId)]
        : [];
    if ((action === 'bought' || action === 'collect_item') && collectTargetIds.length > 0) {
      const targetItems = (session.order?.items || []).filter((i) => collectTargetIds.includes(i.id));
      const unpaidOrUnapproved = targetItems.filter((i) => i.status !== 'approved' || i.shopPaymentStatus !== 'paid');
      if (targetItems.length === 0 || unpaidOrUnapproved.length > 0) {
        return NextResponse.json(
          { error: 'Please send the shop counter QR and wait for Admin payment confirmation first' },
          { status: 400 }
        );
      }

      await prisma.orderItem.updateMany({
        where: { id: { in: targetItems.map((i) => i.id) } },
        data: {
          status: 'purchased',
          collectedAt: new Date(),
          ...(billImage ? { billImage: String(billImage) } : {}),
        },
      });

      const allItems = (session.order?.items || []).filter((it) => it.sourceType !== 'online');
      // Items without a replacement needed that are purchased or replaced
      const collectedSet = new Set(targetItems.map((i) => i.id));
      const allActivePurchased = allItems
        .filter((it) => it.status !== 'needs_options')
        .every((it) => (collectedSet.has(it.id) ? true : it.status === 'purchased'));

      if (allActivePurchased) {
        const otpCode = session.handoverOtp || String(Math.floor(1000 + Math.random() * 9000));
        await prisma.liveSession.update({
          where: { slotKey: decodedKey },
          data: { stage: 'purchased', handoverOtp: otpCode },
        });
      }

      broadcastLiveEvent(decodedKey, 'stage_changed', { itemIds: targetItems.map((i) => i.id), status: 'purchased' });
      return NextResponse.json({ success: true, message: 'Items collected and ready for dark store' });
    }

    // Helper: Ensure at least 1 in-store item is purchased and NO active in-store items await action
    const assertReadyForHandover = () => {
      const marketItems = (session.order?.items || []).filter((i) => i.sourceType !== 'online');
      const awaitingSourcingOrCustomer = marketItems.filter(
        (i) => i.status === 'waiting' || i.status === 'options_ready'
      );
      if (awaitingSourcingOrCustomer.length > 0) {
        return `Cannot finish shopping yet: ${awaitingSourcingOrCustomer.length} item(s) still await options or customer acceptance.`;
      }
      const awaitingPaymentOrCollection = marketItems.filter((i) => i.status === 'approved');
      if (awaitingPaymentOrCollection.length > 0) {
        return `Cannot finish shopping yet: confirm Admin payment and collect all ${awaitingPaymentOrCollection.length} approved item(s) first.`;
      }
      const purchasedItems = marketItems.filter((i) => i.status === 'purchased' || Boolean(i.collectedAt));
      if (purchasedItems.length === 0) {
        return 'Cannot complete or head to dark store with 0 purchased items.';
      }
      return null;
    };

    if (action === 'return_to_shopping') {
      await prisma.liveSession.update({
        where: { slotKey: decodedKey },
        data: {
          stage: 'shopping',
          status: 'live',
          handoverRequestedAt: null,
        },
      });
      if (session.orderId) {
        await prisma.order.update({
          where: { id: session.orderId },
          data: { trackingStage: 'shopping', status: 'shopping' },
        });
      }
      broadcastLiveEvent(decodedKey, 'stage_changed', { stage: 'shopping' });
    }

    // 10. Head to dark store (Screen 12: stops in-store GPS sharing while window runs until handover)
    if (action === 'head_to_dark_store') {
      const guardErr = assertReadyForHandover();
      if (guardErr) {
        return NextResponse.json({ error: guardErr }, { status: 400 });
      }
      const otpCode = session.handoverOtp || String(Math.floor(1000 + Math.random() * 9000));
      await prisma.liveSession.update({
        where: { slotKey: decodedKey },
        data: {
          stage: 'heading_to_dark_store',
          locationSharingEnabled: false,
          handoverOtp: otpCode,
        },
      });
      if (session.orderId) {
        await prisma.order.update({
          where: { id: session.orderId },
          data: { trackingStage: 'purchased', status: 'purchased' },
        });
      }
      broadcastLiveEvent(decodedKey, 'stage_changed', {
        stage: 'heading_to_dark_store',
        locationSharingEnabled: false,
      });
    }

    // 10b. Request 4-digit handover code from Admin (Screen 13)
    if (action === 'request_handover_code') {
      const guardErr = assertReadyForHandover();
      if (guardErr) {
        return NextResponse.json({ error: guardErr }, { status: 400 });
      }
      const otpCode = session.handoverOtp || String(Math.floor(1000 + Math.random() * 9000));
      await prisma.liveSession.update({
        where: { slotKey: decodedKey },
        data: {
          handoverRequestedAt: new Date(),
          handoverOtp: otpCode,
        },
      });
      broadcastLiveEvent(decodedKey, 'handover_requested', { slotKey: decodedKey });
    }

    // 11. Confirm Handover OTP & Complete Slot (Screen 13 -> Screen 14)
    if (action === 'finish') {
      const guardErr = assertReadyForHandover();
      if (guardErr) {
        return NextResponse.json({ error: guardErr }, { status: 400 });
      }
      const cleanOtp = typeof rawHandoverOtp === 'string' ? rawHandoverOtp.trim() : '';
      const expectedOtp = session.handoverOtp;
      const isValidOtp = expectedOtp ? cleanOtp === expectedOtp : /^\d{4}$/.test(cleanOtp);

      if (!cleanOtp || !isValidOtp) {
        return NextResponse.json(
          { error: 'Invalid 4-digit handover code. Request and confirm the code from Visasra Admin.' },
          { status: 400 }
        );
      }

      await prisma.liveSession.update({
        where: { slotKey: decodedKey },
        data: {
          stage: 'packed',
          status: 'completed',
          locationSharingEnabled: false,
          handoverCompletedAt: new Date(),
        },
      });

      if (session.orderId) {
        await prisma.order.update({
          where: { id: session.orderId },
          data: { trackingStage: 'packed', status: 'packed' },
        });
        await prisma.orderTrackingStage.updateMany({
          where: { orderId: session.orderId, stageKey: 'packed' },
          data: { status: 'done', note: 'Delivered to Visasra Dark Store & verified with handover code' },
        });
      }

      if (session.workerId) {
        const slotPay = getWorkerPayForDuration(session.slotDurationHours || 3);
        await prisma.worker.update({
          where: { id: session.workerId },
          data: {
            walletBalance: { increment: slotPay },
            ordersDone: { increment: 1 },
          },
        });
      }

      broadcastLiveEvent(decodedKey, 'stage_changed', { stage: 'packed' });
    }

    const updated = await prisma.liveSession.findUnique({
      where: { slotKey: decodedKey },
      include: {
        user: { select: { name: true, phone: true } },
        worker: true,
        order: {
          include: {
            items: {
              include: { options: { orderBy: { createdAt: 'asc' } } },
              orderBy: { id: 'asc' },
            },
          },
        },
      },
    });

    return NextResponse.json({ success: true, session: sanitizeWorkerSession(updated) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Action failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
