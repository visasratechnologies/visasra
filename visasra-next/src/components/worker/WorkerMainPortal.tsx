'use client';

import React, { useMemo, useState } from 'react';
import { LiveSession, OrderItem, WorkerNotification, WorkerProfile } from '@/types/worker';
import { WorkerEarnTab } from '@/components/worker/WorkerEarnTab';
import { WorkerProfileTab } from '@/components/worker/WorkerProfileTab';
import WorkerSlotFlow, { SlotSubScreen } from '@/components/worker/WorkerSlotFlow';

export type PortalTab = 'home' | 'slots' | 'earn' | 'profile';

interface WorkerMainPortalProps {
  worker: WorkerProfile;
  sessions: LiveSession[];
  notifications: WorkerNotification[];
  nextPayoutLabel: string;
  greeting: string;
  todayDateStr: string;
  gpsActive: boolean;
  gpsError: string | null;
  uploadingDoc: string | null;
  phaseOf: (s: LiveSession) => string;
  slotDateOf: (slotKey: string) => string;
  onExecAction: (data: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  onRefresh: () => Promise<void>;
  onUploadPhoto: (file: File, docKey: string) => Promise<string | null>;
  onRetryGps: (slotKey?: string | null) => void;
  onSignOut: () => void;
  showToast: (msg: string) => void;
  onMarkNotificationsRead: () => void;
}

function formatClock(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

export default function WorkerMainPortal({
  worker,
  sessions,
  notifications,
  nextPayoutLabel,
  greeting,
  gpsError,
  uploadingDoc,
  phaseOf,
  onExecAction,
  onRefresh,
  onUploadPhoto,
  onRetryGps,
  onSignOut,
  showToast,
  onMarkNotificationsRead,
}: WorkerMainPortalProps) {
  const [activeTab, setActiveTab] = useState<PortalTab>('home');
  const [slotsFilter, setSlotsFilter] = useState<'upcoming' | 'live' | 'done'>('upcoming');
  const [showNotifications, setShowNotifications] = useState(false);

  // When non-null, user is inside Screens 03..13 (WorkerSlotFlow)
  const [activeSlotKey, setActiveSlotKey] = useState<string | null>(null);
  const [slotInitialSub, setSlotInitialSub] = useState<SlotSubScreen | undefined>(undefined);
  const [slotInitialItemId, setSlotInitialItemId] = useState<string | null>(null);
  const [acceptingKey, setAcceptingKey] = useState<string | null>(null);

  const mySessions = useMemo(
    () => sessions.filter((s) => s.workerId === worker.id),
    [sessions, worker.id]
  );

  const openSlots = useMemo(
    () => sessions.filter((s) => !s.workerId && phaseOf(s) === 'open'),
    [sessions, phaseOf]
  );

  const liveSessions = useMemo(
    () =>
      mySessions.filter((s) => {
        const p = phaseOf(s);
        return p === 'shopping' || p === 'handover';
      }),
    [mySessions, phaseOf]
  );

  const upcomingBooked = useMemo(
    () => mySessions.filter((s) => phaseOf(s) === 'booked'),
    [mySessions, phaseOf]
  );

  const doneSessions = useMemo(
    () => mySessions.filter((s) => phaseOf(s) === 'done'),
    [mySessions, phaseOf]
  );

  const activeLiveSlot = liveSessions[0] || null;

  // Immediate action items for the shopper
  const actionItems = useMemo(() => {
    const list: {
      session: LiveSession;
      item: OrderItem;
      type: 'qr' | 'buy' | 'redo';
      subScreen: SlotSubScreen;
    }[] = [];

    mySessions
      .filter((s) => phaseOf(s) !== 'done')
      .forEach((s) => {
        (s.order?.items || []).forEach((it) => {
          if (it.status === 'approved') {
            if (!it.shopPaymentStatus || it.shopPaymentStatus === 'none') {
              list.push({ session: s, item: it, type: 'qr', subScreen: 'accept-qr' });
            } else if (it.shopPaymentStatus === 'paid' && !it.collectedAt) {
              list.push({ session: s, item: it, type: 'buy', subScreen: 'payments' });
            }
          } else if (it.status === 'needs_options') {
            list.push({ session: s, item: it, type: 'redo', subScreen: 'rejected' });
          }
        });
      });
    return list;
  }, [mySessions, phaseOf]);

  const activeSlotSession = useMemo(
    () => (activeSlotKey ? sessions.find((s) => s.slotKey === activeSlotKey) || null : null),
    [activeSlotKey, sessions]
  );

  const openSlotFlow = (slotKey: string, sub?: SlotSubScreen, itemId?: string | null) => {
    setActiveSlotKey(slotKey);
    setSlotInitialSub(sub);
    setSlotInitialItemId(itemId || null);
    setShowNotifications(false);
  };

  const handleToggleOnline = async () => {
    const nextOnline = worker.status !== 'active';
    const res = await onExecAction({ action: 'toggle_online', isOnline: nextOnline });
    if (res) {
      showToast(nextOnline ? 'You are Online' : 'You are Offline');
      if (nextOnline) onRetryGps(activeLiveSlot?.slotKey);
    }
  };

  const handleAcceptOpenSlot = async (slotKey: string) => {
    setAcceptingKey(slotKey);
    try {
      const res = await onExecAction({ action: 'accept', slotKey });
      if (res) {
        showToast('Slot accepted! Added to My Slots.');
        await onRefresh();
        openSlotFlow(slotKey, 'detail');
      }
    } finally {
      setAcceptingKey(null);
    }
  };

  // Render Screens 03..13 inside WorkerSlotFlow when a slot is open
  if (activeSlotSession) {
    return (
      <div className="w2-viewport">
        <div className="w2-app">
          <WorkerSlotFlow
            session={activeSlotSession}
            allSessions={mySessions}
            initialSubScreen={slotInitialSub}
            initialItemId={slotInitialItemId}
            uploadingDoc={uploadingDoc}
            onUploadPhoto={onUploadPhoto}
            onExecAction={onExecAction}
            onRefresh={onRefresh}
            onExitToSlots={() => {
              setActiveSlotKey(null);
              setSlotInitialSub(undefined);
              setSlotInitialItemId(null);
              setActiveTab('slots');
            }}
            showToast={showToast}
            phaseOf={phaseOf}
          />
        </div>
      </div>
    );
  }

  const firstName = worker.name?.split(' ')[0] || 'Shopper';
  const unreadCount = notifications.filter((n) => !n.read).length + actionItems.length;

  const filteredSlotCards: LiveSession[] =
    slotsFilter === 'live'
      ? liveSessions
      : slotsFilter === 'done'
      ? doneSessions
      : [...upcomingBooked, ...openSlots];

  return (
    <div className="w2-viewport">
      <div className="w2-app">
        {/* Top Bar for Home / Slots / Earn / Profile / Notifications */}
        <header className="w2-topbar">
          {showNotifications ? (
            <>
              <button
                type="button"
                className="w2-back-btn"
                onClick={() => setShowNotifications(false)}
                aria-label="Back"
              >
                ←
              </button>
              <div className="w2-topbar-title">
                <h2>Notifications</h2>
                <p>Live slot &amp; customer alerts</p>
              </div>
            </>
          ) : (
            <>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: '#EFF4FB',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                  overflow: 'hidden',
                }}
              >
                <img src="/logo.png" alt="Visasra" style={{ width: 26, height: 26, objectFit: 'contain' }} />
              </div>
              <div className="w2-topbar-title">
                <h2>
                  {activeTab === 'home'
                    ? `${greeting} ${firstName}`
                    : activeTab === 'slots'
                    ? 'My slots'
                    : activeTab === 'earn'
                    ? 'Earnings'
                    : 'Profile'}
                </h2>
                <p>
                  {activeTab === 'home'
                    ? 'Visasra Shopper · Hyderabad'
                    : activeTab === 'slots'
                    ? `${upcomingBooked.length} booked · ${liveSessions.length} live · ${openSlots.length} open`
                    : activeTab === 'earn'
                    ? nextPayoutLabel
                    : worker.email || worker.phone}
                </p>
              </div>
            </>
          )}

          {/* Online/Offline Pill */}
          <button
            type="button"
            onClick={handleToggleOnline}
            className={`w2-pill ${worker.status === 'active' ? 'w2-pill-green' : 'w2-pill-neutral'}`}
            style={{ border: '1px solid #E3E7EE', cursor: 'pointer', flexShrink: 0 }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: worker.status === 'active' ? '#1B5E20' : '#94A3B8',
              }}
            />
            {worker.status === 'active' ? 'Online' : 'Offline'}
          </button>

