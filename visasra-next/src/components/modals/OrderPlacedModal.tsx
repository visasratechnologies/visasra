'use client';

import React from 'react';
import { Order, CustomerTab } from '@/types/customer';
import { getSlotFeeForDuration } from '@/lib/slotSchedule';
import { resolveItemImage } from '@/lib/placeholders';

interface OrderPlacedModalProps {
  order: Order | null;
  onClose: () => void;
  onNavigate: (tab: CustomerTab) => void;
  onJoinLiveShopping?: (slotKey: string) => void;
  onTrackOrder?: (slotKey: string) => void;
}

function inferSlotDurationHours(order: Order): number {
  const fromSession = Number(order.liveSession?.slotDurationHours);
  if (fromSession === 1 || fromSession === 2 || fromSession === 3 || fromSession === 5 || fromSession === 10) {
    return fromSession;
  }
  const winMatch = /^h(\d+)-/i.exec(String(order.slotWindow || ''));
  if (winMatch) {
    const h = Number(winMatch[1]);
    if (h === 1 || h === 2 || h === 3 || h === 5 || h === 10) return h;
  }
  const rangeMatch = /(\d{1,2}):\d{2}\s*(AM|PM)\s*[–-]\s*(\d{1,2}):\d{2}\s*(AM|PM)/i.exec(
    String(order.slotLabel || order.slotWindow || '')
  );
  if (rangeMatch) {
    const to24 = (hrStr: string, mer: string) => {
      let hr = Number(hrStr) % 12;
      if (mer.toUpperCase() === 'PM') hr += 12;
      return hr;
    };
    const diff = to24(rangeMatch[3], rangeMatch[4]) - to24(rangeMatch[1], rangeMatch[2]);
    if (diff === 1 || diff === 2 || diff === 3 || diff === 5 || diff === 10) return diff;
  }
  return 3;
}

