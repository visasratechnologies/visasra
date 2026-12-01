import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getWorkerFromRequest } from '@/lib/jwt';
import { broadcastLiveEvent } from '@/lib/eventBus';

export async function GET(req: Request) {
  try {
    const authWorker = await getWorkerFromRequest(req);
    const { searchParams } = new URL(req.url);
    const queryWorkerId = searchParams.get('workerId');

    const targetWorkerId = authWorker?.workerId || queryWorkerId;
    if (!targetWorkerId) {
      return NextResponse.json({ error: 'Unauthorized: Partner session token required' }, { status: 401 });
    }

    const sessions = await prisma.liveSession.findMany({
      where: {
        OR: [
          { workerId: targetWorkerId },
          { workerId: null },
        ],
        // Ground shoppers must NEVER see online concierge orders (Amazon/Flipkart)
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
              // Ground shoppers must ONLY see physical market items
              where: {
                sourceType: { not: 'online' },
              },
              include: { options: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const rawWorker = await prisma.worker.findUnique({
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
    });

    // Mask sensitive government PII and financial identifiers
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

    // Sanitize sessions to protect customer privacy from gig workers
    const sanitizedSessions = sessions.map((s) => {
      const order = s.order;
      const rawAddr = order?.shippingAddress as Record<string, any> | null;
      const safeAddr = rawAddr
        ? {
            city: rawAddr.city || 'Overseas Destination',
            country: rawAddr.country || 'International',
            // Omit line1, line2, zip, phone to prevent worker from seeing private customer residence
          }
        : null;

      return {
        ...s,
        user: {
          name: s.user?.name || 'Visasra Client',
          // Omit phone number
        },
        order: order
          ? {
              ...order,
              shippingAddress: safeAddr,
            }
          : null,
      };
    });

    return NextResponse.json({ success: true, sessions: sanitizedSessions, worker });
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
      finalNote,
      lat,
      lng,
      storeName,
      storeAddress,
      storeLat,
      storeLng,
      kycData,
      isOnline,
      payoutAmount,
    } = body;

    const effectiveWorkerId = authWorker?.workerId || workerId;
    if (!effectiveWorkerId) {
      return NextResponse.json({ error: 'Unauthorized: Partner credentials required' }, { status: 401 });
    }

    if (authWorker && workerId && authWorker.workerId !== workerId) {
      return NextResponse.json({ error: 'Forbidden: Cannot act on behalf of another partner' }, { status: 403 });
    }

    // Handle global worker actions (not tied to a specific slotKey)
    if (action === 'toggle_online' && workerId) {
      const updatedWorker = await prisma.worker.update({
        where: { id: workerId },
        data: {
          status: isOnline ? 'active' : 'offline',
        },
      });
      return NextResponse.json({ success: true, worker: updatedWorker });
    }

    if (action === 'update_kyc' && workerId && kycData) {
      const updatedWorker = await prisma.worker.update({
        where: { id: workerId },
        data: {
          kycStatus: 'pending',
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
      return NextResponse.json({ success: true, worker: updatedWorker });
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
        message: `Payout request for ₹${reqAmount.toLocaleString('en-IN')} queued for ${currentWorker.payoutUpi || currentWorker.bankAccountNumber}. Admin will disburse with Bank UTR.`,
        worker: {
          ...currentWorker,
          walletBalance: Number(currentWorker.walletBalance),
          aadhaarNumber: currentWorker.aadhaarNumber ? `XXXX-XXXX-${currentWorker.aadhaarNumber.replace(/\D/g, '').slice(-4)}` : null,
          panNumber: currentWorker.panNumber ? `XXXXX${currentWorker.panNumber.trim().slice(-4)}` : null,
          bankAccountNumber: currentWorker.bankAccountNumber ? `XXXXXXXX${currentWorker.bankAccountNumber.replace(/\D/g, '').slice(-4)}` : null,
        },
      });
    }

    // Real-Time GPS Location ping from Worker mobile device (Non-blocking)
    if (action === 'update_location' && lat !== undefined && lng !== undefined) {
      const numLat = Number(lat);
      const numLng = Number(lng);
      if (!isNaN(numLat) && !isNaN(numLng)) {
        if (effectiveWorkerId) {
          await prisma.worker.update({
            where: { id: effectiveWorkerId },
            data: { currentLat: numLat, currentLng: numLng },
          });
        }
        if (slotKey) {
          const decodedKey = decodeURIComponent(slotKey);
          await prisma.liveSession.updateMany({
            where: { slotKey: decodedKey },
            data: { workerLat: numLat, workerLng: numLng },
          });
          broadcastLiveEvent(decodedKey, 'location_updated', { lat: numLat, lng: numLng });
        } else if (effectiveWorkerId) {
          const activeSessions = await prisma.liveSession.findMany({
            where: {
              workerId: effectiveWorkerId,
              stage: { in: ['assigned', 'heading_to_store', 'shopping', 'purchased'] },
            },
            select: { slotKey: true },
          });
          if (activeSessions.length > 0) {
            await prisma.liveSession.updateMany({
              where: {
                workerId: effectiveWorkerId,
                stage: { in: ['assigned', 'heading_to_store', 'shopping', 'purchased'] },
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

    // 1. Accept Slot
    if (action === 'accept' && workerId) {
      if (session.order?.orderType === 'online') {
        return NextResponse.json({ error: 'This is an online concierge order managed directly by Visasra Admin ops.' }, { status: 403 });
      }
      if (session.workerId && session.workerId !== workerId) {
        return NextResponse.json({ error: 'Sorry — another shopper just accepted this slot' }, { status: 409 });
      }
      const handoverOtp = session.handoverOtp || String(Math.floor(1000 + Math.random() * 9000));
      await prisma.liveSession.update({
        where: { slotKey: decodedKey },
        data: {
          workerId,
          stage: 'assigned',
          status: 'live',
          handoverOtp,
        },
      });
      if (session.orderId) {
        await prisma.order.update({
          where: { id: session.orderId },
          data: { trackingStage: 'worker_assigned' },
        });
      }
    }

    // 1b. Set Shopping Store / Market Location
    if (action === 'set_store') {
      const cleanName = typeof storeName === 'string' ? storeName.trim() : '';
      const cleanAddr = typeof storeAddress === 'string' ? storeAddress.trim() : cleanName;
      if (!cleanName) {
        return NextResponse.json({ error: 'Please enter the store or market name' }, { status: 400 });
      }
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

    // 2. Start Trip
    if (action === 'start_trip') {
      await prisma.liveSession.update({
        where: { slotKey: decodedKey },
        data: {
          stage: 'heading_to_store',
          status: 'live',
        },
      });
      if (session.orderId) {
        await prisma.order.update({
          where: { id: session.orderId },
          data: { trackingStage: 'shopping', status: 'shopping' },
        });
        await prisma.orderTrackingStage.updateMany({
          where: { orderId: session.orderId, stageKey: 'shopping' },
          data: { status: 'current' },
        });
      }
      broadcastLiveEvent(decodedKey, 'stage_changed', { stage: 'heading_to_store' });
    }

    // 3. Arrive / In store
    if (action === 'arrive') {
      await prisma.liveSession.update({
        where: { slotKey: decodedKey },
        data: {
          stage: 'shopping',
          status: 'live',
        },
      });
      broadcastLiveEvent(decodedKey, 'stage_changed', { stage: 'shopping' });
    }

    // 4. Update Stage directly
    if (action === 'update_stage' && stage) {
      await prisma.liveSession.update({
        where: { slotKey: decodedKey },
        data: {
          stage,
          status: stage === 'packed' ? 'completed' : 'live',
        },
      });

      if (session.orderId) {
        await prisma.order.update({
          where: { id: session.orderId },
          data: {
            trackingStage: stage,
            status: stage,
          },
        });
        await prisma.orderTrackingStage.updateMany({
          where: { orderId: session.orderId, stageKey: stage },
          data: { status: 'current' },
        });
      }
      broadcastLiveEvent(decodedKey, 'stage_changed', { stage });
    }

    // 5. Upload option photo & price
    if (action === 'upload_option' && itemId && optionData) {
      await prisma.productOption.create({
        data: {
          orderItemId: itemId,
          image: optionData.image || '/images/placeholders/placeholder-item.svg',
          price: Number(optionData.price) || 1000,
          description: optionData.description || 'Verified in store',
          status: 'pending',
        },
      });

      await prisma.orderItem.update({
        where: { id: itemId },
        data: { status: 'waiting' },
      });

      // Update store name and address in the live session if worker specified where they are shopping
      if (optionData.store) {
        await prisma.liveSession.update({
          where: { slotKey: decodedKey },
          data: {
            storeName: String(optionData.store).trim(),
            storeAddress: String(optionData.store).trim(),
          },
        });
      }
      broadcastLiveEvent(decodedKey, 'option_created', { itemId, option: optionData });
    }

    // 6. Remove Option
    if (action === 'remove_option' && optionId) {
      await prisma.productOption.delete({
        where: { id: optionId },
      });
      broadcastLiveEvent(decodedKey, 'session_refresh', { itemId, optionId });
    }

    // 7. Share options with customer
    if (action === 'share_options' && itemId) {
      await prisma.orderItem.update({
        where: { id: itemId },
        data: { status: 'options_ready' },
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

    // 8. Upload Shop QR payment
    if (action === 'upload_qr' && itemId && qrData) {
      await prisma.orderItem.update({
        where: { id: itemId },
        data: {
          shopPaymentStatus: 'qr_uploaded',
          shopPaymentQr: qrData.qr,
          shopPaymentAmount: Number(qrData.amount),
        },
      });
      broadcastLiveEvent(decodedKey, 'qr_uploaded', { itemId, amount: qrData.amount });
    }

    // 9. Mark product as bought (Requires BOTH customer wallet approval AND store counter QR payment cleared)
    if (action === 'bought' && itemId) {
      const targetItem = session.order?.items.find((i) => i.id === itemId);
      if (!targetItem || targetItem.status !== 'approved' || targetItem.shopPaymentStatus !== 'paid') {
        return NextResponse.json(
          { error: 'Please upload the shop counter QR and wait for Admin store payment clearance first' },
          { status: 400 }
        );
      }

      await prisma.orderItem.update({
        where: { id: itemId },
        data: { status: 'purchased' },
      });

      // Check if all items in the order are purchased
      const allItems = session.order?.items || [];
      const allPurchased = allItems.every((it) => (it.id === itemId ? true : it.status === 'purchased'));
      if (allPurchased) {
        const handoverOtp = session.handoverOtp || String(Math.floor(1000 + Math.random() * 9000));
        await prisma.liveSession.update({
          where: { slotKey: decodedKey },
          data: { stage: 'purchased', handoverOtp },
        });
      }

      broadcastLiveEvent(decodedKey, 'stage_changed', { itemId, status: 'purchased' });

      return NextResponse.json({ success: true, message: 'Item marked as purchased' });
    }

    // 10. Finish Shopping & Warehouse Handover (Verified with per-order Admin Handover OTP)
    if (action === 'finish') {
      const { handoverOtp } = body;
      const cleanOtp = typeof handoverOtp === 'string' ? handoverOtp.trim() : '';
      const expectedOtp = session.handoverOtp;
      const isValidOtp = expectedOtp
        ? cleanOtp === expectedOtp
        : /^\d{4}$/.test(cleanOtp);
      if (!cleanOtp || !isValidOtp) {
        return NextResponse.json({ error: 'Invalid Handover OTP. Ask the Visasra QC Admin at the Hub for the 4-digit OTP shown on this order.' }, { status: 400 });
      }

      await prisma.liveSession.update({
        where: { slotKey: decodedKey },
        data: {
          stage: 'packed',
          status: 'completed',
        },
      });

      if (session.orderId) {
        await prisma.order.update({
          where: { id: session.orderId },
          data: {
            trackingStage: 'packed',
            status: 'packed',
          },
        });
      }

      // Credit worker ₹350
      if (session.workerId) {
        await prisma.worker.update({
          where: { id: session.workerId },
          data: {
            walletBalance: { increment: 350 },
            ordersDone: { increment: 1 },
          },
        });
      }

      broadcastLiveEvent(decodedKey, 'stage_changed', { stage: 'packed' });
    }

    // 11. Update GPS Location
    if (action === 'update_location' && lat && lng) {
      await prisma.liveSession.update({
        where: { slotKey: decodedKey },
        data: {
          workerLat: Number(lat),
          workerLng: Number(lng),
        },
      });
      if (session.workerId) {
        await prisma.worker.update({
          where: { id: session.workerId },
          data: {
            currentLat: Number(lat),
            currentLng: Number(lng),
          },
        });
      }
      broadcastLiveEvent(decodedKey, 'location_updated', { lat: Number(lat), lng: Number(lng) });
      return NextResponse.json({ success: true, message: 'Location updated' });
    }

    const updated = await prisma.liveSession.findUnique({
      where: { slotKey: decodedKey },
      include: {
        worker: true,
        order: {
          include: {
            items: {
              include: { options: true },
            },
          },
        },
      },
    });

    return NextResponse.json({ success: true, session: updated });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Action failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
