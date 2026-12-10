import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromRequest } from '@/lib/session';
import {
  ensureUserReferralCode,
  getClientUserWithReferral,
  normalizeReferralCode,
  normalizePhoneDigits,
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
      const updatedUser = await getClientUserWithReferral(authUser.id);
      return NextResponse.json(
        { success: true, skipped: true, user: updatedUser },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (action !== 'apply') {
      return NextResponse.json({ error: 'Unsupported action' }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const cleanCode = normalizeReferralCode(body.code);
    if (!cleanCode || cleanCode.length < 4) {
      return NextResponse.json(
        { error: 'Please enter a valid referral code or tap Skip' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const [callerState, referrer] = await Promise.all([
      prisma.user.findUnique({
        where: { id: authUser.id },
        select: {
          id: true,
          email: true,
          phone: true,
          referredByUserId: true,
          _count: { select: { orders: true } },
        },
      }),
      prisma.user.findUnique({
        where: { referralCode: cleanCode },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          referralCode: true,
          referredByUserId: true,
        },
      }),
    ]);

    if (!callerState) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404, headers: NO_STORE_HEADERS });
    }

    if (callerState.referredByUserId) {
      return NextResponse.json(
        { error: 'A referral code has already been applied to your account' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (callerState._count.orders > 0) {
      return NextResponse.json(
        { error: 'Referral codes can only be added before placing your first order' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (!referrer || !referrer.referralCode) {
      return NextResponse.json(
        { error: 'Referral code not found. Please check the code or tap Skip.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const callerPhone = normalizePhoneDigits(callerState.phone);
    const refPhone = normalizePhoneDigits(referrer.phone);
    const isSelf =
      callerState.id === referrer.id ||
      callerState.email.toLowerCase() === referrer.email.toLowerCase() ||
      (Boolean(callerPhone) && callerPhone === refPhone);

    if (isSelf) {
      return NextResponse.json(
        { error: 'You cannot use your own referral code' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (referrer.referredByUserId === callerState.id) {
      return NextResponse.json(
        { error: 'Mutual circular referrals are not permitted' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const updateResult = await prisma.user.updateMany({
      where: {
        id: callerState.id,
        referredByUserId: null,
      },
      data: {
        referredByUserId: referrer.id,
        referralCodeUsed: referrer.referralCode,
        referredAt: new Date(),
        referralPromptCompleted: true,
      },
    });

    if (updateResult.count === 0) {
      return NextResponse.json(
        { error: 'A referral code has already been applied to your account' },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }

    const updatedUser = await getClientUserWithReferral(callerState.id);
    return NextResponse.json(
      {
        success: true,
        referrerName: formatReferrerDisplayName(referrer.name),
        referralCodeUsed: referrer.referralCode,
        user: updatedUser,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to apply referral code';
    return NextResponse.json({ error: message }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
