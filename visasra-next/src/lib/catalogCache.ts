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
  version?: string;
}

export interface CachedBannersPayload<TBanner> {
  banners: TBanner[];
  savedAt: number;
  version?: string;
}

const preloadedImageUrls = new Set<string>();
let inFlightVersionPromise: Promise<string | null> | null = null;
let lastVersionCheckedAt = 0;
let lastKnownServerVersion: string | null = null;

/**
 * Fetches the tiny live catalog+banner version fingerprint (~64 bytes, no-store).
 * Coalesces simultaneous mount checks across components within a 2s window.
 */
export async function fetchServerCatalogVersion(force = false): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const now = Date.now();
  if (!force && inFlightVersionPromise) return inFlightVersionPromise;
  if (!force && lastKnownServerVersion && now - lastVersionCheckedAt < 2000) {
    return lastKnownServerVersion;
  }

  inFlightVersionPromise = fetch('/api/catalog-version', { cache: 'no-store' })
    .then(async (res) => {
      if (!res.ok) return null;
      const d = await res.json();
      const v = typeof d?.version === 'string' && d.version ? d.version : null;
      if (v) {
        lastKnownServerVersion = v;
        lastVersionCheckedAt = Date.now();
      }
      return v;
    })
    .catch(() => null)
    .finally(() => {
      inFlightVersionPromise = null;
    });

  return inFlightVersionPromise;
}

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

export function writeCatalogCache<TCat, TSpec>(
  categories: TCat[],
  specialCategories: TSpec[],
  version?: string
): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: CachedCatalogPayload<TCat, TSpec> = {
      categories,
      specialCategories,
      savedAt: Date.now(),
      ...(version ? { version } : {}),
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

export function writeBannersCache<TBanner>(banners: TBanner[], version?: string): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: CachedBannersPayload<TBanner> = {
      banners,
      savedAt: Date.now(),
      ...(version ? { version } : {}),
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
