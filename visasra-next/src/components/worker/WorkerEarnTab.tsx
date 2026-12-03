'use client';

import React, { useState } from 'react';
import { WorkerProfile, LiveSession } from '@/types/worker';

interface WorkerEarnTabProps {
  worker: WorkerProfile | null;
  sessions: LiveSession[];
  nextPayoutLabel?: string;
  onExecAction: (data: Record<string, unknown>) => Promise<unknown> | unknown;
  showToast: (msg: string) => void;
  phaseOf: (s: LiveSession) => string;
}

function fmtShortTime(iso?: string | null) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '';
  }
}

function fmtShortDate(isoOrDate?: string | null) {
  if (!isoOrDate) return '';
  try {
    const d = new Date(isoOrDate.includes('T') ? isoOrDate : `${isoOrDate}T12:00:00`);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return isoOrDate;
  }
}

export const WorkerEarnTab: React.FC<WorkerEarnTabProps> = ({
  worker,
  sessions,
  nextPayoutLabel = 'Next Wednesday',
  onExecAction,
  showToast,
  phaseOf,
}) => {
  const [isSubmitting, setIsSubmitting] = useState(false);

  const hasPayoutMethod = Boolean(worker?.payoutUpi || worker?.bankAccountNumber);
  const completedSessions = sessions.filter(
    (s) => phaseOf(s) === 'done' || s.stage === 'packed' || s.status === 'completed'
  );

  const handleWithdraw = async (amount: number) => {
    if (!hasPayoutMethod) {
      showToast('Add your Payout UPI or Bank Account in Profile first');
      return;
    }
    if (amount <= 0) {
      showToast('No balance available for withdrawal');
      return;
    }
    setIsSubmitting(true);
    try {
      const ok = await onExecAction({ action: 'request_payout', payoutAmount: amount });
      if (ok) {
        showToast(`Payout request for ₹${amount.toLocaleString('en-IN')} queued!`);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w2-shell">
      <div style={{ background: '#FFFFFF', padding: '18px 18px 14px', borderBottom: '1px solid #E3E7EE' }}>
        <div style={{ fontSize: 20, fontWeight: 700, color: '#14213D' }}>Earnings</div>
        <div style={{ fontSize: 12, color: '#5B6578', marginTop: 2 }}>
          Paid every Wednesday by direct deposit
        </div>
      </div>

      <div className="w2-scroll">
        {/* Available Balance Card (Screen 14) */}
        <div className="w2-hero-card">
          <div style={{ fontSize: 12, opacity: 0.85 }}>Available balance</div>
          <div style={{ fontSize: 32, fontWeight: 700, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
            ₹{(worker?.walletBalance || 0).toLocaleString('en-IN')}
          </div>
          <div style={{ fontSize: 12, opacity: 0.85, marginTop: 8 }}>
            Next payout: {nextPayoutLabel}
          </div>

          <button
            type="button"
            disabled={isSubmitting || (worker?.walletBalance || 0) <= 0 || !hasPayoutMethod}
            onClick={() => handleWithdraw(worker?.walletBalance || 0)}
            style={{
              marginTop: 14,
              width: '100%',
              border: 0,
              borderRadius: 12,
              padding: '11px 14px',
              background: hasPayoutMethod && (worker?.walletBalance || 0) > 0 ? '#FFFFFF' : 'rgba(255,255,255,0.18)',
              color: hasPayoutMethod && (worker?.walletBalance || 0) > 0 ? '#0C4DA2' : '#FFFFFF',
              font: 'inherit',
              fontSize: 13.5,
              fontWeight: 600,
              cursor: hasPayoutMethod && (worker?.walletBalance || 0) > 0 ? 'pointer' : 'not-allowed',
            }}
          >
            {isSubmitting
              ? 'Requesting...'
              : hasPayoutMethod
                ? `Request payout · ₹${(worker?.walletBalance || 0).toLocaleString('en-IN')}`
                : 'Add UPI or Bank in Profile to withdraw'}
          </button>
        </div>

        {/* Completed Slots List (Screen 14) */}
        <div style={{ fontSize: 13, fontWeight: 600, marginTop: 4, color: '#14213D' }}>
          Completed slots
        </div>

        {completedSessions.length === 0 ? (
          <div className="w2-card" style={{ textAlign: 'center', padding: '26px 16px' }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: '#14213D' }}>No completed slots yet</div>
            <div style={{ fontSize: 12.5, color: '#5B6578', marginTop: 4 }}>
              Once you confirm a 4-digit handover code at the Dark Store, your ₹350 slot credit appears here.
            </div>
          </div>
        ) : (
          completedSessions.map((s) => {
            const tier = (s.slotTier || s.order?.slotTier) === 'premium' ? 'Premium' : 'Local';
            const dateStr = fmtShortDate(s.order?.slotDate || s.slotKey.split('|')[0]);
            const itemCount = s.order?.items.filter((it) => it.status === 'purchased').length || s.order?.items.length || 0;
            const winRange = s.onlineStartedAt && s.windowEndsAt
              ? `Window ${fmtShortTime(s.onlineStartedAt)} – ${fmtShortTime(s.windowEndsAt)}`
              : s.order?.slotLabel || 'Completed';
            const lateText = (s.lateMinutes || 0) > 0 ? ` · Late start, ${s.lateMinutes} min recorded` : '';

            return (
              <div key={s.id} className="w2-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: '#14213D' }}>
                      {s.order?.orderNumber || s.slotKey} · {tier}
                    </div>
                    <div style={{ fontSize: 12, color: '#5B6578', marginTop: 2 }}>
                      {dateStr} · {itemCount} {itemCount === 1 ? 'item' : 'items'} · {winRange}{lateText}
                    </div>
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#1B5E20' }}>+₹350</div>
                </div>
              </div>
            );
          })
        )}

        <div style={{ fontSize: 12, color: '#5B6578', lineHeight: 1.5, padding: '0 4px' }}>
          A slot is paid after admin confirms the handover code.
        </div>
      </div>
    </div>
  );
};
