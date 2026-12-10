'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

interface ReferralLinkLandingProps {
  code: string;
  referrerName: string | null;
}

export function ReferralLinkLanding({ code, referrerName }: ReferralLinkLandingProps) {
  const router = useRouter();
  const [existingSessionUser, setExistingSessionUser] = useState<{ name: string; email?: string; referralCode?: string | null } | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      if (code) {
        localStorage.setItem('visasra_pending_ref', code);
        if (referrerName) {
          localStorage.setItem('visasra_pending_ref_meta', JSON.stringify({ code, referrerName }));
        } else {
          localStorage.removeItem('visasra_pending_ref_meta');
        }
        document.cookie = `visasra_ref=${encodeURIComponent(code)}; Path=/; Max-Age=${30 * 24 * 60 * 60}; SameSite=Lax`;
      }

      const rawSession = localStorage.getItem('visasra_customer_session_v1');
      const token = localStorage.getItem('visasra_token');
      if (rawSession && token && token.trim()) {
        const parsed = JSON.parse(rawSession);
        if (parsed && (parsed.id || parsed.email)) {
          setExistingSessionUser(parsed);
          setReady(true);
          return;
        }
      }
    } catch { }

    const target = code ? `/?ref=${encodeURIComponent(code)}` : '/';
    router.replace(target);
  }, [code, router]);

  const handleStartFreshAuth = () => {
    try {
      localStorage.removeItem('visasra_customer_session_v1');
      localStorage.removeItem('visasra_token');
      localStorage.removeItem('visasra_customer_cart_guest');
      localStorage.removeItem('visasra_customer_cart_dirty_guest');
      if (code) {
        localStorage.setItem('visasra_pending_ref', code);
        if (referrerName) {
          localStorage.setItem('visasra_pending_ref_meta', JSON.stringify({ code, referrerName }));
        } else {
          localStorage.removeItem('visasra_pending_ref_meta');
        }
        document.cookie = `visasra_ref=${encodeURIComponent(code)}; Path=/; Max-Age=${30 * 24 * 60 * 60}; SameSite=Lax`;
      }
    } catch { }
    router.replace(code ? `/?ref=${encodeURIComponent(code)}` : '/');
  };

  const handleContinueExisting = () => {
    try {
      if (existingSessionUser?.referralCode && existingSessionUser.referralCode === code) {
        localStorage.removeItem('visasra_pending_ref');
        document.cookie = 'visasra_ref=; Path=/; Max-Age=0; SameSite=Lax';
      }
    } catch { }
    router.replace('/');
  };

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'linear-gradient(160deg, #061A36 0%, #0C2E5E 55%, #124080 100%)',
        color: '#FFFFFF',
        textAlign: 'center',
        fontFamily: 'var(--font-ui, system-ui, sans-serif)',
      }}
    >
      <img
        src="/images/logo/visasra-logo.png"
        alt="Visasra"
        style={{ width: 64, height: 64, objectFit: 'contain', marginBottom: 16 }}
      />
      <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 1.5, textTransform: 'uppercase', color: '#7DD3FC', marginBottom: 8 }}>
        Visasra Personal Shopping
      </div>
      <h1 style={{ margin: '0 0 8px', fontSize: 24, fontWeight: 800, fontFamily: 'var(--font-bodoni, serif)' }}>
        {referrerName ? `${referrerName} invited you to Visasra` : "You're invited to Visasra"}
      </h1>

      {!ready || !existingSessionUser ? (
        <p style={{ margin: 0, fontSize: 14, color: 'rgba(255,255,255,0.78)' }}>
          Opening sign up &amp; login with invite code <strong style={{ color: '#FFFFFF' }}>{code}</strong>...
        </p>
      ) : (
        <div
          style={{
            marginTop: 18,
            width: '100%',
            maxWidth: 400,
            background: 'rgba(255, 255, 255, 0.09)',
            border: '1px solid rgba(255, 255, 255, 0.18)',
            borderRadius: 18,
            padding: '20px 18px',
            backdropFilter: 'blur(8px)',
          }}
        >
          <p style={{ margin: '0 0 14px', fontSize: 13.5, color: 'rgba(255,255,255,0.9)', lineHeight: 1.5 }}>
            {existingSessionUser.referralCode === code
              ? `This is your own referral link (${code}). Sign out to test onboarding as a new customer.`
              : `This browser is already signed in as ${existingSessionUser.name || existingSessionUser.email}.`}
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button
              type="button"
              onClick={handleStartFreshAuth}
              style={{
                width: '100%',
                padding: '12px 16px',
                borderRadius: 12,
                border: 'none',
                background: '#FFFFFF',
                color: '#092347',
                fontSize: 14,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              Sign Up / Sign In with New Account
            </button>
            <button
              type="button"
              onClick={handleContinueExisting}
              style={{
                width: '100%',
                padding: '11px 16px',
                borderRadius: 12,
                border: '1px solid rgba(255, 255, 255, 0.35)',
                background: 'transparent',
                color: '#FFFFFF',
                fontSize: 13.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Continue as {existingSessionUser.name || existingSessionUser.email}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
