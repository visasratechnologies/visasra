import type { Order } from '@/types/customer';

const TERMINAL_ORDER_STATUSES = new Set(['packed', 'shipped', 'delivered', 'cancelled', 'completed']);
const TERMINAL_TRACKING_STAGES = new Set(['packed', 'shipped', 'out_for_delivery', 'cancelled']);

/**
 * Returns true once in-store shopping & dark-store handover are finished (or order is shipped/delivered/cancelled).
 */
export function isOrderShoppingDone(o?: Order | null): boolean {
  if (!o) return false;
  if (TERMINAL_ORDER_STATUSES.has((o.status || '').toLowerCase())) return true;
  if (TERMINAL_TRACKING_STAGES.has((o.trackingStage || '').toLowerCase())) return true;
  if (o.liveSession?.status === 'completed') return true;
  if (o.liveSession?.stage === 'packed') return true;
  return false;
}

/**
 * Returns true only for physical shopping orders whose live session has not yet finished/packed.
 */
export function isOrderLiveEligible(o?: Order | null): boolean {
  if (!o || !o.slotKey) return false;
  if (o.orderType === 'online') return false;
  return !isOrderShoppingDone(o);
}
