import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { mergeCategoryProducts } from '@/lib/catalogHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    const rawCategories = await prisma.category.findMany({
      orderBy: { sort: 'asc' },
      include: {
        products: true,
        productPlacements: {
          include: {
            product: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    const categories = rawCategories.map(({ productPlacements, ...cat }) => ({
      ...cat,
      products: mergeCategoryProducts(cat.products, productPlacements),
    }));

    return NextResponse.json(
      { success: true, categories },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        },
      }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch categories';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
