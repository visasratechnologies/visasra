import { prisma } from '@/lib/prisma';
import { serializeOrderItem } from '@/lib/orderNormalizer';

const LEGACY_WINDOW_HOURS: Record<string, { start: number; dur: number }> = {
  t1: { start: 9, dur: 2 },
  t2: { start: 11, dur: 2 },
  t3: { start: 14, dur: 2 },
  t4: { start: 16, dur: 2 },
};

export function parseSlotSchedule(
  slotKey: string,
  durationOverride?: number,
  slotDateOverride?: string,
  slotLabelOverride?: string
) {
  const parts = (slotKey || '').split('|');
  const dateStr =
    slotDateOverride && /^\d{4}-\d{2}-\d{2}$/.test(slotDateOverride)
      ? slotDateOverride
      : /^\d{4}-\d{2}-\d{2}$/.test(parts[0] || '')
      ? parts[0]
      : new Date().toISOString().split('T')[0];
  const winKey = parts[1] || 'h3-1';

  let startHour = 11;
  let startMin = 0;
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

  // Prefer explicit AM/PM time inside slotLabel if present (e.g. "12:00 PM - 2:00 PM" or "7:00 PM")
  if (slotLabelOverride) {
    const labelMatch = slotLabelOverride.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
    if (labelMatch) {
      let hr = parseInt(labelMatch[1], 10);
      const min = parseInt(labelMatch[2] || '0', 10);
      const mer = labelMatch[3].toUpperCase();
      if (mer === 'PM' && hr < 12) hr += 12;
      if (mer === 'AM' && hr === 12) hr = 0;
      startHour = hr;
      startMin = min;
    }
  }

  const hh = String(startHour).padStart(2, '0');
  const mm = String(startMin).padStart(2, '0');
  // Slots are scheduled in IST (+05:30)
  const scheduledStartAt = new Date(`${dateStr}T${hh}:${mm}:00+05:30`);
  return { dateStr, winKey, startHour, durationHours: durHours, scheduledStartAt };
}

export function computeGoLiveTiming(
  slotKey: string,
  durationOverride?: number,
  now = new Date(),
  slotDateOverride?: string,
  slotLabelOverride?: string
) {
  const schedule = parseSlotSchedule(slotKey, durationOverride, slotDateOverride, slotLabelOverride);
  const diffMs = now.getTime() - schedule.scheduledStartAt.getTime();
  const isTooEarly = diffMs < 0;
  const graceWindowMs = 2 * 3600000; // 2 hours max late check-in grace window
  const isExpired = diffMs > graceWindowMs;
  const lateMinutes = diffMs > 60000 ? Math.floor(diffMs / 60000) : 0;
  const windowEndsAt = new Date(now.getTime() + schedule.durationHours * 3600000);

  return {
    durationHours: schedule.durationHours,
    scheduledStartAt: schedule.scheduledStartAt,
    graceEndsAt: new Date(schedule.scheduledStartAt.getTime() + graceWindowMs),
    isTooEarly,
    isExpired,
    onlineStartedAt: now,
    windowEndsAt,
    lateMinutes,
  };
}

// Live session timing and serialization helpers (shopper GPS omitted from customer payloads)

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function serializeLiveSession(session: any) {
  if (!session) return null;

  // Shopper GPS coordinates are restricted to Visasra Admin / Ops only (never shared with customer)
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
    location: null,
    products: session.order?.items
      ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
        session.order.items.map((it: any) => serializeOrderItem(it, { includeShopQr: false }))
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
            orderBy: { id: 'asc' },
          },
        },
      },
    },
  });
  return serializeLiveSession(session);
}
