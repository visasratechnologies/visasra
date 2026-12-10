import React from 'react';
import type { ReferralSummary, User } from '@/types/customer';

interface ReferralsTabProps {
  user: User;
  referralData: ReferralSummary | null;
  onBack: () => void;
  onOpenReferralPrompt?: () => void;
  onRefreshReferrals?: () => void;
  showToast?: (msg: string) => void;
}

export const ReferralsTab: React.FC<ReferralsTabProps> = ({
  user,
  referralData,
  onBack,
  onOpenReferralPrompt,
  onRefreshReferrals,
  showToast,
}) => {
  const activeCode = referralData?.referralCode || user.referralCode || '';
  const shareUrl =
    typeof window !== 'undefined' && activeCode
      ? `${window.location.origin}/r/${activeCode}`
      : activeCode
        ? `https://www.visasra.com/r/${activeCode}`
        : '';

  const invitedFriends = referralData?.invitedFriends || [];
  const invitedCount = referralData?.invitedCount ?? invitedFriends.length;
  const ordersCount = referralData?.ordersCount ?? user.ordersCount ?? 0;
  const referredBy = referralData?.referredBy || null;

  const handleCopyText = async (value: string, label: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      showToast?.(`${label} copied`);
    } catch {
      showToast?.(`Copy ${label.toLowerCase()}: ${value}`);
    }
  };

  const handleShareInvite = async () => {
    if (!activeCode || !shareUrl) return;
    const shareText = `Join me on Visasra with my personal invite link (${activeCode}): ${shareUrl}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Join Visasra',
          text: `Shop directly from India with a live personal shopper. Use my invite code ${activeCode}:`,
          url: shareUrl,
        });
        return;
      } catch { }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <section className="screen active" data-screen="referrals">
      <button type="button" className="back-row" onClick={onBack} aria-label="Back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 6l-6 6 6 6" />
        </svg>
        Back
      </button>

      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <div className="page-title">Referral &amp; Invite Link</div>
          <div className="page-sub">
            One permanent referral code and share link linked to your Visasra account.
          </div>
        </div>
        {onRefreshReferrals && (
          <button
            type="button"
            onClick={onRefreshReferrals}
            style={{
              background: '#F1F5F9',
              border: '1px solid #CBD5E1',
              color: '#0F172A',
              borderRadius: 999,
              padding: '6px 12px',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            Refresh
          </button>
        )}
      </div>

      <div style={{ display: 'grid', gap: 16, marginTop: 18, maxWidth: 680 }}>
        {/* Primary Permanent Code & Link Card */}
        <div
          style={{
            background: '#FFFFFF',
            borderRadius: 18,
            border: '1.5px solid #DCE7F7',
            padding: '20px',
            boxShadow: '0 6px 20px rgba(9, 35, 71, 0.05)',
          }}
        >
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#64748B', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6 }}>
            Your Personal Referral Code
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              background: '#F8FAFC',
              border: '1.5px dashed #CBD5E1',
              borderRadius: 14,
              padding: '13px 16px',
              marginBottom: 14,
            }}
          >
            <div style={{ fontSize: 20, fontWeight: 800, color: '#092347', letterSpacing: 1.2, fontFamily: 'var(--font-ui, sans-serif)' }}>
              {activeCode || 'Loading...'}
            </div>
            <button
              type="button"
              disabled={!activeCode}
              onClick={() => handleCopyText(activeCode, 'Referral code')}
              style={{
                background: '#FFFFFF',
                border: '1.5px solid #CBD5E1',
                color: '#092347',
                borderRadius: 10,
                padding: '8px 14px',
                fontSize: 12.5,
                fontWeight: 700,
                cursor: activeCode ? 'pointer' : 'not-allowed',
              }}
            >
              Copy Code
            </button>
          </div>

          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#64748B', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6 }}>
            Your Invite Link
          </div>

          <div
            style={{
              background: '#F8FAFC',
              border: '1px solid #E2E8F0',
              borderRadius: 12,
              padding: '10px 14px',
              fontSize: 13,
              color: '#334155',
              fontWeight: 600,
              wordBreak: 'break-all',
              marginBottom: 14,
            }}
          >
            {shareUrl || 'Loading invite link...'}
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              disabled={!shareUrl}
              onClick={() => handleCopyText(shareUrl, 'Invite link')}
              style={{
                flex: 1,
                padding: '11px 14px',
                borderRadius: 12,
                border: '1.5px solid #CBD5E1',
                background: '#FFFFFF',
                color: '#092347',
                fontSize: 13.5,
                fontWeight: 700,
                cursor: shareUrl ? 'pointer' : 'not-allowed',
              }}
            >
              Copy Link
            </button>
            <button
              type="button"
              disabled={!shareUrl}
              onClick={handleShareInvite}
              style={{
                flex: 1,
                padding: '11px 14px',
                borderRadius: 12,
                border: 'none',
                background: 'linear-gradient(135deg, #092347 0%, #124891 100%)',
                color: '#FFFFFF',
                fontSize: 13.5,
                fontWeight: 700,
                cursor: shareUrl ? 'pointer' : 'not-allowed',
              }}
            >
              Share Invite
            </button>
          </div>
        </div>

        {/* Who Referred You (or Add Code before first order) */}
        {referredBy ? (
          <div
            style={{
              background: '#ECFDF5',
              border: '1.5px solid #A7F3D0',
              borderRadius: 14,
              padding: '14px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: '#047857', textTransform: 'uppercase', letterSpacing: 0.4 }}>
                Invited By
              </div>
              <div style={{ fontSize: 15, fontWeight: 800, color: '#064E3B', marginTop: 2 }}>
                {referredBy.name}
              </div>
            </div>
            <span style={{ background: '#D1FAE5', color: '#065F46', fontWeight: 800, fontSize: 12, padding: '5px 10px', borderRadius: 999 }}>
              {referredBy.code}
            </span>
          </div>
        ) : (ordersCount === 0 && !user.referredByUserId && onOpenReferralPrompt) ? (
          <div
            style={{
              background: '#FFFFFF',
              border: '1.5px solid #E2E8F0',
              borderRadius: 14,
              padding: '14px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#092347' }}>
                Have a friend&apos;s referral code?
              </div>
              <div style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>
                You can still enter an invite code before placing your first order.
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenReferralPrompt}
              style={{
                background: '#EFF6FF',
                border: '1px solid #BFDBFE',
                color: '#1D4ED8',
                borderRadius: 10,
                padding: '8px 14px',
                fontSize: 12.5,
                fontWeight: 700,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              Add Code
            </button>
          </div>
        ) : null}

        {/* Friends Who Joined Card */}
        <div
          style={{
            background: '#FFFFFF',
            borderRadius: 16,
            border: '1.5px solid #E2E8F0',
            padding: '16px 18px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#092347' }}>
              Friends Joined
            </div>
            <span
              style={{
                background: '#EFF6FF',
                color: '#1D4ED8',
                fontSize: 12,
                fontWeight: 800,
                padding: '3px 10px',
                borderRadius: 999,
              }}
            >
              {invitedCount}
            </span>
          </div>

          {invitedFriends.length === 0 ? (
            <div style={{ fontSize: 13, color: '#64748B', padding: '10px 0' }}>
              No one has joined using your link yet. Share your permanent code or invite link above.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {invitedFriends.map((friend) => (
                <div
                  key={friend.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#0F172A' }}>{friend.name}</div>
                    <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 2 }}>
                      Joined {new Date(friend.joinedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: '#047857',
                      background: '#ECFDF5',
                      border: '1px solid #A7F3D0',
                      padding: '4px 9px',
                      borderRadius: 999,
                    }}
                  >
                    Joined
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
