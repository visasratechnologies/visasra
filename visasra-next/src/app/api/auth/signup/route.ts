import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { createAndStoreOtp, verifyStoredOtp } from '@/lib/otp';
import { createSession } from '@/lib/session';
import { getClientUserWithReferral, generateCandidateReferralCode, applyReferralCodeForUser } from '@/lib/referral';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { action, name, email, password, phone, location, otp, referralCode } = body;

    if (!email || !email.trim()) {
      return NextResponse.json({ error: 'Please enter your Gmail / Email ID' }, { status: 400 });
    }

    const cleanEmail = email.toLowerCase().trim();

    // Check if account already exists
    const existing = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    // Step 1: Generate & Store OTP in PostgreSQL, and dispatch via Resend
    if (action === 'send_otp') {
      if (!name || !name.trim()) {
        return NextResponse.json({ error: 'Please enter your name' }, { status: 400 });
      }
      if (!phone || !phone.trim()) {
        return NextResponse.json({ error: 'Please enter your mobile number' }, { status: 400 });
      }
      const rawDigits = phone.replace(/\D/g, '');
      if (rawDigits.length < 8 || rawDigits.length > 15) {
        return NextResponse.json({ error: 'Please enter a valid mobile number with country dial code (8 to 15 digits)' }, { status: 400 });
      }
      if (!location || !location.trim()) {
        return NextResponse.json({ error: 'Please enter your location' }, { status: 400 });
      }
      if (!password || password.length < 6) {
        return NextResponse.json({ error: 'Password must be at least 6 characters' }, { status: 400 });
      }

      // If user exists, create login OTP; otherwise create signup OTP
      const otpType = existing ? 'login' : 'signup';
      const otpResult = await createAndStoreOtp(cleanEmail, otpType);

      return NextResponse.json({
        success: true,
        isExistingUser: Boolean(existing),
        message: existing
          ? `Welcome back! Verification code sent to your email.`
          : otpResult.message || `Verification code sent to ${cleanEmail}. Please check your email.`,
      });
    }

    // Step 2: Verify OTP directly against PostgreSQL and create or log in user
    if (!otp) {
      return NextResponse.json({ error: 'Verification OTP is required to verify your email' }, { status: 400 });
    }

    if (existing) {
      // User exists: verify OTP and log them right in
      let verifyCheck = await verifyStoredOtp(cleanEmail, otp, 'login');
      if (!verifyCheck.valid) {
        verifyCheck = await verifyStoredOtp(cleanEmail, otp, 'signup');
      }
      if (!verifyCheck.valid) {
        return NextResponse.json({ error: verifyCheck.error || 'Invalid verification code' }, { status: 400 });
      }

      // Update phone and location if supplied
      const updatedUser = await prisma.user.update({
        where: { id: existing.id },
        data: {
          phone: phone ? phone.trim() : existing.phone,
          location: location ? location.trim() : existing.location,
          lastLoginAt: new Date(),
        },
      });

      let appliedReferral: { referrerName?: string; referralCodeUsed?: string } | null = null;
      if (typeof referralCode === 'string' && referralCode.trim()) {
        const refRes = await applyReferralCodeForUser(updatedUser.id, referralCode).catch(() => null);
        if (refRes?.ok) {
          appliedReferral = { referrerName: refRes.referrerName, referralCodeUsed: refRes.referralCodeUsed };
        }
      }

      // Record authoritative session in PostgreSQL
      const [session, clientUser] = await Promise.all([
        createSession(updatedUser.id, req),
        getClientUserWithReferral(updatedUser.id),
      ]);

      return NextResponse.json({
        success: true,
        isExistingUser: true,
        user: clientUser || {
          id: updatedUser.id,
          name: updatedUser.name,
          email: updatedUser.email,
          phone: updatedUser.phone,
          location: updatedUser.location || location || 'Global',
          avatar: updatedUser.avatar,
          walletBalance: Number(updatedUser.walletBalance) || 0,
          lastLoginAt: updatedUser.lastLoginAt,
        },
        token: session.token,
        appliedReferral,
      });
    }

    // New User: verify signup OTP
    const verifyCheck = await verifyStoredOtp(cleanEmail, otp, 'signup');
    if (!verifyCheck.valid) {
      return NextResponse.json({ error: verifyCheck.error || 'Invalid verification code' }, { status: 400 });
    }

    if (!name || !password) {
      return NextResponse.json({ error: 'Missing registration details' }, { status: 400 });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newId = crypto.randomUUID();
    const user = await prisma.user.create({
      data: {
        id: newId,
        name: name.trim(),
        email: cleanEmail,
        password: hashedPassword,
        phone: phone ? phone.trim() : null,
        location: location ? location.trim() : null,
        walletBalance: 0,
        referralCode: generateCandidateReferralCode(name.trim(), newId),
        lastLoginAt: new Date(),
      },
    });

    let appliedReferral: { referrerName?: string; referralCodeUsed?: string } | null = null;
    if (typeof referralCode === 'string' && referralCode.trim()) {
      const refRes = await applyReferralCodeForUser(user.id, referralCode).catch(() => null);
      if (refRes?.ok) {
        appliedReferral = { referrerName: refRes.referrerName, referralCodeUsed: refRes.referralCodeUsed };
      }
    }

    // Record authoritative session in PostgreSQL and initialize Cart
    const [session, clientUser] = await Promise.all([
      createSession(user.id, req),
      getClientUserWithReferral(user.id),
    ]);

    return NextResponse.json({
      success: true,
      user: clientUser || {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        location: user.location || location || 'Global',
        avatar: user.avatar,
        walletBalance: Number(user.walletBalance) || 0,
        lastLoginAt: user.lastLoginAt,
      },
      token: session.token,
      appliedReferral,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Registration failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

