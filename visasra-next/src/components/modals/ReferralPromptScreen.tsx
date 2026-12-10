'use client';

import React, { useEffect, useState } from 'react';
import type { User } from '@/types/customer';

interface ReferralPromptScreenProps {
  user: User;
  initialCode?: string;
  initialReferrerName?: string;
  authHeaders: Record<string, string>;
  onComplete: (updatedUser?: User, appliedMessage?: string) => void;
  onSyncSuccess?: (data: { referredByUserId?: string; referralCodeUsed?: string; referrerName?: string }) => void;
  onSyncFailed?: (errorMsg: string) => void;
  onSwitchAccount?: () => void;
  showToast?: (msg: string) => void;
}

export function ReferralPromptScreen({
  user,
  initialCode = '',
  initialReferrerName = '',
  authHeaders,
  onComplete,
  onSyncSuccess,
  onSyncFailed,
  onSwitchAccount,
  showToast,
}: ReferralPromptScreenProps) {
  const normalizedInitialCode = initialCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
  const hasPreVerifiedInitial =
    Boolean(normalizedInitialCode) &&
    Boolean(initialReferrerName) &&
    normalizedInitialCode !== (user.referralCode || '').toUpperCase();

  const [codeInput, setCodeInput] = useState(normalizedInitialCode);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState<{
    valid: boolean;
    code?: string;
    referrerName?: string;
    error?: string;
  } | null>(
    hasPreVerifiedInitial
      ? { valid: true, code: normalizedInitialCode, referrerName: initialReferrerName }
      : null
  );
  const [submitting, setSubmitting] = useState(false);

  // Fast lookup with zero delay for pre-verified invite links and instant self-check
  useEffect(() => {
    const clean = codeInput.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (!clean) {
      setLookupResult(null);
      setLookupLoading(false);
      return;
    }

    if (user.referralCode && clean === user.referralCode.toUpperCase()) {
      setLookupResult({ valid: false, error: 'You cannot use your own referral code' });
      setLookupLoading(false);
      return;
    }

    if (clean === normalizedInitialCode && initialReferrerName) {
      setLookupResult({ valid: true, code: clean, referrerName: initialReferrerName });
      setLookupLoading(false);
      return;
    }

    if (clean.length < 4) {
      setLookupResult(null);
      setLookupLoading(false);
      return;
    }

    let cancelled = false;
    setLookupLoading(true);
    const delayMs = clean === normalizedInitialCode ? 0 : 120;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/referrals/lookup?code=${encodeURIComponent(clean)}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (!cancelled) {
          setLookupResult(data);
        }
      } catch {
        if (!cancelled) {
          setLookupResult({ valid: false, error: 'Unable to verify referral code right now' });
        }
      } finally {
        if (!cancelled) {
          setLookupLoading(false);
        }
      }
    }, delayMs);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [codeInput, normalizedInitialCode, initialReferrerName, user.referralCode]);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = codeInput.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (!clean) {
      showToast?.('Enter a referral code or tap Skip at top right');
      return;
    }
    if (lookupResult && !lookupResult.valid) {
      showToast?.(lookupResult.error || 'Please enter a valid referral code');
      return;
    }

    // If referrer is already verified on screen, enter app immediately in 0ms and persist cleanly in background
    if (lookupResult?.valid) {
      const confirmedName = lookupResult.referrerName || initialReferrerName;
      const confirmedCode = lookupResult.code || clean;
      onComplete(
        {
          ...user,
          referralCodeUsed: confirmedCode,
          referralPromptCompleted: true,
        },
        confirmedName ? `Referral linked! Shared by ${confirmedName}` : 'Referral code applied'
      );

      fetch('/api/referrals', {
        method: 'POST',
        keepalive: true,
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ action: 'apply', code: confirmedCode }),
      })
        .then(async (res) => {
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.success) {
            onSyncFailed?.(data.error || 'Could not apply referral code');
          } else {
            onSyncSuccess?.(data);
          }
        })
        .catch(() => { });
      return;
    }

    // Fallback when user submitted before lookup finished
    setSubmitting(true);
    try {
      const res = await fetch('/api/referrals', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ action: 'apply', code: clean }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast?.(data.error || 'Could not apply referral code');
        return;
      }
      onComplete(
        {
          ...user,
          referredByUserId: data.referredByUserId || user.referredByUserId,
          referralCodeUsed: data.referralCodeUsed || clean,
          referralPromptCompleted: true,
        },
        data.referrerName ? `Referral linked! Shared by ${data.referrerName}` : 'Referral code applied'
      );
    } catch {
      showToast?.('Network error verifying referral code');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkip = () => {
    if (submitting) return;
    onComplete({ ...user, referralPromptCompleted: true });
    fetch('/api/referrals', {
      method: 'POST',
      keepalive: true,
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ action: 'skip' }),
    }).catch(() => { });
  };

  const referrerInitial = (lookupResult?.referrerName || 'V').trim().charAt(0).toUpperCase();

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'linear-gradient(180deg, #F4F8FF 0%, #EAF2FE 100%)',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        padding: '20px 18px 36px',
        boxSizing: 'border-box',
      }}
    >
      {/* Top-Right Skip Bar */}
      <div
        style={{
          width: '100%',
          maxWidth: 480,
          margin: '0 auto 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <img
            src="/images/logo/visasra-logo.png"
            alt="Visasra"
            style={{ width: 28, height: 28, objectFit: 'contain' }}
          />
          <span
            style={{
              fontFamily: 'var(--font-bodoni, serif)',
              fontWeight: 700,
              fontSize: 17,
              color: '#092347',
              letterSpacing: 0.4,
            }}
          >
            VISASRA
          </span>
        </div>

        <button
          type="button"
          onClick={handleSkip}
          disabled={submitting}
          style={{
            background: '#FFFFFF',
            border: '1.5px solid #CBD5E1',
            color: '#334155',
            borderRadius: 999,
            padding: '7px 16px',
            fontSize: 13,
            fontWeight: 700,
            cursor: submitting ? 'not-allowed' : 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            boxShadow: '0 2px 6px rgba(15, 23, 42, 0.05)',
          }}
        >
          Skip
          <span aria-hidden="true">→</span>
        </button>
      </div>

      {/* Main Card */}
      <div
        style={{
          width: '100%',
          maxWidth: 460,
          margin: 'auto',
          background: '#FFFFFF',
          borderRadius: 24,
          border: '1.5px solid #DCE7F7',
          boxShadow: '0 20px 44px rgba(11, 35, 71, 0.08)',
          padding: '28px 24px',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 10px',
            borderRadius: 999,
            background: '#EFF6FF',
            color: '#1D4ED8',
            fontSize: 11.5,
            fontWeight: 800,
            marginBottom: 12,
          }}
        >
          Welcome{user.name ? `, ${user.name.split(' ')[0]}` : ''}
        </div>

        <h1
          style={{
            margin: '0 0 8px',
            fontSize: 25,
            fontWeight: 700,
            color: '#092347',
            fontFamily: 'var(--font-bodoni, serif)',
            lineHeight: 1.2,
          }}
        >
          Add a referral code
        </h1>

        <p style={{ margin: '0 0 20px', fontSize: 13.5, color: '#64748B', lineHeight: 1.5 }}>
          If a friend shared their Visasra invite code or link with you, confirm it below before entering the app.
        </p>

        <form onSubmit={handleApply} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label
              htmlFor="referral-code-input"
              style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#334155', marginBottom: 6 }}
            >
              Referral Code
            </label>
            <input
              id="referral-code-input"
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24))}
              placeholder="e.g. VIS-HARE42"
              autoComplete="off"
              style={{
                width: '100%',
                padding: '13px 14px',
                borderRadius: 12,
                border: `1.5px solid ${
                  lookupResult?.valid
                    ? '#10B981'
                    : lookupResult && !lookupResult.valid
                      ? '#EF4444'
                      : '#CBD5E1'
                }`,
                fontSize: 15,
                fontWeight: 700,
                letterSpacing: 1,
                color: '#092347',
                background: '#F8FAFC',
                boxSizing: 'border-box',
                outline: 'none',
              }}
            />
          </div>

          {/* Live "Who shared this code" preview */}
          {lookupLoading && (
            <div style={{ fontSize: 12.5, color: '#64748B', fontWeight: 600 }}>
              Checking who shared this code...
            </div>
          )}

          {!lookupLoading && lookupResult?.valid && lookupResult.referrerName && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '12px 14px',
                borderRadius: 14,
                background: '#ECFDF5',
                border: '1px solid #A7F3D0',
              }}
            >
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: '50%',
                  background: '#059669',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  fontSize: 15,
                  flexShrink: 0,
                }}
              >
                {referrerInitial}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: '#047857', textTransform: 'uppercase', letterSpacing: 0.4 }}>
                  Shared by
                </div>
                <div style={{ fontSize: 14.5, fontWeight: 800, color: '#064E3B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {lookupResult.referrerName}
                </div>
              </div>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: '#047857',
                  background: '#D1FAE5',
                  padding: '4px 9px',
                  borderRadius: 999,
                }}
              >
                Verified ✓
              </span>
            </div>
          )}

          {!lookupLoading && lookupResult && !lookupResult.valid && lookupResult.error && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: '#FEF2F2',
                border: '1px solid #FECACA',
                color: '#B91C1C',
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              {lookupResult.error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || lookupLoading || !codeInput.trim() || Boolean(lookupResult && !lookupResult.valid)}
            style={{
              marginTop: 6,
              width: '100%',
              padding: '14px 18px',
              borderRadius: 12,
              border: 'none',
              background:
                submitting || !codeInput.trim() || (lookupResult && !lookupResult.valid)
                  ? '#94A3B8'
                  : 'linear-gradient(135deg, #092347 0%, #124891 100%)',
              color: '#FFFFFF',
              fontSize: 14.5,
              fontWeight: 700,
              cursor:
                submitting || !codeInput.trim() || (lookupResult && !lookupResult.valid)
                  ? 'not-allowed'
                  : 'pointer',
              boxShadow: '0 8px 20px rgba(9, 35, 71, 0.2)',
            }}
          >
            {submitting ? 'Confirming...' : 'Apply & Continue'}
          </button>

          <div style={{ textAlign: 'center', fontSize: 12, color: '#64748B', marginTop: 2 }}>
            Don&apos;t have a code? Tap <strong>Skip</strong> at the top right.
          </div>
          {onSwitchAccount && (
            <div style={{ textAlign: 'center', marginTop: 4 }}>
              <button
                type="button"
                onClick={onSwitchAccount}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: '#475569',
                  fontSize: 12,
                  fontWeight: 600,
                  textDecoration: 'underline',
                  cursor: 'pointer',
                }}
              >
                Signed in as {user.email} · Switch account
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
