'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

interface ReferralLinkLandingProps {
  code: string;
  referrerName: string | null;
}

export function ReferralLinkLanding({ code, referrerName }: ReferralLinkLandingProps) {
  const router = useRouter();

  useEffect(() => {
    try {
      if (code) {
        localStorage.setItem('visasra_pending_ref', code);
        document.cookie = `visasra_ref=${encodeURIComponent(code)}; Path=/; Max-Age=${30 * 24 * 60 * 60}; SameSite=Lax`;
      }
    } catch { }

    const target = code ? `/?ref=${encodeURIComponent(code)}` : '/';
    router.replace(target);
  }, [code, router]);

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
      <p style={{ margin: 0, fontSize: 14, color: 'rgba(255,255,255,0.78)' }}>
        Opening Visasra with your invite code <strong style={{ color: '#FFFFFF' }}>{code}</strong>...
      </p>
    </main>
  );
}
