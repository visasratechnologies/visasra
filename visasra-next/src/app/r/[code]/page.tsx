import type { Metadata } from 'next';
import { prisma } from '@/lib/prisma';
import { normalizeReferralCode, formatReferrerDisplayName } from '@/lib/referral';
import { ReferralLinkLanding } from '@/components/referral/ReferralLinkLanding';

export const dynamic = 'force-dynamic';

interface ReferralPageProps {
  params: Promise<{ code: string }>;
}

async function resolveReferrer(rawCode: string) {
  const cleanCode = normalizeReferralCode(rawCode);
  if (!cleanCode) return { cleanCode: '', referrerName: null };

  try {
    const user = await prisma.user.findUnique({
      where: { referralCode: cleanCode },
      select: { name: true, referralCode: true },
    });
    return {
      cleanCode: user?.referralCode || cleanCode,
      referrerName: user ? formatReferrerDisplayName(user.name) : null,
    };
  } catch {
    return { cleanCode, referrerName: null };
  }
}

export async function generateMetadata({ params }: ReferralPageProps): Promise<Metadata> {
  const { code } = await params;
  const { cleanCode, referrerName } = await resolveReferrer(code);
  const title = referrerName
    ? `${referrerName} invited you to Visasra`
    : "You're invited to Visasra";
  const description = cleanCode
    ? `Join Visasra with invite code ${cleanCode} for live personal shopping across India.`
    : 'Shop directly from Indian stores with a dedicated live personal shopper.';

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'website',
    },
    twitter: {
      card: 'summary',
      title,
      description,
    },
  };
}

export default async function ReferralInvitePage({ params }: ReferralPageProps) {
  const { code } = await params;
  const { cleanCode, referrerName } = await resolveReferrer(code);

  return <ReferralLinkLanding code={cleanCode} referrerName={referrerName} />;
}
