import { prisma } from '@/lib/prisma';

const LEGACY_WINDOW_HOURS: Record<string, { start: number; dur: number }> = {
  t1: { start: 9, dur: 2 },
  t2: { start: 11, dur: 2 },
  t3: { start: 14, dur: 2 },
  t4: { start: 16, dur: 2 },
};

export function parseSlotSchedule(slotKey: string, durationOverride?: number) {
  const parts = (slotKey || '').split('|');
  const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(parts[0] || '')
    ? parts[0]
    : new Date().toISOString().split('T')[0];
  const winKey = parts[1] || 'h3-1';

  let startHour = 11;
  let durHours = durationOverride && durationOverride > 0 ? durationOverride : 3;

  if (LEGACY_WINDOW_HOURS[winKey]) {
    startHour = LEGACY_WINDOW_HOURS[winKey].start;
    if (!durationOverride) durHours = LEGACY_WINDOW_HOURS[winKey].dur;
  } else {
    const m = /^h(\d+)-(\d+)$/.exec(winKey);
    if (m) {
      const parsedDur = Number(m[1]) || 3;
      const idx = Math.max(1, Number(m[2]) || 1);
      if (!durationOverride) durHours = parsedDur;
      startHour = 11 + (idx - 1) * parsedDur;
    }
  }

  const hh = String(startHour).padStart(2, '0');
  // Slots are scheduled in IST (+05:30)
  const scheduledStartAt = new Date(`${dateStr}T${hh}:00:00+05:30`);
  return { dateStr, winKey, startHour, durationHours: durHours, scheduledStartAt };
}

export function computeGoLiveTiming(slotKey: string, durationOverride?: number, now = new Date()) {
  const schedule = parseSlotSchedule(slotKey, durationOverride);
  const diffMs = now.getTime() - schedule.scheduledStartAt.getTime();
  const lateMinutes = diffMs > 60000 ? Math.floor(diffMs / 60000) : 0;
  const windowEndsAt = new Date(now.getTime() + schedule.durationHours * 3600000);

  return {
    durationHours: schedule.durationHours,
    scheduledStartAt: schedule.scheduledStartAt,
    onlineStartedAt: now,
    windowEndsAt,
    lateMinutes,
  };
}

function calculateEta(
  workerLat?: number | null,
  workerLng?: number | null,
  storeLat?: number | null,
  storeLng?: number | null
): number {
  if (!workerLat || !workerLng || !storeLat || !storeLng) return 12;
  const R = 6371;
  const dLat = ((storeLat - workerLat) * Math.PI) / 180;
  const dLng = ((storeLng - workerLng) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((workerLat * Math.PI) / 180) *
      Math.cos((storeLat * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.max(4, Math.round(((R * c) / 18) * 60) + 3);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function serializeLiveSession(session: any) {
  if (!session) return null;

  const canShareLocation =
    session.worker &&
    session.locationSharingEnabled !== false &&
    session.stage !== 'heading_to_dark_store' &&
    session.stage !== 'packed' &&
    typeof session.workerLat === 'number' &&
    typeof session.workerLng === 'number';

  return {
    slotKey: session.slotKey,
    status: session.status,
    stage: session.stage,
    slotTier: session.slotTier || session.order?.slotTier || 'local',
    slotDurationHours: session.slotDurationHours || 3,
    onlineStartedAt: session.onlineStartedAt ? new Date(session.onlineStartedAt).toISOString() : null,
    windowEndsAt: session.windowEndsAt ? new Date(session.windowEndsAt).toISOString() : null,
    lateMinutes: Number(session.lateMinutes || 0),
    locationSharingEnabled: session.locationSharingEnabled !== false,
    handoverRequestedAt: session.handoverRequestedAt ? new Date(session.handoverRequestedAt).toISOString() : null,
    handoverCompletedAt: session.handoverCompletedAt ? new Date(session.handoverCompletedAt).toISOString() : null,
    shopper: session.worker
      ? {
          id: session.worker.id,
          name: session.worker.name,
          rating: session.worker.rating,
          ordersDone: session.worker.ordersDone,
          phone: session.worker.phone,
          photo: session.worker.photo,
        }
      : null,
    store: {
      name: session.storeName || null,
      address: session.storeAddress || null,
      lat: session.storeLat ?? null,
      lng: session.storeLng ?? null,
    },
    location: canShareLocation
      ? {
          lat: session.workerLat,
          lng: session.workerLng,
          updatedAt: session.updatedAt ? new Date(session.updatedAt).getTime() : Date.now(),
          etaMin:
            session.workerEtaMin ??
            calculateEta(session.workerLat, session.workerLng, session.storeLat, session.storeLng),
        }
      : null,
    products: session.order?.items
      ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
        session.order.items.map((it: any) => ({
          itemId: it.id,
          name: it.name,
          qty: it.qty,
          estMin: Number(it.estMin),
          estMax: Number(it.estMax),
          image: it.image || null,
          notes: it.notes || null,
          workerNote: it.workerNote || null,
          rejectionReason: it.rejectionReason || null,
          rejectedAt: it.rejectedAt ? new Date(it.rejectedAt).toISOString() : null,
          replacedItemId: it.replacedItemId || null,
          status: it.status,
          approvedAmount: it.approvedAmount ? Number(it.approvedAmount) : undefined,
          shopPaymentStatus: it.shopPaymentStatus || 'none',
          shopPaymentProof: it.shopPaymentProof || undefined,
          shopPaymentAmount: it.shopPaymentAmount ? Number(it.shopPaymentAmount) : undefined,
          qrSentAt: it.qrSentAt ? new Date(it.qrSentAt).toISOString() : null,
          paymentNudgeAt: it.paymentNudgeAt ? new Date(it.paymentNudgeAt).toISOString() : null,
          collectedAt: it.collectedAt ? new Date(it.collectedAt).toISOString() : null,
          billImage: it.billImage || null,
          options: Array.isArray(it.options)
            ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
              it.options.map((opt: any) => ({
                id: opt.id,
                image: opt.image,
                images: Array.isArray(opt.images) && opt.images.length > 0 ? opt.images : [opt.image].filter(Boolean),
                colorName: opt.colorName || null,
                colorHex: opt.colorHex || null,
                price: Number(opt.price),
                description: opt.description,
                status: opt.status,
                createdAt: opt.createdAt ? new Date(opt.createdAt).toISOString() : null,
              }))
            : [],
        }))
      : [],
  };
}

export async function fetchSerializedLiveSession(slotKey: string) {
  const session = await prisma.liveSession.findUnique({
    where: { slotKey },
    include: {
      worker: {
        select: {
          id: true,
          name: true,
          rating: true,
          ordersDone: true,
          phone: true,
          photo: true,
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
          },
        },
      },
    },
  });
  return serializeLiveSession(session);
}
