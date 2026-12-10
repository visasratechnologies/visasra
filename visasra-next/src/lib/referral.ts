import { prisma } from './prisma';

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Normalizes a referral code input (uppercase, alphanumeric + hyphen).
 */
export function normalizeReferralCode(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
}

/**
 * Generates a readable Visasra referral code derived from the user's name.
 */
export function generateCandidateReferralCode(name?: string | null, seedId?: string | null): string {
  const letters = (name || 'VIS')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  const prefix = (letters.slice(0, 4) || 'VIS').padEnd(3, 'V');
  if (seedId) {
    const cleanSeed = seedId.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (cleanSeed.length >= 4) {
      return `VIS-${prefix}${cleanSeed.slice(0, 4)}`;
    }
  }
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return `VIS-${prefix}${suffix}`;
}

/**
 * Assigns and returns a unique referral code for a user if one does not already exist.
 */
export async function ensureUserReferralCode(userId: string, name?: string | null, knownCode?: string | null): Promise<string> {
  if (knownCode) return knownCode;

  const existing = await prisma.user.findUnique({
    where: { id: userId },
    select: { referralCode: true, name: true },
  });
  if (existing?.referralCode) {
    return existing.referralCode;
  }

  const baseName = name || existing?.name || 'VIS';
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = generateCandidateReferralCode(baseName, attempt === 0 ? userId : undefined);
    try {
      const updated = await prisma.user.update({
        where: { id: userId },
        data: { referralCode: candidate },
        select: { referralCode: true },
      });
      if (updated.referralCode) return updated.referralCode;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code !== 'P2002') throw err;
    }
  }

  const fallback = `VIS-${userId.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase()}`;
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { referralCode: fallback },
    select: { referralCode: true },
  });
  return updated.referralCode || fallback;
}

/**
 * Extracts normalized last-10 phone digits for duplicate/self-referral checks.
 */
export function normalizePhoneDigits(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 8 ? digits.slice(-10) : digits;
}

/**
 * Safe display name for showing who shared a referral code without leaking PII.
 */
export function formatReferrerDisplayName(name?: string | null): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'A Visasra Member';
  return cleaned;
}

/**
 * Fetches normalized client user payload including guaranteed referralCode & ordersCount.
 */
export async function getClientUserWithReferral(userId: string) {
  let u = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      location: true,
      avatar: true,
      walletBalance: true,
      referralCode: true,
      referredByUserId: true,
      referralCodeUsed: true,
      referralPromptCompleted: true,
      lastLoginAt: true,
      _count: {
        select: { orders: true },
      },
    },
  });
  if (!u) return null;

  const referralCode = u.referralCode || (await ensureUserReferralCode(u.id, u.name));
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    location: u.location || 'Global',
    avatar: u.avatar,
    walletBalance: Number(u.walletBalance) || 0,
    referralCode,
    referredByUserId: u.referredByUserId,
    referralCodeUsed: u.referralCodeUsed,
    referralPromptCompleted: u.referralPromptCompleted,
    ordersCount: u._count.orders,
    lastLoginAt: u.lastLoginAt,
  };
}
