import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Lightweight version fingerprint of live catalog + banners (~64 bytes).
 * Clients render cached data instantaneously (0ms) and only re-download full
 * catalog/banner payloads when this fingerprint changes after /dev edits.
 */
export async function GET() {
  try {
    const [categories, products, placements, specials, banners] = await Promise.all([
      prisma.category.findMany({
        select: {
          id: true,
          slug: true,
          name: true,
          image: true,
          bannerImage: true,
          bannerMobileImage: true,
          group: true,
          sort: true,
        },
        orderBy: { sort: 'asc' },
      }),
      prisma.productCatalog.findMany({
        select: {
          id: true,
          categoryId: true,
          name: true,
          price: true,
          estMin: true,
          estMax: true,
          image: true,
          tag: true,
          types: true,
        },
        orderBy: { id: 'asc' },
      }),
      prisma.productCategoryPlacement.findMany({
        select: {
          productId: true,
          categoryId: true,
        },
        orderBy: [{ productId: 'asc' }, { categoryId: 'asc' }],
      }),
      prisma.specialCategory.findMany({
        select: {
          id: true,
          slug: true,
          title: true,
          image: true,
          mobileImage: true,
          bannerImage: true,
          bannerMobileImage: true,
          isActive: true,
          sort: true,
          updatedAt: true,
        },
        orderBy: { sort: 'asc' },
      }),
      prisma.siteBanner.findMany({
        select: {
          id: true,
          title: true,
          desktopImage: true,
          tabletImage: true,
          mobileImage: true,
          linkUrl: true,
          isActive: true,
          sortOrder: true,
          updatedAt: true,
        },
        orderBy: { sortOrder: 'asc' },
      }),
    ]);

    const version = crypto
      .createHash('sha256')
      .update(JSON.stringify({ categories, products, placements, specials, banners }))
      .digest('hex')
      .slice(0, 20);

    return NextResponse.json(
      { version },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        },
      }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to compute catalog version';
    return NextResponse.json({ version: '', error: msg }, { status: 500 });
  }
}
