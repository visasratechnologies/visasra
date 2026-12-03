import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getFounderFromRequest } from '@/lib/jwt';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: Request) {
  try {
    const founder = await getFounderFromRequest(req);
    if (!founder) {
      return NextResponse.json({ error: 'Unauthorized: Master founder privileges required' }, { status: 401 });
    }

    const [specialCategories, categories] = await Promise.all([
      prisma.specialCategory.findMany({
        orderBy: { sort: 'asc' },
      }),
      prisma.category.findMany({
        select: {
          id: true,
          name: true,
          slug: true,
          group: true,
          image: true,
          products: {
            select: { id: true },
          },
          productPlacements: {
            select: { productId: true },
          },
        },
        orderBy: { sort: 'asc' },
      }),
    ]);

    const formatted = specialCategories.map((sc) => {
      const assigned = categories.filter((c) => {
        if (!c.group) return false;
        const groups = c.group.split(',').map((g) => g.trim().toLowerCase());
        return groups.includes(sc.slug.toLowerCase());
      });

      return {
        ...sc,
        categoryIds: assigned.map((c) => c.id),
        assignedCategories: assigned.map((c) => {
          const uniqProdIds = new Set<string>([
            ...c.products.map((p) => p.id),
            ...c.productPlacements.map((pl) => pl.productId),
          ]);
          return {
            id: c.id,
            name: c.name,
            slug: c.slug,
            image: c.image,
            productCount: uniqProdIds.size,
          };
        }),
      };
    });

    return NextResponse.json({ specialCategories: formatted });
  } catch (err: unknown) {
    console.error('[Dev SpecialCategories GET Error]:', err);
    return NextResponse.json({ specialCategories: [] }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const founder = await getFounderFromRequest(req);
    if (!founder) {
      return NextResponse.json({ error: 'Unauthorized: Master founder privileges required' }, { status: 401 });
    }

    const body = await req.json();
    const { title, slug, tagline, buttonText, linkUrl, image, mobileImage, bannerImage, bannerMobileImage, bgGradient, sort, isActive, categoryIds } = body;

    if (!title || !title.trim()) {
      return NextResponse.json({ error: 'Title is required' }, { status: 400 });
    }
    if (!image || !image.trim()) {
      return NextResponse.json({ error: 'Desktop image URL is required' }, { status: 400 });
    }

    const cleanSlug = (slug || title)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');

    const existing = await prisma.specialCategory.findUnique({ where: { slug: cleanSlug } });
    if (existing) {
      return NextResponse.json({ error: `A special category with slug "${cleanSlug}" already exists.` }, { status: 400 });
    }

    const specialCategory = await prisma.specialCategory.create({
      data: {
        title: title.trim(),
        slug: cleanSlug,
        tagline: (tagline || '').trim(),
        buttonText: (buttonText || 'Explore →').trim(),
        linkUrl: (linkUrl || `/categories?filter=${cleanSlug}`).trim(),
        image: image.trim(),
        mobileImage: mobileImage ? mobileImage.trim() : null,
        bannerImage: bannerImage && typeof bannerImage === 'string' && bannerImage.trim() ? bannerImage.trim() : null,
        bannerMobileImage: bannerMobileImage && typeof bannerMobileImage === 'string' && bannerMobileImage.trim() ? bannerMobileImage.trim() : null,
        bgGradient: (bgGradient || 'linear-gradient(135deg, #F59E0B 0%, #D97706 50%, #B45309 100%)').trim(),
        sort: Number(sort) || 0,
        isActive: isActive !== undefined ? Boolean(isActive) : true,
      },
    });

    // Assign categories if provided
    if (Array.isArray(categoryIds) && categoryIds.length > 0) {
      for (const catId of categoryIds) {
        const cat = await prisma.category.findUnique({ where: { id: catId } });
        if (cat) {
          const currentGroups = (cat.group || '')
            .split(',')
            .map((g) => g.trim())
            .filter((g) => g && g !== 'general');
          if (!currentGroups.includes(cleanSlug)) {
            currentGroups.push(cleanSlug);
          }
          await prisma.category.update({
            where: { id: catId },
            data: { group: currentGroups.join(',') || cleanSlug },
          });
        }
      }
    }

    try {
      revalidatePath('/', 'page');
      revalidatePath('/dev', 'page');
      revalidatePath('/api/special-categories');
      revalidatePath('/api/categories');
    } catch {}

    return NextResponse.json({ success: true, specialCategory });
  } catch (err: unknown) {
    console.error('[Dev SpecialCategories POST Error]:', err);
    const msg = err instanceof Error ? err.message : 'Failed to create special category';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const founder = await getFounderFromRequest(req);
    if (!founder) {
      return NextResponse.json({ error: 'Unauthorized: Master founder privileges required' }, { status: 401 });
    }

    const body = await req.json();
    const { id, title, slug, tagline, buttonText, linkUrl, image, mobileImage, bannerImage, bannerMobileImage, bgGradient, sort, isActive, categoryIds } = body;

    if (!id) {
      return NextResponse.json({ error: 'Special Category ID is required' }, { status: 400 });
    }

    const existing = await prisma.specialCategory.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Special category not found' }, { status: 404 });
    }

    const cleanSlug = slug
      ? slug
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)+/g, '')
      : undefined;

    const effectiveSlug = cleanSlug || existing.slug;

    const specialCategory = await prisma.specialCategory.update({
      where: { id },
      data: {
        ...(title !== undefined ? { title: title.trim() } : {}),
        ...(cleanSlug !== undefined ? { slug: cleanSlug } : {}),
        ...(tagline !== undefined ? { tagline: tagline.trim() } : {}),
        ...(buttonText !== undefined ? { buttonText: buttonText.trim() } : {}),
        ...(linkUrl !== undefined ? { linkUrl: linkUrl.trim() } : {}),
        ...(image !== undefined ? { image: image.trim() } : {}),
        ...(mobileImage !== undefined ? { mobileImage: mobileImage ? mobileImage.trim() : null } : {}),
        ...(bannerImage !== undefined ? { bannerImage: bannerImage ? String(bannerImage).trim() : null } : {}),
        ...(bannerMobileImage !== undefined ? { bannerMobileImage: bannerMobileImage ? String(bannerMobileImage).trim() : null } : {}),
        ...(bgGradient !== undefined ? { bgGradient: bgGradient.trim() } : {}),
        ...(sort !== undefined ? { sort: Number(sort) || 0 } : {}),
        ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
      },
    });

    // Handle Category Linkage if categoryIds is provided
    if (Array.isArray(categoryIds)) {
      // 1. Remove this special category slug from categories that were unselected
      const oldAssigned = await prisma.category.findMany({
        where: {
          OR: [
            { group: { contains: existing.slug } },
            { group: { contains: effectiveSlug } },
          ],
        },
      });

      for (const cat of oldAssigned) {
        if (!categoryIds.includes(cat.id)) {
          const remaining = (cat.group || '')
            .split(',')
            .map((g) => g.trim())
            .filter((g) => g && g !== existing.slug && g !== effectiveSlug);
          await prisma.category.update({
            where: { id: cat.id },
            data: { group: remaining.length > 0 ? remaining.join(',') : 'general' },
          });
        }
      }

      // 2. Add effectiveSlug to all selected categories
      for (const catId of categoryIds) {
        const cat = await prisma.category.findUnique({ where: { id: catId } });
        if (cat) {
          const currentGroups = (cat.group || '')
            .split(',')
            .map((g) => g.trim())
            .filter((g) => g && g !== 'general');
          if (!currentGroups.includes(effectiveSlug)) {
            currentGroups.push(effectiveSlug);
          }
          await prisma.category.update({
            where: { id: catId },
            data: { group: currentGroups.join(',') || effectiveSlug },
          });
        }
      }
    }

    try {
      revalidatePath('/', 'page');
      revalidatePath('/dev', 'page');
      revalidatePath('/api/special-categories');
      revalidatePath('/api/categories');
    } catch {}

    return NextResponse.json({ success: true, specialCategory });
  } catch (err: unknown) {
    console.error('[Dev SpecialCategories PUT Error]:', err);
    const msg = err instanceof Error ? err.message : 'Failed to update special category';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const founder = await getFounderFromRequest(req);
    if (!founder) {
      return NextResponse.json({ error: 'Unauthorized: Master founder privileges required' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Special Category ID is required' }, { status: 400 });
    }

    const existing = await prisma.specialCategory.findUnique({ where: { id } });
    if (existing) {
      // Detach all categories that were assigned to this special category
      const assigned = await prisma.category.findMany({
        where: { group: { contains: existing.slug } },
      });

      for (const cat of assigned) {
        const remaining = (cat.group || '')
          .split(',')
          .map((g) => g.trim())
          .filter((g) => g && g !== existing.slug);
        await prisma.category.update({
          where: { id: cat.id },
          data: { group: remaining.length > 0 ? remaining.join(',') : 'general' },
        });
      }

      await prisma.specialCategory.delete({
        where: { id },
      });
    }

    try {
      revalidatePath('/', 'page');
      revalidatePath('/dev', 'page');
      revalidatePath('/api/special-categories');
      revalidatePath('/api/categories');
    } catch {}

    return NextResponse.json({ success: true, message: 'Special category deleted successfully' });
  } catch (err: unknown) {
    console.error('[Dev SpecialCategories DELETE Error]:', err);
    const msg = err instanceof Error ? err.message : 'Failed to delete special category';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
