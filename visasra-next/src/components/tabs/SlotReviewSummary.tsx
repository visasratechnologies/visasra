'use client';

import React from 'react';
import type { Address, CartItem } from '@/types/customer';
import type { SlotDuration } from '@/lib/slotSchedule';
import { resolveItemImage } from '@/lib/placeholders';
import { formatRupeeRange, getItemBudgetTotals, getOrderBudgetRange } from '@/lib/priceFormat';

interface SlotReviewSummaryProps {
  cart: CartItem[];
  activeAddress?: Address;
  contactPhone: string;
  slotDuration: SlotDuration;
  slotFee: number;
  merchandiseBudgetMax: number;
  onEditCart: () => void;
  onEditAddress: () => void;
}

export function SlotReviewSummary({
  cart,
  activeAddress,
  contactPhone,
  slotDuration,
  slotFee,
  merchandiseBudgetMax,
  onEditCart,
  onEditAddress,
}: SlotReviewSummaryProps) {
  const { minSum: merchandiseBudgetMin, maxSum: merchandiseBudgetSumMax } = getOrderBudgetRange(cart);
  const resolvedBudgetMax = Math.max(merchandiseBudgetMin, merchandiseBudgetSumMax || merchandiseBudgetMax);
  const formattedAddress = activeAddress
    ? [
        activeAddress.line1,
        activeAddress.line2,
        activeAddress.city,
        activeAddress.region,
        activeAddress.zip,
        activeAddress.country,
      ]
        .filter(Boolean)
        .join(', ')
    : '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 16, marginBottom: 16 }}>
      {/* Deliver to + Items */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: 12,
        }}
      >
        <div
          style={{
            background: '#F8FAFD',
            border: '1px solid #E2E8F0',
            borderRadius: 12,
            padding: '12px 14px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11.5, fontWeight: 800, color: '#64748B', textTransform: 'uppercase', letterSpacing: 0.4 }}>
              Deliver to
            </span>
            <button
              type="button"
              onClick={onEditAddress}
              style={{ background: 'none', border: 'none', padding: 0, fontSize: 12, fontWeight: 700, color: '#0B4F9C', cursor: 'pointer' }}
            >
              Change
            </button>
          </div>
          {activeAddress ? (
            <div style={{ fontSize: 12.5, color: '#334155', lineHeight: 1.45 }}>
              <div style={{ fontWeight: 700, color: '#071D3A' }}>
                {activeAddress.name}
                {activeAddress.label ? ` · ${activeAddress.label}` : ''}
              </div>
              <div style={{ color: '#64748B', marginTop: 2 }}>{formattedAddress}</div>
              {contactPhone && (
                <div style={{ color: '#0B4F9C', fontWeight: 600, fontSize: 12, marginTop: 3 }}>
                  {contactPhone}
                </div>
              )}
            </div>
          ) : (
            <div style={{ fontSize: 12, color: '#B45309', fontWeight: 600 }}>
              No address selected
            </div>
          )}
        </div>

        <div
          style={{
            background: '#F8FAFD',
            border: '1px solid #E2E8F0',
            borderRadius: 12,
            padding: '12px 14px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11.5, fontWeight: 800, color: '#64748B', textTransform: 'uppercase', letterSpacing: 0.4 }}>
              Items ({cart.length})
            </span>
            <button
              type="button"
              onClick={onEditCart}
              style={{ background: 'none', border: 'none', padding: 0, fontSize: 12, fontWeight: 700, color: '#0B4F9C', cursor: 'pointer' }}
            >
              Edit
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 126, overflowY: 'auto' }}>
            {cart.map((item, idx) => (
              <div key={item.id || idx} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <img
                  src={resolveItemImage(item.image, item.sourceType)}
                  alt={item.name}
                  style={{ width: 32, height: 32, borderRadius: 7, objectFit: 'cover', border: '1px solid #CBD5E1', flexShrink: 0 }}
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/images/placeholders/placeholder-item.svg';
                  }}
                />
                <div style={{ flex: 1, minWidth: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                  <span
                    style={{
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: '#071D3A',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                    title={item.name}
                  >
                    {item.name}
                    {item.qty > 1 ? ` ×${item.qty}` : ''}
                  </span>
                  <span style={{ fontSize: 11.5, color: '#64748B', flexShrink: 0 }}>
                    {(() => {
                      const t = getItemBudgetTotals(item);
                      return formatRupeeRange(t.totalMin, t.totalMax);
                    })()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Slim 3-Line Charges Summary */}
      <div
        style={{
          background: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: 12,
          padding: '12px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          fontSize: 12.5,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <span style={{ color: '#071D3A', fontWeight: 600 }}>
            Slot fee ({slotDuration === 10 ? 'Premium Full Day · 11 AM–9 PM' : `${slotDuration}h`}){' '}
            <span style={{ color: '#64748B', fontWeight: 400 }}>· due now</span>
          </span>
          <b style={{ color: '#071D3A' }}>₹{slotFee.toLocaleString('en-IN')}</b>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <span style={{ color: '#071D3A', fontWeight: 600 }}>
            Product budget <span style={{ color: '#64748B', fontWeight: 400 }}>· paid after live approval</span>
          </span>
          <b style={{ color: '#071D3A' }}>
            {formatRupeeRange(merchandiseBudgetMin, resolvedBudgetMax)}
          </b>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <span style={{ color: '#071D3A', fontWeight: 600 }}>
            Shipping <span style={{ color: '#64748B', fontWeight: 400 }}>· billed by weight later</span>
          </span>
          <span style={{ color: '#475569', fontWeight: 600 }}>After purchase</span>
        </div>
      </div>
    </div>
  );
}
