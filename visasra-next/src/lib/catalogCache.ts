// Client-side Stale-While-Revalidate cache + background image warmer
// Ensures Categories, Special Categories, Banners, and Artwork load once and render
// instantaneously (0ms) on refresh or subsequent visits without restarting from scratch.

const CATALOG_CACHE_KEY = 'visasra_catalog_cache_v1';
const BANNERS_CACHE_KEY = 'visasra_banners_cache_v1';
export const CATALOG_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes fresh window

export interface CachedCatalogPayload<TCat, TSpec> {
  categories: TCat[];
  specialCategories: TSpec[];
  savedAt: number;
}

export interface CachedBannersPayload<TBanner> {
  banners: TBanner[];
  savedAt: number;
}

const preloadedImageUrls = new Set<string>();

export function readCatalogCache<TCat, TSpec>(): CachedCatalogPayload<TCat, TSpec> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CATALOG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedCatalogPayload<TCat, TSpec>;
    if (!parsed || !Array.isArray(parsed.categories) || !Array.isArray(parsed.specialCategories)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeCatalogCache<TCat, TSpec>(categories: TCat[], specialCategories: TSpec[]): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: CachedCatalogPayload<TCat, TSpec> = {
      categories,
      specialCategories,
      savedAt: Date.now(),
    };
    localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function readBannersCache<TBanner>(): CachedBannersPayload<TBanner> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(BANNERS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedBannersPayload<TBanner>;
    if (!parsed || !Array.isArray(parsed.banners)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeBannersCache<TBanner>(banners: TBanner[]): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: CachedBannersPayload<TBanner> = {
      banners,
      savedAt: Date.now(),
    };
    localStorage.setItem(BANNERS_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function isCacheFresh(savedAt?: number, ttlMs = CATALOG_CACHE_TTL_MS): boolean {
  return typeof savedAt === 'number' && Date.now() - savedAt < ttlMs;
}

export function invalidateCatalogCache(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(CATALOG_CACHE_KEY);
    localStorage.removeItem(BANNERS_CACHE_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Quietly warms the browser's HTTP disk cache for catalog & banner artwork
 * so switching tabs, opening subcategories, or refreshing displays images instantaneously.
 */
export function preloadCatalogImages(urls: Array<string | null | undefined>): void {
  if (typeof window === 'undefined') return;
  const uniqueUrls: string[] = [];
  for (const u of urls) {
    if (typeof u !== 'string') continue;
    const clean = u.trim();
    if (!clean || clean.startsWith('data:') || preloadedImageUrls.has(clean)) continue;
    preloadedImageUrls.add(clean);
    uniqueUrls.push(clean);
  }
  if (uniqueUrls.length === 0) return;

  const warm = () => {
    uniqueUrls.forEach((url) => {
      const img = new window.Image();
      img.decoding = 'async';
      img.src = url;
    });
  };

  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
  if (typeof ric === 'function') {
    ric(warm);
  } else {
    setTimeout(warm, 50);
  }
}
