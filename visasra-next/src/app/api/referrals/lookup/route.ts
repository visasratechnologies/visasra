import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { normalizeReferralCode, formatReferrerDisplayName } from '@/lib/referral';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

/**
 * Fast single-query referral code lookup returning only the referrer's display name (no PII).
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const cleanCode = normalizeReferralCode(searchParams.get('code'));

    if (!cleanCode || cleanCode.length < 4) {
      return NextResponse.json(
        { valid: false, error: 'Please enter a valid referral code' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const referrer = await prisma.user.findUnique({
      where: { referralCode: cleanCode },
      select: {
        name: true,
        referralCode: true,
      },
    });

    if (!referrer) {
      return NextResponse.json(
        { valid: false, error: 'Referral code not found. Double-check the code or tap Skip.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        valid: true,
        code: referrer.referralCode,
        referrerName: formatReferrerDisplayName(referrer.name),
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to verify referral code';
    return NextResponse.json({ valid: false, error: message }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
