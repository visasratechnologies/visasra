import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    const specialCategories = await prisma.specialCategory.findMany({
      where: { isActive: true },
      orderBy: { sort: 'asc' },
    });

    return NextResponse.json(
      { success: true, specialCategories },
      {
        headers: {
          'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
        },
      }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to fetch special categories';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
