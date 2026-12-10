import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromRequest } from '@/lib/session';
import {
  ensureUserReferralCode,
  applyReferralCodeForUser,
  formatReferrerDisplayName,
} from '@/lib/referral';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

/**
 * Fetches authenticated user's own referral code, invitee list, and referrer details (no financial figures).
 */
export async function GET(req: Request) {
  try {
    const authUser = await getUserFromRequest(req);
    if (!authUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const [currentUser, invitedFriends] = await Promise.all([
      prisma.user.findUnique({
        where: { id: authUser.id },
        select: {
          name: true,
          referralCode: true,
          referredByUserId: true,
          referralCodeUsed: true,
          referralPromptCompleted: true,
          referredAt: true,
          referredByUser: {
            select: {
              name: true,
              referralCode: true,
            },
          },
          _count: {
            select: { orders: true },
          },
        },
      }),
      prisma.user.findMany({
        where: { referredByUserId: authUser.id },
        orderBy: { referredAt: 'desc' },
        select: {
          id: true,
          name: true,
          createdAt: true,
          referredAt: true,
          _count: {
            select: { orders: true },
          },
        },
      }),
    ]);

    const referralCode =
      currentUser?.referralCode ||
      (await ensureUserReferralCode(authUser.id, currentUser?.name || authUser.name));

    return NextResponse.json(
      {
        success: true,
        referralCode,
        referralPromptCompleted: Boolean(currentUser?.referralPromptCompleted),
        ordersCount: currentUser?._count.orders ?? 0,
        referredBy: currentUser?.referredByUserId
          ? {
              name: formatReferrerDisplayName(currentUser.referredByUser?.name),
              code: currentUser.referralCodeUsed || currentUser.referredByUser?.referralCode || '',
              referredAt: currentUser.referredAt,
            }
          : null,
        invitedCount: invitedFriends.length,
        invitedFriends: invitedFriends.map((f) => ({
          id: f.id,
          name: formatReferrerDisplayName(f.name),
          joinedAt: f.referredAt || f.createdAt,
          hasOrdered: f._count.orders > 0,
        })),
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load referral details';
    return NextResponse.json({ error: message }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

/**
 * Applies a referral code once OR records that the user skipped the one-time referral prompt.
 */
export async function POST(req: Request) {
  try {
    const authUser = await getUserFromRequest(req);
    if (!authUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const body = await req.json().catch(() => ({}));
    const action = typeof body.action === 'string' ? body.action : 'apply';

    if (action === 'skip') {
      await prisma.user.update({
        where: { id: authUser.id },
        data: { referralPromptCompleted: true },
      });
      return NextResponse.json(
        { success: true, skipped: true },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (action !== 'apply') {
      return NextResponse.json({ error: 'Unsupported action' }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const result = await applyReferralCodeForUser(authUser.id, body.code);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error || 'Could not apply referral code' },
        { status: result.status, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        success: true,
        referrerName: result.referrerName,
        referralCodeUsed: result.referralCodeUsed,
        referredByUserId: result.referredByUserId,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to apply referral code';
    return NextResponse.json({ error: message }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
