export type SlotDuration = 1 | 2 | 3 | 5 | 10;

export const STORE_OPEN_HOUR = 11; // 11:00 AM IST
export const STORE_CLOSE_HOUR = 21; // 9:00 PM IST
export const TODAY_GRACE_MINUTES = 5;
export const MAX_ITEMS_FOR_1H_SLOT = 3;
export const PREMIUM_FULL_DAY_DURATION: SlotDuration = 10;

export const SLOT_DURATIONS: readonly SlotDuration[] = [1, 2, 3, 5, 10] as const;
export const SLOT_START_HOURS = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20] as const;

export const SLOT_FEES: Record<SlotDuration, number> = {
  1: 150,
  2: 250,
  3: 400,
  5: 600,
  10: 1100,
};

export interface ISTClock {
  dateIso: string;
  hour: number;
  minute: number;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function getNowInIST(now: Date = new Date()): ISTClock {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value || '00';

  const year = get('year');
  const month = get('month');
  const day = get('day');
  let hour = parseInt(get('hour'), 10);
  if (hour === 24) hour = 0;
  const minute = parseInt(get('minute'), 10);

  return {
    dateIso: `${year}-${month}-${day}`,
    hour,
    minute,
  };
}

export function addDaysToIso(baseIso: string, offsetDays: number): string {
  const d = new Date(`${baseIso}T12:00:00+05:30`);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return getNowInIST(d).dateIso;
}

export function getMinStartHourForDate(dateIso: string, now: Date = new Date()): number {
  const ist = getNowInIST(now);
  if (dateIso < ist.dateIso) return 99;
  if (dateIso > ist.dateIso) return STORE_OPEN_HOUR;

  // Same-day rule in IST with 5-min grace:
  // min 00..05 -> next whole hour (e.g. 1:05 -> 2:00 PM)
  // min 06..59 -> hour + 2 (e.g. 1:20 -> 3:00 PM)
  const earliest = ist.minute <= TODAY_GRACE_MINUTES ? ist.hour + 1 : ist.hour + 2;
  return Math.max(STORE_OPEN_HOUR, earliest);
}

export function isStartHourValid(
  dateIso: string,
  startHour: number,
  duration: SlotDuration,
  now: Date = new Date()
): boolean {
  if (!Number.isInteger(startHour)) return false;
  if (startHour < STORE_OPEN_HOUR) return false;
  if (startHour + duration > STORE_CLOSE_HOUR) return false;
  return startHour >= getMinStartHourForDate(dateIso, now);
}

export function getAvailableStartHours(
  dateIso: string,
  duration: SlotDuration,
  now: Date = new Date()
): number[] {
  return SLOT_START_HOURS.filter((h) => isStartHourValid(dateIso, h, duration, now));
}

export function isDurationAllowedForDate(
  dateIso: string,
  duration: SlotDuration,
  cartItemCount?: number,
  now: Date = new Date()
): { allowed: boolean; reason?: string } {
  if (duration === 1 && cartItemCount !== undefined && cartItemCount > MAX_ITEMS_FOR_1H_SLOT) {
    return {
      allowed: false,
      reason: `Max ${MAX_ITEMS_FOR_1H_SLOT} items for 1h`,
    };
  }
  const available = getAvailableStartHours(dateIso, duration, now);
  if (available.length === 0) {
    return {
      allowed: false,
      reason: duration === PREMIUM_FULL_DAY_DURATION ? '11 AM passed · pick Tomorrow+' : 'Ends past 9 PM today',
    };
  }
  return { allowed: true };
}

export function buildSlotDateStrip(
  cartItemCount?: number,
  now: Date = new Date(),
  totalCards = 5,
  isPremiumOnly = false
): Array<{ label: string; date: string; day: string; isToday: boolean }> {
  const ist = getNowInIST(now);
  // Check Today based on requested durations (for Full Day 10h, skip Today once 11 AM start has passed)
  const todayHasAnySlot = isPremiumOnly
    ? isDurationAllowedForDate(ist.dateIso, PREMIUM_FULL_DAY_DURATION, cartItemCount, now).allowed
    : SLOT_DURATIONS.some(
        (d) => isDurationAllowedForDate(ist.dateIso, d, cartItemCount, now).allowed
      );
  const startOffset = todayHasAnySlot ? 0 : 1;

  const list: Array<{ label: string; date: string; day: string; isToday: boolean }> = [];
  for (let i = startOffset; list.length < totalCards; i++) {
    const iso = addDaysToIso(ist.dateIso, i);
    const noonIst = new Date(`${iso}T12:00:00+05:30`);
    // Get weekday & month in IST reliably
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }).formatToParts(noonIst);
    const weekday = parts.find((p) => p.type === 'weekday')?.value || DAY_NAMES[noonIst.getUTCDay()];
    const month = parts.find((p) => p.type === 'month')?.value || MONTH_NAMES[noonIst.getUTCMonth()];
    const dayNum = parts.find((p) => p.type === 'day')?.value || iso.slice(8);

    const label = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : `${month} ${dayNum}`;
    list.push({ label, date: iso, day: weekday, isToday: i === 0 });
  }
  return list;
}

export function parseSlotStartHourFromWindow(slotWindow?: string, slotLabel?: string): number | null {
  const source = slotWindow || slotLabel || '';
  const m = source.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
  if (m) {
    let hr = parseInt(m[1], 10);
    const mer = m[3].toUpperCase();
    if (mer === 'PM' && hr < 12) hr += 12;
    if (mer === 'AM' && hr === 12) hr = 0;
    return hr;
  }
  const hm = /^h(\d+)-(\d+)$/.exec(String(slotWindow || ''));
  if (hm) {
    const dur = Number(hm[1]) || 3;
    const idx = Math.max(1, Number(hm[2]) || 1);
    return STORE_OPEN_HOUR + (idx - 1) * dur;
  }
  return null;
}

export function getSlotFeeForDuration(duration: number): number {
  if (duration === 1) return SLOT_FEES[1];
  if (duration === 2) return SLOT_FEES[2];
  if (duration === 5) return SLOT_FEES[5];
  if (duration === 10) return SLOT_FEES[10];
  return SLOT_FEES[3];
}

export function getWorkerPayForDuration(duration: number): number {
  return getSlotFeeForDuration(duration);
}
