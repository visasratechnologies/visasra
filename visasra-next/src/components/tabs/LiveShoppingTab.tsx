import React from 'react';
import { Order, User, LiveSessionDetails, LiveProductItem, LiveOption, CustomerTab } from '@/types/customer';
import { isOrderLiveEligible, isOrderShoppingDone } from '@/lib/orderStatus';
import { formatItemBudgetLine } from '@/lib/priceFormat';

interface LiveShoppingTabProps {
  orders: Order[];
  liveSessionSlot: string | null;
  setLiveSessionSlot: (slot: string) => void;
  liveSessionData: LiveSessionDetails | null;
  liveSessionLoading: boolean;
  user: User;
  onBackToOrders: () => void;
  onRefreshLive?: () => void;
  onNavigate: (tab: CustomerTab) => void;
  onApproveOption: (itemId: string, optId: string, item: LiveProductItem, opt: LiveOption) => void;
  onRejectOption: (itemId: string, optId: string, reason?: string) => void;
  showToast: (msg: string) => void;
}

const fmtLiveTime = (iso?: string | null) => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
  } catch {
    return '';
  }
};

export const LiveShoppingTab: React.FC<LiveShoppingTabProps> = ({
  orders,
  liveSessionSlot,
  setLiveSessionSlot,
  liveSessionData,
  liveSessionLoading,
  user,
  onBackToOrders,
  onRefreshLive,
  onNavigate,
  onApproveOption,
  onRejectOption,
  showToast,
}) => {
  const [lightboxImg, setLightboxImg] = React.useState<{ src: string; images?: string[]; activeIdx?: number; title: string; price?: number } | null>(null);
  const [rejectPrompt, setRejectPrompt] = React.useState<{ itemId: string; optionId: string; itemName: string } | null>(null);
  const [rejectReasonText, setRejectReasonText] = React.useState('');
  const [busyOptionId, setBusyOptionId] = React.useState<string | null>(null);
  const [slotFinishSummaryOpen, setSlotFinishSummaryOpen] = React.useState(false);

  const marketProducts = (liveSessionData?.products || []).filter((p) => p.sourceType !== 'online');
  const approvedProductsCount = marketProducts.filter(
    (p) => p.status === 'approved' || p.status === 'purchased' || Boolean(p.options?.some((o) => o.status === 'approved'))
  ).length;
  const purchasedProductsCount = marketProducts.filter(
    (p) => p.status === 'purchased' || Boolean(p.collectedAt)
  ).length;
  const allMarketApproved = marketProducts.length > 0 && approvedProductsCount === marketProducts.length;
  const allMarketPurchased = marketProducts.length > 0 && purchasedProductsCount === marketProducts.length;

  const approvedItemsTotal = liveSessionData?.products?.reduce((acc, p) => {
    const approvedOptSum = p.options?.filter((o) => o.status === 'approved').reduce((s, o) => s + o.price * (p.qty || 1), 0) || 0;
    if (approvedOptSum > 0) return acc + approvedOptSum;
    if ((p.status === 'approved' || p.status === 'purchased') && p.approvedAmount) {
      return acc + Number(p.approvedAmount);
    }
    return acc;
  }, 0) || 0;

  const selectableOrders = orders.filter((o) => isOrderLiveEligible(o));
  const sortedOrders = [...selectableOrders].sort((a, b) => {
    const rank = (o: Order) => {
      const hasOpts = o.items?.some((it) => (it.options?.length || 0) > 0 || it.status !== 'waiting');
      const isLiveOrder =
        o.liveSession?.status === 'live' ||
        o.status === 'shopping' ||
        o.trackingStage === 'shopping' ||
        Boolean(o.liveSession?.onlineStartedAt);
      return (hasOpts ? 2 : 0) + (isLiveOrder ? 1 : 0);
    };
    return rank(b) - rank(a);
  });
  const currentOrder =
    sortedOrders.find((o) => o.slotKey === liveSessionSlot) ||
    orders.find((o) => o.slotKey === liveSessionSlot) ||
    sortedOrders[0] ||
    null;

  const isSessionFinished =
    liveSessionData?.status === 'completed' ||
    liveSessionData?.stage === 'packed' ||
    isOrderShoppingDone(currentOrder);

  // If no live session is active and no finished session was specifically selected, show a clean empty state
  if (!liveSessionSlot && sortedOrders.length === 0) {
    return (
      <section className="screen active" data-screen="live-shopping">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
          <button className="back-row" onClick={onBackToOrders} aria-label="Back" style={{ margin: 0, fontWeight: 700, fontSize: 13.5 }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 6l-6 6 6 6" />
            </svg>
            Back to Orders
          </button>
          {onRefreshLive && (
            <button
              type="button"
              onClick={onRefreshLive}
              style={{
                background: '#FFFFFF',
                border: '1.2px solid #CBD5E1',
                borderRadius: 8,
                padding: '5px 10px',
                fontSize: 12,
                fontWeight: 700,
                color: '#0B4F9C',
                cursor: 'pointer',
              }}
            >
              ↻ Refresh
            </button>
          )}
        </div>

        <div className="card pad" style={{ textAlign: 'center', padding: '44px 20px', maxWidth: 640, margin: '24px auto', background: '#FFFFFF', borderRadius: 20, border: '1.5px solid #E2E8F0' }}>
          <div style={{ fontSize: 18, fontWeight: 800, color: '#071D3A', marginBottom: 8 }}>
            No Active Live Shopping Session Right Now
          </div>
          <p style={{ margin: '0 0 20px', fontSize: 13.5, color: '#64748B', lineHeight: 1.5 }}>
            When your scheduled shopping slot starts and your personal shopper enters the store, live options and approvals will appear here automatically. Completed and packed orders are tracked in Orders.
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onBackToOrders}
              style={{ borderRadius: 10, padding: '10px 18px', fontSize: 13.5, fontWeight: 700 }}
            >
              View Orders &amp; Tracking →
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => onNavigate('categories')}
              style={{ borderRadius: 10, padding: '10px 18px', fontSize: 13.5, fontWeight: 700 }}
            >
              Browse &amp; Book Slot
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="screen active" data-screen="live-shopping">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <button className="back-row" onClick={onBackToOrders} aria-label="Back" style={{ margin: 0, fontWeight: 700, fontSize: 13.5 }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 6l-6 6 6 6" />
          </svg>
          Back to Orders
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span
            className="live-pulsing-badge"
            style={
              isSessionFinished
                ? { background: '#ECFDF5', borderColor: '#A7F3D0', color: '#047857' }
                : undefined
            }
          >
            {!isSessionFinished && <span className="live-pulsing-dot" />}
            {isSessionFinished ? '✓ SHOPPING COMPLETED · PACKED' : 'LIVE IN-STORE SHOPPER ACTIVE'}
          </span>
          {sortedOrders.length > 1 ? (
            <select
              className="inp"
              style={{ padding: '6px 12px', fontSize: 12.5, height: 'auto', width: 'auto', background: '#fff', border: '1.2px solid #CBD5E1', borderRadius: 8, fontWeight: 700, color: '#071D3A' }}
              value={liveSessionSlot || sortedOrders[0]?.slotKey || ''}
              onChange={(e) => setLiveSessionSlot(e.target.value)}
            >
              {sortedOrders.map((o) => {
                const isLiveTag =
                  o.liveSession?.status === 'live' ||
                  o.status === 'shopping' ||
                  o.trackingStage === 'shopping' ||
                  Boolean(o.items?.some((it) => (it.options?.length || 0) > 0));
                return (
                  <option key={o.slotKey} value={o.slotKey}>
                    {isLiveTag ? '🟢 ' : ''}
                    {o.orderNumber} ({o.slotLabel || 'Live Shopping'})
                  </option>
                );
              })}
            </select>
          ) : currentOrder ? (
            <span style={{ fontSize: 12.5, fontWeight: 700, color: '#071D3A', background: '#FFFFFF', border: '1.2px solid #E2E8F0', padding: '5px 12px', borderRadius: 8 }}>
              {currentOrder.orderNumber} · {currentOrder.slotLabel || 'Live Sourcing'}
            </span>
          ) : null}
          {onRefreshLive && (
            <button
              type="button"
              onClick={onRefreshLive}
              style={{
                background: '#FFFFFF',
                border: '1.2px solid #CBD5E1',
                borderRadius: 8,
                padding: '5px 10px',
                fontSize: 12,
                fontWeight: 700,
                color: '#0B4F9C',
                cursor: 'pointer',
              }}
            >
              ↻ Refresh
            </button>
          )}
        </div>
      </div>

      {/* Concierge Live Header */}
      <div className="shopper-banner-hero" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <div className="shopper-avatar-ring">
            <span style={{ fontSize: 17, fontWeight: 800, color: '#BAE6FD', letterSpacing: 0.5 }}>
              {(liveSessionData?.shopper?.name || 'Personal Shopper').split(' ').map((n: string) => n[0]).join('')}
            </span>
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: 19, fontFamily: 'var(--font-display)', color: '#fff', letterSpacing: '-0.2px' }}>
                {liveSessionData?.shopper?.name || 'Personal Shopper'}
              </h2>
              <span className="shopper-rating-badge" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="#F59E0B" stroke="#F59E0B"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></svg>
                <span>{liveSessionData?.shopper?.rating && Number(liveSessionData.shopper.rating) > 0 ? `${Number(liveSessionData.shopper.rating).toFixed(1)} ★ · ` : ''}Verified Personal Shopper</span>
              </span>
            </div>
            <div style={{ color: '#BAE6FD', fontSize: 13, marginTop: 4, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#38BDF8" strokeWidth="2">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              <span>
                {liveSessionData?.stage === 'heading_to_dark_store'
                  ? 'En route to Visasra Dark Store for handover'
                  : liveSessionData?.store?.name
                    ? `At ${liveSessionData.store.name}`
                    : 'In-store at local shops in Hyderabad'}
              </span>
              {liveSessionData?.onlineStartedAt && liveSessionData?.windowEndsAt && (
                <span style={{ background: 'rgba(255,255,255,0.14)', color: '#E0F2FE', padding: '2px 8px', borderRadius: 999, fontSize: 11.5, fontWeight: 700 }}>
                  Window: {fmtLiveTime(liveSessionData.onlineStartedAt)} – {fmtLiveTime(liveSessionData.windowEndsAt)}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="sbh-concierge-panel">
          <div className="sbh-live-indicator">
            <span className="sbh-live-beacon" />
            {liveSessionData?.stage === 'heading_to_dark_store'
              ? 'Heading to Dark Store'
              : liveSessionData?.stage === 'heading_to_store'
                ? 'On Way to Store'
                : liveSessionData?.stage === 'shopping'
                  ? 'Live in Store'
                  : liveSessionData?.stage === 'purchased'
                    ? 'Bought · En Route to Hub'
                    : liveSessionData?.stage === 'packed'
                      ? 'Packed at Dark Store'
                      : 'Assigned · Standby'}
          </div>
        </div>
      </div>

      {/* 2-Column Live Session Workspace */}
      <div className="live-layout-2col">
        {/* Column 1: Items & Suggestions */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 20, fontFamily: 'var(--font-display, serif)', color: '#071D3A', fontWeight: 800 }}>
              Items to approve
            </h3>
            <span style={{ fontSize: 13, color: '#64748B' }}>
              {liveSessionData?.products?.length || 0} item{(liveSessionData?.products?.length || 0) === 1 ? '' : 's'} · nothing is bought until you approve
            </span>
          </div>

          {liveSessionLoading && !liveSessionData ? (
            <div className="card pad" style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-dim)' }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>
                Connecting with Ground Shopper at Store Floor...
              </div>
              <p style={{ margin: 0, fontSize: 13 }}>Syncing live recommendations, real-time tags, and high-res store photos.</p>
            </div>
          ) : liveSessionData?.products && liveSessionData.products.length > 0 ? (
            <div className="approval-items-wrap">
              {liveSessionData.products.map((item, itemIdx) => (
                <div key={item.itemId || itemIdx} className="approval-item-outer-card">
                  {/* Outer Item Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 11, fontWeight: 800, color: '#1D4ED8', textTransform: 'uppercase', letterSpacing: 0.5, background: '#EFF6FF', padding: '3px 9px', borderRadius: 6 }}>
                        Item {itemIdx + 1}
                      </span>
                      <h4 style={{ margin: 0, fontSize: 17, color: '#071D3A', fontWeight: 800 }}>{item.name}</h4>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '3px 9px',
                          borderRadius: 999,
                          background: item.sourceType === 'online'
                            ? '#ECFDF5'
                            : item.status === 'purchased'
                              ? '#DCFCE7'
                              : item.shopPaymentStatus === 'paid'
                                ? '#DCFCE7'
                                : item.status === 'approved'
                                  ? '#DBEAFE'
                                  : '#F1F5F9',
                          color: item.sourceType === 'online'
                            ? '#047857'
                            : item.status === 'purchased' || item.shopPaymentStatus === 'paid'
                              ? '#166534'
                              : item.status === 'approved'
                                ? '#1E40AF'
                                : '#475569',
                        }}
                      >
                        {item.sourceType === 'online'
                          ? `Online · ${item.onlinePlatform || 'Visasra Ops'}`
                          : item.status === 'purchased'
                            ? '✓ Purchased & Packed'
                            : item.shopPaymentStatus === 'paid'
                              ? '✓ Store Paid · Collecting'
                              : item.shopPaymentStatus === 'qr_uploaded'
                                ? 'Paying Store Counter...'
                                : item.status === 'approved'
                                  ? 'Wallet Paid · At Billing'
                                  : item.status === 'options_ready'
                                    ? 'Choose Option Below'
                                    : 'Shopper Sourcing'}
                      </span>
                      <span style={{ fontSize: 13, fontWeight: 700, color: '#0A3A6B' }}>
                        {item.qty > 1 ? `Qty ${item.qty} · ` : ''}Budget {formatItemBudgetLine(item)}
                      </span>
                    </div>
                  </div>

                  {item.sourceType === 'online' ? (
                    <div style={{ background: '#ECFDF5', borderRadius: 12, padding: 16, marginTop: 10, border: '1px solid #A7F3D0', color: '#065F46', fontSize: 13, lineHeight: 1.5 }}>
                      <div style={{ fontWeight: 800, marginBottom: 4 }}>
                        Managed Online Purchase ({item.onlinePlatform || 'Online Store'})
                      </div>
                      <div>
                        Visasra Ops places this order directly from the web store link and consolidates it into your export parcel.
                        {item.onlineOrderStatus === 'received_at_hub'
                          ? ' Status: Received at Visasra Hub.'
                          : item.onlineOrderStatus === 'ordered_online'
                            ? ` Status: Ordered online${item.onlineOrderNumber ? ` (#${item.onlineOrderNumber})` : ''}.`
                            : ' Status: Queued for Admin online checkout.'}
                      </div>
                      {item.sourceUrl && (
                        <a
                          href={item.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ display: 'inline-block', marginTop: 8, fontSize: 12, fontWeight: 700, color: '#0B4F9C', textDecoration: 'underline' }}
                        >
                          View Store Link ↗
                        </a>
                      )}
                    </div>
                  ) : (
                    <>
                  <div style={{ fontSize: 12.5, color: '#64748B', margin: '8px 0 10px' }}>
                    Shopper is sharing live options from store counters:
                  </div>
                  {item.workerNote && (
                    <div style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: 10, padding: '8px 12px', marginBottom: 12, fontSize: 12.5, color: '#1E3A8A' }}>
                      <b>Shopper note:</b> {item.workerNote}
                    </div>
                  )}
                  {item.rejectionReason && (
                    <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, padding: '8px 12px', marginBottom: 12, fontSize: 12.5, color: '#991B1B' }}>
                      <b>Your requested change:</b> &ldquo;{item.rejectionReason}&rdquo;
                    </div>
                  )}

                  {/* Side-by-Side Options Comparison Grid */}
                  {item.options && item.options.length > 0 ? (
                    <div className="approval-options-grid">
                      {item.options.map((opt, optIdx) => {
                        const isApproved = opt.status === 'approved';
                        const isRejected = opt.status === 'rejected';
                        const isPending = opt.status === 'pending';
                        const optPhotos = Array.isArray(opt.images) && opt.images.length > 0
                          ? opt.images
                          : [opt.image || '/images/placeholders/placeholder-item.svg'];
                        const optionLabel = opt.colorName
                          ? `${opt.colorName} · Option ${String.fromCharCode(65 + optIdx)}`
                          : optIdx === 0
                            ? 'Option A · Shopper pick'
                            : optIdx === 1
                              ? 'Option B · Alternative'
                              : `Option ${String.fromCharCode(65 + optIdx)}`;

                        return (
                          <div
                            key={opt.id}
                            className={`approval-option-card ${isApproved ? 'approved' : isRejected ? 'rejected' : 'pending'}`}
                          >
                            {/* Option Photo with Zoom/Lightbox Action */}
                            <div
                              style={{
                                height: 180,
                                borderRadius: 10,
                                overflow: 'hidden',
                                position: 'relative',
                                background: '#F8FAFC',
                                cursor: 'pointer',
                                border: '1px solid #E2E8F0',
                              }}
                              onClick={() => setLightboxImg({
                                src: optPhotos[0] || '/images/placeholders/placeholder-item.svg',
                                images: optPhotos,
                                activeIdx: 0,
                                title: opt.description || `${item.name} · ${optionLabel}`,
                                price: opt.price,
                              })}
                              title="Click to view full image in detail"
                            >
                              <img
                                src={optPhotos[0] || '/images/placeholders/placeholder-item.svg'}
                                alt={opt.description || `${item.name} · ${optionLabel}`}
                                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                                onError={(e) => {
                                  (e.target as HTMLImageElement).src = '/images/placeholders/placeholder-item.svg';
                                }}
                              />
                              <div
                                style={{
                                  position: 'absolute',
                                  bottom: 8,
                                  right: 8,
                                  background: 'rgba(7, 29, 58, 0.85)',
                                  backdropFilter: 'blur(4px)',
                                  color: '#FFFFFF',
                                  borderRadius: 6,
                                  padding: '3px 8px',
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 4,
                                }}
                              >
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>
                                <span>{optPhotos.length > 1 ? `View ${optPhotos.length} photos` : 'View photo'}</span>
                              </div>
                            </div>
                            {optPhotos.length > 1 && (
                              <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                                {optPhotos.map((pUrl, pIdx) => (
                                  <button
                                    key={pIdx}
                                    type="button"
                                    onClick={() => setLightboxImg({
                                      src: pUrl,
                                      images: optPhotos,
                                      activeIdx: pIdx,
                                      title: opt.description || `${item.name} · ${optionLabel}`,
                                      price: opt.price,
                                    })}
                                    style={{ width: 42, height: 42, padding: 0, borderRadius: 8, overflow: 'hidden', border: '1.5px solid #CBD5E1', cursor: 'pointer', background: '#F8FAFC' }}
                                  >
                                    <img src={pUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                                  </button>
                                ))}
                              </div>
                            )}

                            {/* Option Details */}
                            <div style={{ marginTop: 12, flex: 1, display: 'flex', flexDirection: 'column' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                <span style={{ fontSize: 12, fontWeight: 800, color: '#071D3A', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                  {opt.colorHex && (
                                    <span style={{ width: 12, height: 12, borderRadius: '50%', background: opt.colorHex, border: '1px solid #CBD5E1', display: 'inline-block' }} />
                                  )}
                                  {optionLabel}
                                </span>
                                <span
                                  style={{
                                    fontSize: 10.5,
                                    fontWeight: 700,
                                    padding: '2px 8px',
                                    borderRadius: 6,
                                    background: isApproved ? '#DCFCE7' : isRejected ? '#F1F5F9' : '#DCFCE7',
                                    color: isApproved ? '#15803D' : isRejected ? '#64748B' : '#15803D',
                                  }}
                                >
                                  {isApproved ? 'Approved' : isRejected ? 'Declined' : 'Photo verified'}
                                </span>
                              </div>

                              <div style={{ fontSize: 19, fontWeight: 800, color: '#071D3A', margin: '6px 0 2px' }}>
                                ₹{opt.price.toLocaleString('en-IN')}
                              </div>

                              <div style={{ fontSize: 12.5, color: '#64748B', lineHeight: 1.45, marginBottom: 14, flex: 1 }}>
                                {opt.description || 'Verified authentic piece selected in-store by personal shopper.'}
                              </div>

                              {/* Action Buttons */}
                              {isPending && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 'auto' }}>
                                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                    <button
                                      type="button"
                                      disabled={busyOptionId === opt.id}
                                      onClick={async () => {
                                        setBusyOptionId(opt.id);
                                        try {
                                          await onApproveOption(item.itemId, opt.id, item, opt);
                                        } finally {
                                          setBusyOptionId(null);
                                        }
                                      }}
                                      style={{
                                        flex: 1.15,
                                        background: '#0B4F9C',
                                        color: '#FFFFFF',
                                        border: 'none',
                                        borderRadius: 8,
                                        padding: '10px 12px',
                                        fontSize: 13,
                                        fontWeight: 700,
                                        cursor: busyOptionId === opt.id ? 'not-allowed' : 'pointer',
                                        opacity: busyOptionId === opt.id ? 0.7 : 1,
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: 6,
                                        whiteSpace: 'nowrap',
                                        transition: 'background 0.15s ease',
                                      }}
                                    >
                                      <span>{busyOptionId === opt.id ? 'Approving...' : 'Approve'}</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRejectReasonText('Different color');
                                        setRejectPrompt({ itemId: item.itemId, optionId: opt.id, itemName: item.name });
                                      }}
                                      style={{
                                        flex: 1,
                                        background: '#FFF7ED',
                                        color: '#9A3412',
                                        border: '1.2px solid #FED7AA',
                                        borderRadius: 8,
                                        padding: '10px 10px',
                                        fontSize: 12.5,
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        whiteSpace: 'nowrap',
                                        transition: 'all 0.15s ease',
                                      }}
                                    >
                                      <span>Request Change</span>
                                    </button>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => setLightboxImg({
                                      src: optPhotos[0] || '/images/placeholders/placeholder-item.svg',
                                      images: optPhotos,
                                      activeIdx: 0,
                                      title: opt.description || `${item.name} · ${optionLabel}`,
                                      price: opt.price,
                                    })}
                                    style={{
                                      background: '#FFFFFF',
                                      border: '1px solid #E2E8F0',
                                      borderRadius: 8,
                                      color: '#475569',
                                      fontSize: 12,
                                      fontWeight: 600,
                                      cursor: 'pointer',
                                      padding: '6px 0',
                                      textAlign: 'center',
                                    }}
                                  >
                                    View full photo(s) ({optPhotos.length})
                                  </button>
                                </div>
                              )}

                              {isApproved && (
                                <div style={{ background: '#DCFCE7', border: '1px solid #86EFAC', borderRadius: 8, padding: '10px 12px', marginTop: 'auto' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#15803D', marginBottom: 6 }}>
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20 6 9 17 4 12" /></svg>
                                    <span>Approved &amp; Reserved</span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRejectReasonText('');
                                      setRejectPrompt({ itemId: item.itemId, optionId: opt.id, itemName: item.name });
                                    }}
                                    style={{
                                      background: 'none',
                                      border: 'none',
                                      color: '#166534',
                                      fontSize: 11.5,
                                      fontWeight: 600,
                                      cursor: 'pointer',
                                      textDecoration: 'underline',
                                      padding: 0,
                                    }}
                                  >
                                    Change decision
                                  </button>
                                </div>
                              )}

                              {isRejected && (
                                <div style={{ background: '#F1F5F9', border: '1px solid #CBD5E1', borderRadius: 8, padding: '10px 12px', marginTop: 'auto' }}>
                                  <div style={{ fontSize: 12, fontWeight: 600, color: '#64748B', marginBottom: 6 }}>
                                    Alternative requested
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => onApproveOption(item.itemId, opt.id, item, opt)}
                                    style={{
                                      background: 'none',
                                      border: 'none',
                                      color: '#0B4F9C',
                                      fontSize: 11.5,
                                      fontWeight: 700,
                                      cursor: 'pointer',
                                      padding: 0,
                                    }}
                                  >
                                    Re-evaluate this option
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div style={{ background: '#F8FAFC', borderRadius: 12, padding: 22, textAlign: 'center', border: '1.5px dashed #CBD5E1' }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)', marginBottom: 4 }}>
                        Shopper is selecting options in the market...
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
                        Photos and prices from the store will appear here as items are found.
                      </div>
                    </div>
                  )}
                    </>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="card pad" style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-dim)' }}>
              No items found for this slot session.
            </div>
          )}
        </div>

        {/* Column 2: Wallet Debit Summary & Slot Completion */}
        <div style={{ display: 'grid', gap: 20, alignContent: 'start' }}>
          <div className="live-tally-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div className="live-tally-title">Session Running Tally</div>
              <span className="live-status-badge">
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: isSessionFinished || allMarketPurchased ? '#16A34A' : '#0284C7' }}></span>
                {isSessionFinished || allMarketPurchased ? 'Completed' : 'Live Sync'}
              </span>
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
              <div className="live-tally-row">
                <span>Approved Items</span>
                <span style={{ fontWeight: 700, color: 'var(--text)' }}>
                  {approvedProductsCount} of {marketProducts.length} product{marketProducts.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="live-tally-row">
                <span>Store Purchase &amp; Packing</span>
                <span style={{ color: purchasedProductsCount > 0 ? '#16A34A' : '#64748B', fontWeight: 700 }}>
                  {purchasedProductsCount} of {marketProducts.length} bought
                </span>
              </div>
              <div className="live-tally-row">
                <span>Official GST Store Bills</span>
                <span style={{ color: '#16A34A', fontWeight: 600 }}>Included (Verified)</span>
              </div>
              <div className="live-tally-divider" />
              <div className="live-tally-total">
                <span>Debited from Wallet</span>
                <span style={{ color: approvedItemsTotal > 0 ? '#15803D' : '#0A3A6B' }}>
                  ₹{approvedItemsTotal.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {approvedItemsTotal > 0 && (
              <div
                style={{
                  marginTop: 14,
                  background: isSessionFinished || allMarketPurchased ? '#ECFDF5' : '#EFF6FF',
                  border: `1.2px solid ${isSessionFinished || allMarketPurchased ? '#86EFAC' : '#BFDBFE'}`,
                  borderRadius: 12,
                  padding: '10px 12px',
                  fontSize: 12.5,
                  lineHeight: 1.45,
                  color: isSessionFinished || allMarketPurchased ? '#065F46' : '#1E3A8A',
                }}
              >
                <div style={{ fontWeight: 800, marginBottom: 2 }}>
                  {isSessionFinished || allMarketPurchased
                    ? `✓ All Products Completed · ₹${approvedItemsTotal.toLocaleString('en-IN')} Debited`
                    : allMarketApproved
                      ? `✓ ₹${approvedItemsTotal.toLocaleString('en-IN')} Debited from Visasra Money`
                      : `₹${approvedItemsTotal.toLocaleString('en-IN')} Debited so far`}
                </div>
                <div>
                  {isSessionFinished || allMarketPurchased
                    ? 'Money has been debited from your Visasra Wallet, all products are purchased, and this slot has ended.'
                    : allMarketApproved
                      ? 'Money has been debited from your wallet for every approved item. Your shopper is completing store billing & packing.'
                      : `Approve remaining ${Math.max(0, marketProducts.length - approvedProductsCount)} item(s) as your shopper shares options.`}
                </div>
              </div>
            )}

            <div style={{ marginTop: 14, background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 12, padding: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 12.5, color: 'var(--text-dim)' }}>Remaining Wallet Balance: <b style={{ color: '#071D3A' }}>₹{Number(user.walletBalance || 0).toLocaleString('en-IN')}</b></span>
              <button type="button" className="btn btn-sm btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} onClick={() => onNavigate('wallet')}>+ Top Up</button>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              style={{
                width: '100%',
                marginTop: 16,
                justifyContent: 'center',
                padding: '12px 18px',
                fontSize: 14,
                fontWeight: 800,
                background: isSessionFinished || allMarketPurchased ? '#15803D' : undefined,
                borderColor: isSessionFinished || allMarketPurchased ? '#15803D' : undefined,
              }}
              onClick={() => {
                if (approvedItemsTotal > 0 || isSessionFinished || allMarketPurchased) {
                  setSlotFinishSummaryOpen(true);
                  if (isSessionFinished || allMarketPurchased) {
                    showToast(`₹${approvedItemsTotal.toLocaleString('en-IN')} debited from wallet. All products completed & slot ended!`);
                  } else {
                    showToast(`₹${approvedItemsTotal.toLocaleString('en-IN')} has been debited from your Visasra Wallet.`);
                  }
                } else {
                  onNavigate('orders');
                }
              }}
            >
              {isSessionFinished || allMarketPurchased
                ? '✓ All Products Completed · End Slot →'
                : allMarketApproved
                  ? '✓ Done Approving · Confirm & End Slot →'
                  : approvedProductsCount > 0
                    ? 'Confirm Wallet Debit & View Order →'
                    : 'Back to Orders & Tracking →'}
            </button>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 10, fontSize: 11.5, color: 'var(--text-dim)' }}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
              Paid directly from Visasra Money · Authentic Store Bills
            </div>
          </div>
        </div>
      </div>

      {/* Full-Screen Image Lightbox Modal */}
      {lightboxImg && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(3, 10, 20, 0.88)',
            backdropFilter: 'blur(8px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
          onClick={() => setLightboxImg(null)}
        >
          <div
            style={{
              position: 'relative',
              maxWidth: 760,
              width: '100%',
              maxHeight: '92vh',
              display: 'flex',
              flexDirection: 'column',
              background: '#071D3A',
              borderRadius: 20,
              overflow: 'hidden',
              boxShadow: '0 30px 70px rgba(0, 0, 0, 0.6)',
              border: '1px solid rgba(255, 255, 255, 0.15)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '14px 20px',
                background: '#0A254A',
                borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              <div style={{ color: '#fff', fontSize: 14, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '80%' }}>
                {lightboxImg.title}
              </div>
              <button
                type="button"
                onClick={() => setLightboxImg(null)}
                style={{
                  background: 'rgba(255, 255, 255, 0.15)',
                  border: 'none',
                  color: '#fff',
                  width: 32,
                  height: 32,
                  borderRadius: '50%',
                  cursor: 'pointer',
                  fontSize: 16,
                  display: 'grid',
                  placeItems: 'center',
                }}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <div
              style={{
                width: '100%',
                flex: 1,
                maxHeight: 'calc(92vh - 120px)',
                overflow: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: '#030A14',
                padding: 16,
              }}
            >
              <img
                src={(lightboxImg.images && lightboxImg.images[lightboxImg.activeIdx || 0]) || lightboxImg.src}
                alt={lightboxImg.title}
                style={{
                  maxWidth: '100%',
                  maxHeight: '70vh',
                  objectFit: 'contain',
                  borderRadius: 10,
                }}
              />
            </div>

            {lightboxImg.images && lightboxImg.images.length > 1 && (
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', padding: '10px 16px', background: '#071D3A' }}>
                {lightboxImg.images.map((u, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setLightboxImg((prev) => (prev ? { ...prev, src: u, activeIdx: idx } : prev))}
                    style={{
                      width: 48,
                      height: 48,
                      padding: 0,
                      borderRadius: 8,
                      overflow: 'hidden',
                      border: (lightboxImg.activeIdx || 0) === idx ? '2px solid #38BDF8' : '1px solid rgba(255,255,255,0.2)',
                      cursor: 'pointer',
                      background: '#0A254A',
                    }}
                  >
                    <img src={u} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  </button>
                ))}
              </div>
            )}

            {lightboxImg.price && (
              <div
                style={{
                  width: '100%',
                  padding: '12px 20px',
                  background: '#0A254A',
                  borderTop: '1px solid rgba(255, 255, 255, 0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ color: '#94A3B8', fontSize: 13 }}>Verified In-Store Sample</span>
                <span style={{ color: '#60A5FA', fontSize: 18, fontWeight: 800 }}>₹{lightboxImg.price.toLocaleString('en-IN')}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Rejection Reason Modal (Shared Directly with Shopper & Admin) */}
      {rejectPrompt && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.72)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setRejectPrompt(null)}
        >
          <div
            style={{
              background: '#FFFFFF',
              borderRadius: 18,
              maxWidth: 440,
              width: '100%',
              padding: 20,
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.25)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: 16, fontWeight: 800, color: '#071D3A' }}>
              Request a different option for {rejectPrompt.itemName}
            </div>
            <div style={{ fontSize: 12.5, color: '#64748B', marginTop: 4 }}>
              Tell your shopper what you want instead so they can source an exact match.
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
              {[
                'Different color',
                'Different size / weight',
                'Lower price option',
                'Different design / style',
              ].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setRejectReasonText(chip)}
                  style={{
                    fontSize: 11.5,
                    fontWeight: 600,
                    padding: '5px 10px',
                    borderRadius: 999,
                    border: rejectReasonText === chip ? '1.5px solid #0B4F9C' : '1px solid #CBD5E1',
                    background: rejectReasonText === chip ? '#EFF6FF' : '#F8FAFC',
                    color: rejectReasonText === chip ? '#0B4F9C' : '#334155',
                    cursor: 'pointer',
                  }}
                >
                  {chip}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={rejectReasonText}
              onChange={(e) => setRejectReasonText(e.target.value)}
              placeholder='e.g. "Need the 1 kg box with almonds, not the 500 g box."'
              style={{
                width: '100%',
                marginTop: 12,
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid #CBD5E1',
                fontSize: 13,
                boxSizing: 'border-box',
                fontFamily: 'inherit',
              }}
            />
            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              <button
                type="button"
                onClick={() => setRejectPrompt(null)}
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  borderRadius: 10,
                  border: '1px solid #CBD5E1',
                  background: '#FFFFFF',
                  color: '#334155',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onRejectOption(rejectPrompt.itemId, rejectPrompt.optionId, rejectReasonText.trim());
                  setRejectPrompt(null);
                  setRejectReasonText('');
                }}
                style={{
                  flex: 1.5,
                  padding: '10px 14px',
                  borderRadius: 10,
                  border: 'none',
                  background: '#B91C1C',
                  color: '#FFFFFF',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Send Change Request
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Wallet Debit & Slot Completion Summary Modal */}
      {slotFinishSummaryOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(7, 29, 58, 0.58)',
            backdropFilter: 'blur(4px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 18,
          }}
          onClick={() => setSlotFinishSummaryOpen(false)}
        >
          <div
            style={{
              background: '#FFFFFF',
              borderRadius: 20,
              maxWidth: 440,
              width: '100%',
              padding: 24,
              boxShadow: '0 24px 60px rgba(7, 29, 58, 0.25)',
              textAlign: 'center',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: '50%',
                background: '#DCFCE7',
                color: '#15803D',
                display: 'grid',
                placeItems: 'center',
                margin: '0 auto 14px',
              }}
            >
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>

            <h3 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 800, color: '#071D3A', fontFamily: 'var(--font-display, serif)' }}>
              ₹{approvedItemsTotal.toLocaleString('en-IN')} Debited from Wallet
            </h3>
            <p style={{ margin: '0 0 18px', fontSize: 13.5, color: '#475569', lineHeight: 1.55 }}>
              {isSessionFinished || allMarketPurchased
                ? `Money has been debited from your Visasra Money wallet across all ${approvedProductsCount} approved product(s). All products are completed and your shopping slot has ended.`
                : `Money has been debited from your Visasra Money wallet across ${approvedProductsCount} of ${marketProducts.length} product(s). Your personal shopper is finishing store billing & hub packing to complete this slot.`}
            </p>

            <div
              style={{
                background: '#F8FAFC',
                border: '1px solid #E2E8F0',
                borderRadius: 12,
                padding: '12px 14px',
                display: 'grid',
                gap: 6,
                fontSize: 13,
                marginBottom: 20,
                textAlign: 'left',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748B' }}>Products Completed</span>
                <b style={{ color: '#071D3A' }}>{approvedProductsCount} / {marketProducts.length} approved ({purchasedProductsCount} bought)</b>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748B' }}>Amount Debited</span>
                <b style={{ color: '#15803D' }}>₹{approvedItemsTotal.toLocaleString('en-IN')}</b>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748B' }}>Remaining Wallet Balance</span>
                <b style={{ color: '#071D3A' }}>₹{Number(user.walletBalance || 0).toLocaleString('en-IN')}</b>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, flexDirection: 'column' }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%', padding: '12px 16px', fontSize: 14, fontWeight: 800, borderRadius: 12 }}
                onClick={() => {
                  setSlotFinishSummaryOpen(false);
                  onNavigate('orders');
                }}
              >
                Close Slot &amp; View Orders →
              </button>
              {!isSessionFinished && !allMarketPurchased && (
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ width: '100%', padding: '10px 16px', fontSize: 13, fontWeight: 700, borderRadius: 12 }}
                  onClick={() => setSlotFinishSummaryOpen(false)}
                >
                  Stay in Live Shopping
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
