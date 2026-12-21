export interface BudgetLikeItem {
  qty?: number | null;
  estMin?: number | null;
  estMax?: number | null;
  priceMin?: number | null;
  priceMax?: number | null;
}

export function getItemBudgetTotals(item: BudgetLikeItem) {
  const qty = Math.max(1, Math.round(Number(item.qty) || 1));
  const rawMin = item.estMin ?? item.priceMin ?? 0;
  const rawMax = item.estMax ?? item.priceMax;

  const unitMin = Number.isFinite(Number(rawMin)) ? Math.max(0, Number(rawMin)) : 0;
  const parsedMax = rawMax !== undefined && rawMax !== null && Number.isFinite(Number(rawMax))
    ? Number(rawMax)
    : unitMin;
  const unitMax = Math.max(unitMin, parsedMax);

  return {
    qty,
    unitMin,
    unitMax,
    totalMin: unitMin * qty,
    totalMax: unitMax * qty,
  };
}

export function formatRupeeRange(min: number, max: number): string {
  const safeMin = Math.round(Number(min) || 0);
  const safeMax = Math.max(safeMin, Math.round(Number(max) || 0));
  if (safeMin === safeMax) {
    return `₹${safeMin.toLocaleString('en-IN')}`;
  }
  return `₹${safeMin.toLocaleString('en-IN')} – ₹${safeMax.toLocaleString('en-IN')}`;
}

export function formatItemBudgetLine(item: BudgetLikeItem): string {
  const { qty, unitMin, unitMax, totalMin, totalMax } = getItemBudgetTotals(item);
  const totalStr = formatRupeeRange(totalMin, totalMax);
  if (qty <= 1) return totalStr;
  return `${totalStr} (${formatRupeeRange(unitMin, unitMax)} × ${qty})`;
}

export function getOrderBudgetRange(items?: BudgetLikeItem[] | null): {
  minSum: number;
  maxSum: number;
  formatted: string;
} {
  if (!Array.isArray(items) || items.length === 0) {
    return { minSum: 0, maxSum: 0, formatted: '₹0' };
  }
  let minSum = 0;
  let maxSum = 0;
  for (const item of items) {
    const totals = getItemBudgetTotals(item);
    minSum += totals.totalMin;
    maxSum += totals.totalMax;
  }
  return {
    minSum,
    maxSum,
    formatted: formatRupeeRange(minSum, maxSum),
  };
}