export const OrderPlacedModal: React.FC<OrderPlacedModalProps> = ({
  order,
  onClose,
  onNavigate,
  onTrackOrder,
}) => {
  if (!order || !order.id || !order.orderNumber) return null;

  const handleTrack = () => {
    if (onTrackOrder) {
      onTrackOrder(order.slotKey);
    } else {
      onClose();
      onNavigate('orders');
    }
  };

  const handleHome = () => {
    onClose();
    onNavigate('home');
  };

  const handleViewOrders = () => {
    onClose();
    onNavigate('orders');
  };

  const slotTiming = order.slotLabel || order.slotDate || 'Upcoming Slot (IST)';
  const items = Array.isArray(order.items) ? order.items : [];
  const itemCount = items.length;
  const durationHours = inferSlotDurationHours(order);
  const slotFeePaid = getSlotFeeForDuration(durationHours);
  const isOnlineOnly = order.orderType === 'online';
  const hasAssignedWorker = Boolean(order.liveSession?.worker?.id || order.liveSession?.worker?.name);

  const statusBadge = isOnlineOnly
    ? { label: 'Online Concierge', bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' }
    : hasAssignedWorker
      ? { label: 'Shopper Assigned', bg: '#DCFCE7', color: '#15803D', border: '#BBF7D0' }
      : { label: 'Slot Confirmed', bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' };

  const orderNumDisplay = order.orderNumber.startsWith('#')
    ? order.orderNumber
    : `#${order.orderNumber}`;

  const shippingAddr = order.shippingAddress;
  const shortAddress = shippingAddr
    ? [shippingAddr.city, shippingAddr.country].filter(Boolean).join(', ')
    : '';

  return (
    <div
      className="order-placed-shell"
      role="dialog"
      aria-modal="true"
      aria-label="Order confirmed"
    >
      {/* Full-width Sticky Header — zero page bleed-through */}
      <header className="op-header">
        <div className="op-header-inner">
          <div className="op-brand" onClick={handleHome} role="button" tabIndex={0}>
            <img src="/images/logo/visasra-logo.png" alt="Visasra" className="op-brand-logo" />
            <span className="op-brand-name">VISASRA</span>
          </div>

          <div className="op-breadcrumb">
            <span>Cart</span>
            <span className="op-sep">/</span>
            <strong>Order Confirmed</strong>
          </div>

          <button
            type="button"
            onClick={handleHome}
            className="op-close-btn"
            aria-label="Close and return home"
          >
            <span>Close</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="op-main">
        <div className="op-grid">
          {/* Left Hero Column */}
          <section className="op-hero-card">
            <div className="op-bag-wrap">
              <img
                src="/images/decor/visasra-bag.png"
                alt="Visasra Shopping Bag"
                className="op-bag-img"
              />
            </div>

            <div className="op-check-badge" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>

            <h1 className="op-title">Order placed!</h1>

            <p className="op-subtitle">
              {isOnlineOnly
                ? 'Your online concierge request is confirmed. Our team will procure, inspect, and pack your items.'
                : 'Your personal shopping slot is reserved. Merchandise is charged only when you approve items live.'}
            </p>

            <div className="op-actions">
              <button type="button" className="op-btn-secondary" onClick={handleHome}>
                Back to home
              </button>
              <button type="button" className="op-btn-primary" onClick={handleTrack}>
                Track order →
              </button>
            </div>

            <button type="button" className="op-link-orders" onClick={handleViewOrders}>
              View all orders
            </button>
          </section>

          {/* Right Summary & Timeline Column */}
          <section className="op-details-col">
            {/* Card 1: Order & Payment Summary */}
            <div className="op-card">
              <div className="op-card-head">
                <span className="op-card-title">Order summary</span>
                <span
                  className="op-status-pill"
                  style={{
                    background: statusBadge.bg,
                    color: statusBadge.color,
                    borderColor: statusBadge.border,
                  }}
                >
                  {statusBadge.label}
                </span>
              </div>

              <div className="op-kv-list">
                <div className="op-kv-row">
                  <span className="op-k">Order ID</span>
                  <span className="op-v op-v-strong">{orderNumDisplay}</span>
                </div>

                <div className="op-kv-row">
                  <span className="op-k">{isOnlineOnly ? 'Fulfillment' : 'Shopping slot'}</span>
                  <span className="op-v">
                    {slotTiming}{' '}
                    {!isOnlineOnly ? (durationHours === 10 ? '(Premium Full Day · 10h)' : `(${durationHours}h)`) : ''}
                  </span>
                </div>

                {shortAddress && (
                  <div className="op-kv-row">
                    <span className="op-k">Deliver to</span>
                    <span className="op-v">{shortAddress}</span>
                  </div>
                )}

                <div className="op-kv-row op-kv-divider">
                  <span className="op-k">Slot fee paid (Wallet)</span>
                  <span className="op-v op-v-strong">₹{slotFeePaid.toLocaleString('en-IN')}</span>
                </div>

                <div className="op-kv-row">
                  <span className="op-k">Merchandise billed now</span>
                  <span className="op-v op-v-muted">₹0 · Pay on live approval</span>
                </div>
              </div>
            </div>

            {/* Card 2: Requested Items Preview */}
            {items.length > 0 && (
              <div className="op-card">
                <div className="op-card-head" style={{ marginBottom: 10 }}>
                  <span className="op-card-title">Items requested ({itemCount})</span>
                </div>
                <div className="op-items-list">
                  {items.slice(0, 5).map((it, idx) => {
                    const thumb = resolveItemImage(it.image, it.sourceType, it.name);
                    return (
                      <div key={it.id || idx} className="op-item-row">
                        <img
                          src={thumb}
                          alt={it.name}
                          className="op-item-thumb"
                        />
                        <div className="op-item-meta">
                          <div className="op-item-name">{it.name}</div>
                          <div className="op-item-sub">
                            Qty {it.qty || 1}
                            {Number(it.estMax || it.estMin) > 0
                              ? ` · Est. ₹${Number(it.estMin || 0).toLocaleString('en-IN')}${Number(it.estMax) > Number(it.estMin) ? `–₹${Number(it.estMax).toLocaleString('en-IN')}` : ''}`
                              : ''}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {items.length > 5 && (
                    <div className="op-items-more">
                      +{items.length - 5} more item{items.length - 5 > 1 ? 's' : ''} in this order
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Card 3: What Happens Next */}
            <div className="op-card">
              <div className="op-card-head" style={{ marginBottom: 12 }}>
                <span className="op-card-title">What happens next</span>
              </div>

              <div className="op-steps">
                <div className="op-step">
                  <div className="op-step-num op-step-num-active">1</div>
                  <div>
                    <div className="op-step-title">
                      {isOnlineOnly ? 'Team orders from retailer' : 'Personal shopper visits stores'}
                    </div>
                    <div className="op-step-desc">
                      {isOnlineOnly
                        ? 'Your items are procured from the official store links provided.'
                        : `Scheduled for ${slotTiming}.`}
                    </div>
                  </div>
                </div>

                <div className="op-step">
                  <div className="op-step-num">2</div>
                  <div>
                    <div className="op-step-title">
                      {isOnlineOnly ? 'Quality check & consolidation' : 'You approve each item live'}
                    </div>
                    <div className="op-step-desc">
                      {isOnlineOnly
                        ? 'Items arrive at our hub for inspection and secure international packing.'
                        : 'Review store photos & prices in real time. Nothing is bought without your approval.'}
                    </div>
                  </div>
                </div>

                <div className="op-step">
                  <div className="op-step-num">3</div>
                  <div>
                    <div className="op-step-title">Shipping billed by weight & delivered</div>
                    <div className="op-step-desc">
                      Actual parcel weight determines shipping charges, tracked end to end to your door.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>

      <style jsx>{`
        .order-placed-shell {
          position: fixed;
          inset: 0;
          z-index: 9990;
          background: #F4F7FB;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          animation: fadeIn 0.18s ease-out;
        }
        .op-header {
          width: 100%;
          background: #FFFFFF;
          border-bottom: 1px solid #E2E8F0;
          position: sticky;
          top: 0;
          z-index: 10;
        }
        .op-header-inner {
          max-width: 1080px;
          margin: 0 auto;
          padding: calc(12px + env(safe-area-inset-top, 0px)) 24px 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }
        .op-brand {
          display: flex;
          align-items: center;
          gap: 9px;
          cursor: pointer;
        }
        .op-brand-logo {
          height: 30px;
          width: auto;
          object-fit: contain;
        }
        .op-brand-name {
          font-family: var(--font-bodoni, var(--font-display, serif));
          font-weight: 800;
          font-size: 18px;
          color: #071D3A;
          letter-spacing: 0.04em;
        }
        .op-breadcrumb {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 13px;
          color: #64748B;
          font-weight: 600;
        }
        .op-breadcrumb strong {
          color: #071D3A;
          font-weight: 800;
        }
        .op-sep {
          color: #CBD5E1;
        }
        .op-close-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: #F8FAFC;
          border: 1.2px solid #E2E8F0;
          border-radius: 999px;
          padding: 7px 14px;
          font-size: 12.5px;
          font-weight: 700;
          color: #334155;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .op-close-btn:hover {
          background: #EFF6FF;
          border-color: #CBD5E1;
          color: #0A3A6B;
        }
        .op-main {
          flex: 1;
          width: 100%;
          max-width: 1080px;
          margin: 0 auto;
          padding: 28px 24px calc(48px + env(safe-area-inset-bottom, 0px));
          box-sizing: border-box;
          display: flex;
          align-items: center;
        }
        .op-grid {
          width: 100%;
          display: grid;
          grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.15fr);
          gap: 28px;
          align-items: start;
        }
        .op-hero-card {
          background: #FFFFFF;
          border: 1.2px solid #E2E8F0;
          border-radius: 22px;
          padding: 28px 24px 24px;
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          box-shadow: 0 6px 24px rgba(10, 58, 107, 0.05);
        }
        .op-bag-wrap {
          width: 205px;
          height: 205px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .op-bag-img {
          width: 100%;
          height: 100%;
          object-fit: contain;
          filter: drop-shadow(0 14px 22px rgba(10, 58, 107, 0.14));
        }
        .op-check-badge {
          width: 34px;
          height: 34px;
          border-radius: 50%;
          background: #0A3A6B;
          color: #FFFFFF;
          display: grid;
          place-items: center;
          margin: 10px 0 10px;
          box-shadow: 0 4px 12px rgba(10, 58, 107, 0.28);
        }
        .op-title {
          margin: 0;
          font-family: var(--font-bodoni, var(--font-display, serif));
          font-size: 28px;
          font-weight: 800;
          color: #071D3A;
          line-height: 1.15;
        }
        .op-subtitle {
          font-size: 13.5px;
          color: #64748B;
          line-height: 1.55;
          margin: 8px 0 0;
          max-width: 330px;
        }
        .op-actions {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-top: 22px;
          width: 100%;
        }
        .op-btn-secondary {
          flex: 1;
          background: #FFFFFF;
          border: 1.2px solid #CBD5E1;
          border-radius: 12px;
          padding: 11px 16px;
          font-size: 13.5px;
          font-weight: 700;
          color: #071D3A;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .op-btn-secondary:hover {
          background: #F8FAFC;
          border-color: #94A3B8;
        }
        .op-btn-primary {
          flex: 1.15;
          background: #0A3A6B;
          border: none;
          border-radius: 12px;
          padding: 11px 18px;
          font-size: 13.5px;
          font-weight: 700;
          color: #FFFFFF;
          cursor: pointer;
          box-shadow: 0 3px 10px rgba(10, 58, 107, 0.22);
          transition: all 0.15s ease;
        }
        .op-btn-primary:hover {
          background: #072C52;
        }
        .op-link-orders {
          margin-top: 14px;
          background: transparent;
          border: none;
          color: #0A3A6B;
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
          text-decoration: underline;
          text-underline-offset: 3px;
        }
        .op-details-col {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .op-card {
          background: #FFFFFF;
          border: 1.2px solid #E2E8F0;
          border-radius: 18px;
          padding: 16px 18px;
          box-shadow: 0 2px 8px rgba(15, 23, 42, 0.03);
        }
        .op-card-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          margin-bottom: 12px;
        }
        .op-card-title {
          font-family: var(--font-bodoni, var(--font-display, serif));
          font-size: 15.5px;
          font-weight: 800;
          color: #071D3A;
        }
        .op-status-pill {
          font-size: 11px;
          font-weight: 800;
          padding: 3px 10px;
          border-radius: 999px;
          border: 1px solid transparent;
          white-space: nowrap;
        }
        .op-kv-list {
          display: grid;
          gap: 9px;
          font-size: 13px;
        }
        .op-kv-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
        }
        .op-kv-divider {
          padding-top: 8px;
          border-top: 1px solid #F1F5F9;
        }
        .op-k {
          color: #64748B;
          font-weight: 500;
        }
        .op-v {
          color: #071D3A;
          font-weight: 700;
          text-align: right;
        }
        .op-v-strong {
          font-weight: 800;
        }
        .op-v-muted {
          color: #15803D;
          font-weight: 700;
          font-size: 12.5px;
        }
        .op-items-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .op-item-row {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 7px 10px;
          background: #F8FAFC;
          border: 1px solid #EEF2F7;
          border-radius: 12px;
        }
        .op-item-thumb {
          width: 40px;
          height: 40px;
          border-radius: 8px;
          object-fit: cover;
          background: #FFFFFF;
          border: 1px solid #E2E8F0;
          flex-shrink: 0;
        }
        .op-item-meta {
          min-width: 0;
          flex: 1;
        }
        .op-item-name {
          font-size: 13px;
          font-weight: 700;
          color: #071D3A;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .op-item-sub {
          font-size: 11.5px;
          color: #64748B;
          margin-top: 1px;
        }
        .op-items-more {
          font-size: 12px;
          font-weight: 700;
          color: #0A3A6B;
          text-align: center;
          padding-top: 2px;
        }
        .op-steps {
          display: flex;
          flex-direction: column;
          gap: 11px;
        }
        .op-step {
          display: flex;
          align-items: flex-start;
          gap: 11px;
        }
        .op-step-num {
          width: 22px;
          height: 22px;
          border-radius: 50%;
          background: #EFF6FF;
          color: #0A3A6B;
          border: 1px solid #BFDBFE;
          display: grid;
          place-items: center;
          font-size: 11.5px;
          font-weight: 800;
          flex-shrink: 0;
          margin-top: 1px;
        }
        .op-step-num-active {
          background: #0A3A6B;
          color: #FFFFFF;
          border-color: #0A3A6B;
        }
        .op-step-title {
          font-size: 13px;
          font-weight: 700;
          color: #071D3A;
        }
        .op-step-desc {
          font-size: 12px;
          color: #64748B;
          margin-top: 2px;
          line-height: 1.4;
        }
        @media (max-width: 820px) {
          .op-grid {
            grid-template-columns: 1fr;
            gap: 16px;
          }
          .op-main {
            padding: 18px 16px calc(36px + env(safe-area-inset-bottom, 0px));
            align-items: flex-start;
          }
          .op-header-inner {
            padding: calc(10px + env(safe-area-inset-top, 0px)) 16px 10px;
          }
          .op-breadcrumb {
            display: none;
          }
          .op-bag-wrap {
            width: 170px;
            height: 170px;
          }
          .op-hero-card {
            padding: 20px 16px 18px;
          }
          .op-title {
            font-size: 24px;
          }
        }
      `}</style>
    </div>
  );
};
