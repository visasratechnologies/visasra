import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getFounderFromRequest } from '@/lib/jwt';

export async function GET(req: Request) {
  try {
    const founder = await getFounderFromRequest(req);
    if (!founder) {
      return NextResponse.json({ error: 'Unauthorized: Master founder privileges required' }, { status: 401 });
    }

    const [banners, categories, products] = await Promise.all([
      prisma.siteBanner.findMany({
        select: { id: true, title: true, desktopImage: true, mobileImage: true, tag: true, createdAt: true },
      }),
      prisma.category.findMany({
        select: { id: true, name: true, slug: true, image: true, bannerImage: true, bannerMobileImage: true },
      }),
      prisma.productCatalog.findMany({
        select: { id: true, name: true, image: true, category: { select: { name: true } } },
      }),
    ]);

    const mediaList: Array<{
      url: string;
      type: 'banner' | 'category' | 'product';
      title: string;
      id: string;
      extra?: string;
    }> = [];

    // 1. Collect Banner Images
    banners.forEach((b) => {
      if (b.desktopImage) {
        mediaList.push({
          url: b.desktopImage,
          type: 'banner',
          title: `${b.title} (Desktop)`,
          id: b.id,
          extra: b.tag || 'Banner',
        });
      }
      if (b.mobileImage && b.mobileImage !== b.desktopImage) {
        mediaList.push({
          url: b.mobileImage,
          type: 'banner',
          title: `${b.title} (Mobile)`,
          id: b.id,
          extra: 'Mobile Crop',
        });
      }
    });

    // 2. Collect Category Images
    categories.forEach((c) => {
      if (c.image) {
        mediaList.push({
          url: c.image,
          type: 'category',
          title: `${c.name} (Card)`,
          id: c.id,
          extra: `Category Card · /categories?cat=${c.slug}`,
        });
      }
      if (c.bannerImage && c.bannerImage !== c.image) {
        mediaList.push({
          url: c.bannerImage,
          type: 'category',
          title: `${c.name} (Laptop Header Banner)`,
          id: c.id,
          extra: `Category Banner · /categories?cat=${c.slug}`,
        });
      }
      if (c.bannerMobileImage && c.bannerMobileImage !== c.bannerImage && c.bannerMobileImage !== c.image) {
        mediaList.push({
          url: c.bannerMobileImage,
          type: 'category',
          title: `${c.name} (Mobile Header Banner)`,
          id: c.id,
          extra: `Category Mobile Banner · /categories?cat=${c.slug}`,
        });
      }
    });

    // 3. Collect Product Images
    products.forEach((p) => {
      if (p.image) {
        mediaList.push({
          url: p.image,
          type: 'product',
          title: p.name,
          id: p.id,
          extra: p.category?.name ? `In ${p.category.name}` : 'Product',
        });
      }
    });

    return NextResponse.json({
      total: mediaList.length,
      media: mediaList,
    });
  } catch (err: unknown) {
    console.error('[Media API Error]:', err);
    return NextResponse.json({ total: 0, media: [] }, { status: 500 });
  }
}
