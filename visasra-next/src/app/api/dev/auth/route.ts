import { NextResponse } from 'next/server';
import { createAndStoreOtp, verifyStoredOtp } from '@/lib/otp';
import { signFounderToken, getFounderFromRequest, FOUNDER_WHITELIST } from '@/lib/jwt';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { action, email, otp } = body;

    if (!email || !email.trim()) {
      return NextResponse.json({ error: 'Please enter your registered founder email address' }, { status: 400 });
    }

    const cleanEmail = email.toLowerCase().trim();

    // Verify against founder whitelist
    const isWhitelisted = FOUNDER_WHITELIST.map(e => e.toLowerCase()).includes(cleanEmail);
    if (!isWhitelisted) {
      return NextResponse.json(
        { error: 'Unauthorized: This portal is strictly restricted to authorized Visasra founders.' },
        { status: 403 }
      );
    }

    // Step 1: Send 6-Digit OTP to Founder Email
    if (action === 'send_otp') {
      const result = await createAndStoreOtp(cleanEmail, 'founder_dev');
      return NextResponse.json({
        success: true,
        message: result.message || `Founder access code sent to ${cleanEmail}. Please check your email.`,
      });
    }

    // Step 2: Verify OTP and Issue Founder Master Session
    if (action === 'verify_otp') {
      if (!otp || !otp.trim()) {
        return NextResponse.json({ error: 'Please enter the 6-digit access code' }, { status: 400 });
      }

      const verifyCheck = await verifyStoredOtp(cleanEmail, otp.trim(), 'founder_dev');
      if (!verifyCheck.valid) {
        return NextResponse.json({ error: verifyCheck.error || 'Invalid or expired access code' }, { status: 400 });
      }

      // Generate Cryptographic Founder Token (30 Days)
      const token = signFounderToken({
        email: cleanEmail,
        role: 'founder_master',
      });

      const response = NextResponse.json({
        success: true,
        message: 'Master authentication successful. Welcome to Visasra Dev Studio.',
        token,
        email: cleanEmail,
      });

      // Set HttpOnly secure cookie as backup
      response.cookies.set('visasra_dev_founder_token', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 30 * 24 * 60 * 60,
      });

      return response;
    }

    return NextResponse.json({ error: 'Invalid action requested' }, { status: 400 });
  } catch (err: unknown) {
    console.error('[Dev Auth API Error]:', err);
    const msg = err instanceof Error ? err.message : 'Authentication failed';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const founder = await getFounderFromRequest(req);
  if (!founder) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({
    authenticated: true,
    email: founder.email,
    role: founder.role,
  });
}
