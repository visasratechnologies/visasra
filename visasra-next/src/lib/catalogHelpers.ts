/**
 * Shared helpers for combining a category's primary products with
 * cross-listed ProductCategoryPlacement products without duplicates.
 */

export function mergeCategoryProducts<T extends { id: string }>(
  primaryProducts: T[],
  placements?: Array<{ product: T }>
): T[] {
  const seen = new Set<string>();
  const merged: T[] = [];

  for (const prod of primaryProducts) {
    if (!seen.has(prod.id)) {
      seen.add(prod.id);
      merged.push(prod);
    }
  }

  if (placements) {
    for (const pl of placements) {
      if (pl?.product && !seen.has(pl.product.id)) {
        seen.add(pl.product.id);
        merged.push(pl.product);
      }
    }
  }

  return merged;
}

export function extractProductCategoryIds(
  primaryCategoryId: string,
  placements?: Array<{ categoryId: string }>
): string[] {
  const ids = primaryCategoryId ? [primaryCategoryId] : [];
  if (placements) {
    for (const pl of placements) {
      if (pl.categoryId && !ids.includes(pl.categoryId)) {
        ids.push(pl.categoryId);
      }
    }
  }
  return ids;
}