          {/* Notification Bell */}
          <button
            type="button"
            onClick={() => {
              onMarkNotificationsRead();
              setShowNotifications((v) => !v);
            }}
            style={{
              width: 36,
              height: 36,
              borderRadius: '50%',
              border: '1px solid var(--w2-border)',
              background: '#fff',
              position: 'relative',
              cursor: 'pointer',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
            aria-label="Notifications"
          >
            <span>🔔</span>
            {unreadCount > 0 && (
              <span
                style={{
                  position: 'absolute',
                  top: -3,
                  right: -3,
                  minWidth: 17,
                  height: 17,
                  borderRadius: 999,
                  background: '#0C4DA2',
                  color: '#fff',
                  fontSize: 10,
                  fontWeight: 700,
                  display: 'grid',
                  placeItems: 'center',
                  padding: '0 4px',
                }}
              >
                {unreadCount}
              </span>
            )}
          </button>
        </header>

        {/* Offline / GPS Alert Strip */}
        {worker.status !== 'active' && (
          <div
            style={{
              background: '#FFF4E5',
              borderBottom: '1px solid #FDBA74',
              padding: '8px 16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              fontSize: 12,
              fontWeight: 600,
              color: '#8A5300',
            }}
          >
            <span>You are Offline · Go Online when ready at the store</span>
            <button
              type="button"
              className="w2-btn w2-btn-primary w2-btn-sm"
              style={{ padding: '5px 10px', fontSize: 11.5 }}
              onClick={handleToggleOnline}
            >
              Go Online
            </button>
          </div>
        )}

        {worker.status === 'active' && gpsError && (
          <div
            style={{
              background: '#FEF3C7',
              borderBottom: '1px solid #FDE68A',
              padding: '8px 16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              fontSize: 12,
              fontWeight: 600,
              color: '#92400E',
            }}
          >
            <span>{gpsError}</span>
            <button
              type="button"
              className="w2-btn w2-btn-outline w2-btn-sm"
              style={{ padding: '4px 10px', fontSize: 11.5 }}
              onClick={() => onRetryGps(activeLiveSlot?.slotKey)}
            >
              Retry GPS
            </button>
          </div>
        )}

        {/* Main Scrollable Content */}
        <div className="w2-scroll">
          {/* NOTIFICATIONS DRAWER SCREEN */}
          {showNotifications ? (
            <>
              {actionItems.length > 0 && (
                <>
                  <div className="w2-section-hd">
                    <span>Action Required ({actionItems.length})</span>
                  </div>
                  {actionItems.map((act) => (
                    <div
                      key={`${act.session.slotKey}-${act.item.id}-${act.type}`}
                      className={`w2-card ${act.type === 'redo' ? 'rejected' : 'accepted'}`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => openSlotFlow(act.session.slotKey, act.subScreen, act.item.id)}
                    >
                      <div style={{ fontWeight: 700, fontSize: 14 }}>
                        {act.type === 'qr'
                          ? 'Customer accepted — Upload Shop QR'
                          : act.type === 'buy'
                          ? 'Admin paid shop — Collect item'
                          : 'Customer rejected — Source replacement'}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--w2-muted)', marginTop: 3 }}>
                        {act.item.name} · #{act.session.order?.orderNumber || act.session.slotKey}
                      </div>
                    </div>
                  ))}
                </>
              )}

              <div className="w2-section-hd">
                <span>Recent Updates</span>
              </div>
              {notifications.length === 0 && actionItems.length === 0 ? (
                <div className="w2-card" style={{ textAlign: 'center', color: 'var(--w2-muted)' }}>
                  No alerts yet. Real-time customer approvals and admin payouts appear here.
                </div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className="w2-card"
                    style={{ cursor: n.slotKey ? 'pointer' : 'default' }}
                    onClick={() => n.slotKey && openSlotFlow(n.slotKey, 'live', n.itemId || null)}
                  >
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{n.name}</div>
                    {n.when && (
                      <div style={{ fontSize: 12, color: 'var(--w2-muted)', marginTop: 2 }}>{n.when}</div>
                    )}
                  </div>
                ))
              )}
            </>
          ) : activeTab === 'home' ? (
            /* ============================================================
               01 · HOME SCREEN
            ============================================================ */
            <>
              {/* Active Live Slot Hero */}
              {activeLiveSlot ? (
                <div className="w2-hero-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="w2-pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#fff' }}>
                      ● {phaseOf(activeLiveSlot) === 'handover' ? 'Handover pending' : 'Live slot active'}
                    </span>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>
                      #{(activeLiveSlot.order?.orderNumber || activeLiveSlot.slotKey)}
                    </span>
                  </div>
                  <h3 style={{ margin: '10px 0 4px', fontSize: 18, fontWeight: 700 }}>
                    {activeLiveSlot.user?.name || 'Customer'}
                  </h3>
                  <div style={{ fontSize: 13, opacity: 0.9 }}>
                    {activeLiveSlot.order?.items?.length || 0} items ·{' '}
                    {activeLiveSlot.onlineStartedAt && activeLiveSlot.windowEndsAt
                      ? `${formatClock(activeLiveSlot.onlineStartedAt)} – ${formatClock(activeLiveSlot.windowEndsAt)}`
                      : activeLiveSlot.order?.slotLabel}
                  </div>
                  <button
                    type="button"
                    className="w2-btn"
                    style={{
                      marginTop: 12,
                      width: '100%',
                      background: '#fff',
                      color: '#0C4DA2',
                    }}
                    onClick={() =>
                      openSlotFlow(
                        activeLiveSlot.slotKey,
                        phaseOf(activeLiveSlot) === 'handover' ? 'handover' : 'live'
                      )
                    }
                  >
                    {phaseOf(activeLiveSlot) === 'handover'
                      ? 'Complete Dark Store Handover →'
                      : 'Open live shopping slot →'}
                  </button>
                </div>
              ) : (
                <div className="w2-card" style={{ background: '#EFF4FB', borderColor: '#CFE0F3' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="w2-pill w2-pill-blue">One slot at a time</span>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#0C4DA2' }}>
                      Wallet ₹{Math.round(worker.walletBalance || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#0C4DA2', marginTop: 8 }}>
                    Ready for your next shopping slot
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--w2-muted)', marginTop: 2 }}>
                    Accept a booked slot below, reach the market before start time, and tap Go live inside the store.
                  </div>
                </div>
              )}

              {/* Immediate Action Required */}
              {actionItems.length > 0 && (
                <>
                  <div className="w2-section-hd">
                    <span>Needs your attention ({actionItems.length})</span>
                  </div>
                  {actionItems.slice(0, 3).map((act) => (
                    <div
                      key={`${act.session.slotKey}-${act.item.id}-${act.type}`}
                      className={`w2-card ${act.type === 'redo' ? 'rejected' : 'accepted'}`}
                      style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}
                      onClick={() => openSlotFlow(act.session.slotKey, act.subScreen, act.item.id)}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>
                          {act.type === 'qr'
                            ? 'Send Shop QR to Admin'
                            : act.type === 'buy'
                            ? 'Admin Paid · Collect item'
                            : 'Rejected · Source new'}
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--w2-muted)', marginTop: 2 }}>
                          {act.item.name} · #{act.session.order?.orderNumber || act.session.slotKey}
                        </div>
                      </div>
                      <span style={{ fontWeight: 700, color: '#0C4DA2' }}>→</span>
                    </div>
                  ))}
                </>
              )}

              {/* Booked / Upcoming Slots */}
              <div className="w2-section-hd">
                <span>Assigned slots ({upcomingBooked.length})</span>
                <button
                  type="button"
                  onClick={() => setActiveTab('slots')}
                  style={{ border: 'none', background: 'none', color: '#0C4DA2', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
                >
                  See all →
                </button>
              </div>

              {upcomingBooked.length === 0 ? (
                <div className="w2-card" style={{ color: 'var(--w2-muted)', fontSize: 13 }}>
                  No upcoming booked slots assigned yet.
                </div>
              ) : (
                upcomingBooked.map((s) => {
                  const tier = (s.slotTier || s.order?.slotTier || 'local').toLowerCase();
                  return (
                    <div
                      key={s.slotKey}
                      className="w2-card"
                      style={{ cursor: 'pointer' }}
                      onClick={() => openSlotFlow(s.slotKey, 'detail')}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span className={`w2-pill ${tier === 'premium' ? 'w2-pill-premium' : 'w2-pill-local'}`}>
                          {tier === 'premium' ? 'Premium' : 'Local'}
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--w2-muted)' }}>
                          {s.order?.slotDate} · {s.order?.slotLabel}
                        </span>
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 15.5, marginTop: 8 }}>
                        {s.user?.name || 'Customer'} · #{s.order?.orderNumber || s.slotKey}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--w2-muted)', marginTop: 3 }}>
                        {tier === 'premium' && s.storeName
                          ? `Store: ${s.storeName}`
                          : 'Any shop in Hyderabad'}{' '}
                        · {s.order?.items?.length || 0} items
                      </div>
                    </div>
                  );
                })
              )}

              {/* Open Market Slots */}
              {openSlots.length > 0 && (
                <>
                  <div className="w2-section-hd">
                    <span>Available slots to claim ({openSlots.length})</span>
                  </div>
                  {openSlots.map((s) => {
                    const tier = (s.slotTier || s.order?.slotTier || 'local').toLowerCase();
                    return (
                      <div key={s.slotKey} className="w2-card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <span className={`w2-pill ${tier === 'premium' ? 'w2-pill-premium' : 'w2-pill-local'}`}>
                            {tier === 'premium' ? 'Premium' : 'Local'}
                          </span>
                          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--w2-muted)' }}>
                            {s.order?.slotDate} · {s.order?.slotLabel}
                          </span>
                        </div>
                        <div style={{ fontWeight: 700, fontSize: 15.5, marginTop: 8 }}>
                          {s.user?.name || 'Customer'} · {s.order?.items?.length || 0} items
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--w2-muted)', marginTop: 2 }}>
                          {tier === 'premium' && s.storeName ? `Preferred store: ${s.storeName}` : 'Flexible market in Hyderabad'}
                        </div>
                        <button
                          type="button"
                          className="w2-btn w2-btn-primary w2-btn-sm"
                          style={{ width: '100%', marginTop: 10 }}
                          disabled={acceptingKey === s.slotKey}
                          onClick={() => handleAcceptOpenSlot(s.slotKey)}
                        >
                          {acceptingKey === s.slotKey ? 'Claiming slot...' : 'Accept slot'}
                        </button>
                      </div>
                    );
                  })}
                </>
              )}
            </>
          ) : activeTab === 'slots' ? (
            /* ============================================================
               02 · MY SLOTS SCREEN
            ============================================================ */
            <>
              <div className="w2-seg" style={{ marginBottom: 14 }}>
                <button
                  type="button"
                  className={`w2-seg-btn ${slotsFilter === 'upcoming' ? 'active' : ''}`}
                  onClick={() => setSlotsFilter('upcoming')}
                >
                  Upcoming ({upcomingBooked.length + openSlots.length})
                </button>
                <button
                  type="button"
                  className={`w2-seg-btn ${slotsFilter === 'live' ? 'active' : ''}`}
                  onClick={() => setSlotsFilter('live')}
                >
                  Live ({liveSessions.length})
                </button>
                <button
                  type="button"
                  className={`w2-seg-btn ${slotsFilter === 'done' ? 'active' : ''}`}
                  onClick={() => setSlotsFilter('done')}
                >
                  Done ({doneSessions.length})
                </button>
              </div>

              {filteredSlotCards.length === 0 ? (
                <div className="w2-card" style={{ textAlign: 'center', color: 'var(--w2-muted)', padding: '24px 16px' }}>
                  <div style={{ fontWeight: 700, color: 'var(--w2-ink)', marginBottom: 4 }}>
                    No {slotsFilter} slots
                  </div>
                  <div style={{ fontSize: 13 }}>
                    {slotsFilter === 'live'
                      ? 'Open an Upcoming slot and tap Go live inside the store.'
                      : 'New slots assigned by Visasra appear here automatically.'}
                  </div>
                </div>
              ) : (
                filteredSlotCards.map((s) => {
                  const tier = (s.slotTier || s.order?.slotTier || 'local').toLowerCase();
                  const p = phaseOf(s);
                  const isOpen = !s.workerId;
                  return (
                    <div
                      key={s.slotKey}
                      className="w2-card"
                      style={{ cursor: isOpen ? 'default' : 'pointer' }}
                      onClick={() => {
                        if (!isOpen) {
                          openSlotFlow(
                            s.slotKey,
                            p === 'handover' ? 'handover' : p === 'shopping' ? 'live' : 'detail'
                          );
                        }
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <span className={`w2-pill ${tier === 'premium' ? 'w2-pill-premium' : 'w2-pill-local'}`}>
                            {tier === 'premium' ? 'Premium' : 'Local'}
                          </span>
                          <span
                            className={`w2-pill ${
                              p === 'done'
                                ? 'w2-pill-green'
                                : p === 'shopping' || p === 'handover'
                                ? 'w2-pill-green'
                                : isOpen
                                ? 'w2-pill-amber'
                                : 'w2-pill-blue'
                            }`}
                          >
                            {isOpen
                              ? 'Open to claim'
                              : p === 'handover'
                              ? 'Handover'
                              : p === 'shopping'
                              ? 'Live'
                              : p === 'done'
                              ? 'Completed'
                              : 'Booked'}
                          </span>
                        </div>
                        <span style={{ fontSize: 12, color: 'var(--w2-muted)', fontWeight: 600 }}>
                          {s.order?.slotDate}
                        </span>
                      </div>

                      <div style={{ fontWeight: 700, fontSize: 16, marginTop: 8 }}>
                        {s.user?.name || 'Customer'} · #{s.order?.orderNumber || s.slotKey}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--w2-muted)', marginTop: 3 }}>
                        {s.onlineStartedAt && s.windowEndsAt
                          ? `${formatClock(s.onlineStartedAt)} – ${formatClock(s.windowEndsAt)}`
                          : s.order?.slotLabel}{' '}
                        · {s.order?.items?.length || 0} item(s)
                      </div>
                      {(s.lateMinutes || 0) > 0 && (
                        <div style={{ marginTop: 6 }}>
                          <span className="w2-pill w2-pill-amber">+{s.lateMinutes}m late start</span>
                        </div>
                      )}

                      {isOpen ? (
                        <button
                          type="button"
                          className="w2-btn w2-btn-primary w2-btn-sm"
                          style={{ width: '100%', marginTop: 10 }}
                          disabled={acceptingKey === s.slotKey}
                          onClick={() => handleAcceptOpenSlot(s.slotKey)}
                        >
                          {acceptingKey === s.slotKey ? 'Accepting...' : 'Accept slot'}
                        </button>
                      ) : (
                        <div style={{ marginTop: 8, fontSize: 12.5, fontWeight: 700, color: '#0C4DA2' }}>
                          {p === 'handover'
                            ? 'Enter Dark Store OTP →'
                            : p === 'shopping'
                            ? 'Open Live Slot →'
                            : p === 'done'
                            ? 'View Completed Summary →'
                            : 'Open Slot Details →'}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </>
          ) : activeTab === 'earn' ? (
            /* ============================================================
               14 · EARNINGS
            ============================================================ */
            <WorkerEarnTab
              worker={worker}
              sessions={mySessions}
              nextPayoutLabel={nextPayoutLabel}
              onExecAction={onExecAction}
              showToast={showToast}
              phaseOf={phaseOf}
            />
          ) : (
            /* ============================================================
               PROFILE TAB
            ============================================================ */
            <WorkerProfileTab
              worker={worker}
              onExecAction={onExecAction}
              onSignOut={onSignOut}
              showToast={showToast}
            />
          )}
        </div>

        {/* Sticky 4-Tab Bottom Navigation Bar */}
        <nav className="w2-bottom-nav">
          <button
            type="button"
            className={`w2-nav-btn ${activeTab === 'home' && !showNotifications ? 'active' : ''}`}
            onClick={() => {
              setShowNotifications(false);
              setActiveTab('home');
            }}
          >
            <span className="w2-nav-ic">🏠</span>
            <span>Home</span>
          </button>
          <button
            type="button"
            className={`w2-nav-btn ${activeTab === 'slots' && !showNotifications ? 'active' : ''}`}
            onClick={() => {
              setShowNotifications(false);
              setActiveTab('slots');
            }}
          >
            <span className="w2-nav-ic" style={{ position: 'relative' }}>
              📋
              {(liveSessions.length + actionItems.length) > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: -4,
                    right: -8,
                    minWidth: 16,
                    height: 16,
                    borderRadius: 999,
                    background: '#0C4DA2',
                    color: '#fff',
                    fontSize: 10,
                    fontWeight: 700,
                    display: 'grid',
                    placeItems: 'center',
                    padding: '0 4px',
                  }}
                >
                  {liveSessions.length + actionItems.length}
                </span>
              )}
            </span>
            <span>My slots</span>
          </button>
          <button
            type="button"
            className={`w2-nav-btn ${activeTab === 'earn' && !showNotifications ? 'active' : ''}`}
            onClick={() => {
              setShowNotifications(false);
              setActiveTab('earn');
            }}
          >
            <span className="w2-nav-ic">₹</span>
            <span>Earnings</span>
          </button>
          <button
            type="button"
            className={`w2-nav-btn ${activeTab === 'profile' && !showNotifications ? 'active' : ''}`}
            onClick={() => {
              setShowNotifications(false);
              setActiveTab('profile');
            }}
          >
            <span className="w2-nav-ic">👤</span>
            <span>Profile</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
