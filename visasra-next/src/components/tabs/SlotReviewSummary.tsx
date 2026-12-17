'use client';

import React from 'react';
import type { Address, CartItem } from '@/types/customer';
import { resolveItemImage } from '@/lib/placeholders';

interface SlotReviewSummaryProps {
  cart: CartItem[];
  activeAddress?: Address;
  contactPhone: string;
  slotDuration: 2 | 3 | 5;
  slotFee: number;
  merchandiseBudgetMax: number;
  walletBalance: number;
  walletShortfall: number;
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
  walletBalance,
  walletShortfall,
  onEditCart,
  onEditAddress,
}: SlotReviewSummaryProps) {
  const merchandiseBudgetMin = cart.reduce(
    (sum, item) => sum + (item.priceMin || 0) * (item.qty || 1),
    0
  );
  const totalCoverageRequired = merchandiseBudgetMax + slotFee;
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 18, marginBottom: 18 }}>
      {/* Row 1: Delivery Destination + Ordered Items */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: 14,
          alignItems: 'stretch',
        }}
      >
        {/* Delivery Address & Notification Phone */}
        <div
          style={{
            background: '#F8FAFD',
            border: '1.5px solid #E2E8F0',
            borderRadius: 14,
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.4, color: '#071D3A' }}>
              Delivery Destination
            </span>
            <button
              type="button"
              onClick={onEditAddress}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                fontSize: 12,
                fontWeight: 700,
                color: '#0B4F9C',
                cursor: 'pointer',
              }}
            >
              Change →
            </button>
          </div>

          {activeAddress ? (
            <div style={{ fontSize: 12.5, color: '#334155', lineHeight: 1.45 }}>
              <div style={{ fontWeight: 800, color: '#071D3A', marginBottom: 2 }}>
                {activeAddress.name}
                {activeAddress.label && (
                  <span
                    style={{
                      marginLeft: 6,
                      fontSize: 10,
                      fontWeight: 700,
                      padding: '1px 6px',
                      borderRadius: 999,
                      background: '#E0ECFF',
                      color: '#0B4F9C',
                    }}
                  >
                    {activeAddress.label}
                  </span>
                )}
              </div>
              <div style={{ color: '#475569' }}>{formattedAddress}</div>
              {contactPhone && (
                <div style={{ marginTop: 4, fontSize: 12, color: '#0B4F9C', fontWeight: 600 }}>
                  Updates: {contactPhone}
                </div>
              )}
            </div>
          ) : (
            <div style={{ fontSize: 12.5, color: '#B45309', fontWeight: 600 }}>
              No shipping address selected yet. Tap Change to add one.
            </div>
          )}
        </div>

        {/* Ordered Items Summary */}
        <div
          style={{
            background: '#F8FAFD',
            border: '1.5px solid #E2E8F0',
            borderRadius: 14,
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.4, color: '#071D3A' }}>
              Your Items ({cart.length})
            </span>
            <button
              type="button"
              onClick={onEditCart}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                fontSize: 12,
                fontWeight: 700,
                color: '#0B4F9C',
                cursor: 'pointer',
              }}
            >
              Edit Cart →
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 168, overflowY: 'auto', paddingRight: 2 }}>
            {cart.map((item, idx) => (
              <div
                key={item.id || idx}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  paddingBottom: idx < cart.length - 1 ? 8 : 0,
                  borderBottom: idx < cart.length - 1 ? '1px solid #E2E8F0' : 'none',
                }}
              >
                <img
                  src={resolveItemImage(item.image, item.sourceType)}
                  alt={item.name}
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 8,
                    objectFit: 'cover',
                    border: '1px solid #CBD5E1',
                    background: '#fff',
                    flexShrink: 0,
                  }}
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/images/placeholders/placeholder-item.svg';
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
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
                  </div>
                  <div style={{ fontSize: 11.5, color: '#64748B' }}>
                    Est. ₹{(item.priceMin * (item.qty || 1)).toLocaleString('en-IN')} – ₹{((item.priceMax || item.priceMin || 1000) * (item.qty || 1)).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Row 2: Transparent Charges & Payment Timeline */}
      <div
        style={{
          background: '#FFFFFF',
          border: '1.5px solid #CBD5E1',
          borderRadius: 14,
          padding: '16px 18px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: '#071D3A' }}>
            Charges &amp; Payment Details
          </span>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#047857', background: '#ECFDF5', padding: '3px 9px', borderRadius: 999 }}>
            100% Transparent · Actual Store Bills
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 11, fontSize: 12.5 }}>
          {/* 1. Slot Fee */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div>
              <div style={{ fontWeight: 700, color: '#071D3A' }}>
                Shopper Slot Booking Fee ({slotDuration} hours)
              </div>
              <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 1 }}>
                Charged now to reserve your dedicated personal shopper.
              </div>
            </div>
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div style={{ fontWeight: 800, color: '#071D3A' }}>₹{slotFee.toLocaleString('en-IN')}</div>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: '#0B4F9C' }}>Due now</span>
            </div>
          </div>

          {/* 2. Product Purchase Cost */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div>
              <div style={{ fontWeight: 700, color: '#071D3A' }}>
                Product Purchase Budget (Held in Wallet)
              </div>
              <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 1 }}>
                Actual store GST bill is paid only after you approve photos live. Any unspent balance stays in your wallet.
              </div>
            </div>
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div style={{ fontWeight: 800, color: '#071D3A' }}>
                ₹{merchandiseBudgetMin.toLocaleString('en-IN')} – ₹{merchandiseBudgetMax.toLocaleString('en-IN')}
              </div>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: '#64748B' }}>Held · Pay on approval</span>
            </div>
          </div>

          {/* 3. International Shipping */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div>
              <div style={{ fontWeight: 700, color: '#071D3A' }}>
                International Shipping &amp; Packing Charges
              </div>
              <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 1 }}>
                Calculated separately after shopping based on exact parcel weight &amp; dimensions.
              </div>
            </div>
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div style={{ fontWeight: 700, color: '#475569' }}>After purchase</div>
              <span style={{ fontSize: 10.5, fontWeight: 600, color: '#64748B' }}>By parcel weight</span>
            </div>
          </div>
        </div>

        <div style={{ height: 1, background: '#E2E8F0', margin: '12px 0' }} />

        {/* Settlement Summary */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
            fontSize: 12.5,
          }}
        >
          <div style={{ color: '#475569' }}>
            Wallet coverage needed: <b style={{ color: '#071D3A' }}>₹{totalCoverageRequired.toLocaleString('en-IN')}</b>
            {' · '}
            Your balance: <b style={{ color: walletShortfall > 0 ? '#DC2626' : '#059669' }}>₹{walletBalance.toLocaleString('en-IN')}</b>
          </div>
          <div style={{ fontWeight: 800, color: walletShortfall > 0 ? '#DC2626' : '#0B4F9C' }}>
            {walletShortfall > 0
              ? `Pay ₹${walletShortfall.toLocaleString('en-IN')} top-up now (includes ₹${slotFee} slot fee)`
              : `Charged right now: ₹${slotFee.toLocaleString('en-IN')} slot fee`}
          </div>
        </div>
      </div>
    </div>
  );
}
