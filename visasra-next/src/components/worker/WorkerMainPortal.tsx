'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { LiveSession, OrderItem, WorkerNotification, WorkerProfile } from '@/types/worker';
import { WorkerEarnTab } from '@/components/worker/WorkerEarnTab';
import { WorkerProfileTab } from '@/components/worker/WorkerProfileTab';
import { LoadingImage } from '@/components/ui/LoadingImage';
import WorkerSlotFlow, { SlotSubScreen } from '@/components/worker/WorkerSlotFlow';

export type PortalTab = 'home' | 'slots' | 'earn' | 'profile';

interface WorkerMainPortalProps {
  worker: WorkerProfile;
  sessions: LiveSession[];
  notifications: WorkerNotification[];
  nextPayoutLabel: string;
  greeting: string;
  todayDateStr: string;
  isLoadingJobs?: boolean;
  isSyncingJobs?: boolean;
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

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parseSlotStartDate(slotDate?: string, slotLabel?: string): Date | null {
  if (!slotDate || !slotLabel) return null;
  const m = slotLabel.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
  if (!m) return null;
  let hr = parseInt(m[1], 10);
  const min = parseInt(m[2] || '0', 10);
  const mer = m[3].toUpperCase();
  if (mer === 'PM' && hr < 12) hr += 12;
  if (mer === 'AM' && hr === 12) hr = 0;
  const [y, mo, d] = slotDate.split('-').map(Number);
  if (!y || !mo || !d) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  const parsed = new Date(`${y}-${pad(mo)}-${pad(d)}T${pad(hr)}:${pad(min)}:00+05:30`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatSlotStartTime(slotLabel?: string): string {
  if (!slotLabel) return '11:00 AM';
  const m = slotLabel.match(/(\d{1,2}(?::\d{2})?\s*(?:AM|PM))/i);
  return m ? m[1].replace(/\s+/g, ' ').toUpperCase() : slotLabel;
}

function formatDayAndTime(slotDate?: string, slotLabel?: string, todayIsoStr?: string): {
  headline: string;
  shortDate: string;
  startsIn: string;
} {
  const timeStr = formatSlotStartTime(slotLabel);
  if (!slotDate) return { headline: timeStr, shortDate: '', startsIn: '' };

  const [y, m, d] = slotDate.split('-').map(Number);
  const dateObj = new Date(y, (m || 1) - 1, d || 1);
  const shortDate = `${MONTHS[dateObj.getMonth()]} ${dateObj.getDate()}`;

  const now = new Date();
  const todayStr = todayIsoStr || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const tom = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomStr = `${tom.getFullYear()}-${String(tom.getMonth() + 1).padStart(2, '0')}-${String(tom.getDate()).padStart(2, '0')}`;

  const dayWord =
    slotDate === todayStr
      ? 'Today'
      : slotDate === tomStr
      ? 'Tomorrow'
      : DAYS[dateObj.getDay()];

  const startDt = parseSlotStartDate(slotDate, slotLabel);
  let startsIn = '';
  if (startDt) {
    const diffMs = startDt.getTime() - Date.now();
    if (diffMs > 0) {
      const totalMins = Math.floor(diffMs / 60000);
      const hrs = Math.floor(totalMins / 60);
      const mins = totalMins % 60;
      startsIn = hrs > 0 ? `Starts in ${hrs} h ${mins} min` : `Starts in ${mins} min`;
    } else {
      startsIn = 'Ready to start';
    }
  }

  return { headline: `${dayWord}, ${timeStr}`, shortDate, startsIn };
}

function budgetRangeOf(items?: OrderItem[]): string {
  if (!items || items.length === 0) return '₹0';
  const minSum = items.reduce((s, i) => s + (i.estMin || 0) * (i.qty || 1), 0);
  const maxSum = items.reduce((s, i) => s + (i.estMax || i.estMin || 0) * (i.qty || 1), 0);
  if (minSum === maxSum) return `₹${Math.round(maxSum).toLocaleString('en-IN')}`;
  return `₹${Math.round(minSum).toLocaleString('en-IN')}–₹${Math.round(maxSum).toLocaleString('en-IN')}`;
}

export default function WorkerMainPortal({
  worker,
  sessions,
  notifications,
  nextPayoutLabel,
  greeting,
  todayDateStr,
  isLoadingJobs = false,
  isSyncingJobs = false,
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

  // Active slot workflow view (Screens 03..13)
  const [activeSlotKey, setActiveSlotKey] = useState<string | null>(null);
  const [slotInitialSub, setSlotInitialSub] = useState<SlotSubScreen | undefined>(undefined);
  const [slotInitialItemId, setSlotInitialItemId] = useState<string | null>(null);
  const [acceptingKey, setAcceptingKey] = useState<string | null>(null);

  // Restore tab filter across reloads, but only stay inside an open slot if it is still live/unstarted
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(`visasra_worker_ui_v1_${worker.id}`);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved.activeTab) setActiveTab(saved.activeTab);
      if (saved.slotsFilter) setSlotsFilter(saved.slotsFilter);
      if (typeof saved.activeSlotKey === 'string' && saved.activeSlotKey) {
        const matched = sessions.find((s) => s.slotKey === saved.activeSlotKey);
        if (matched && phaseOf(matched) !== 'done') {
          setActiveSlotKey(saved.activeSlotKey);
        }
      }
    } catch {}
  }, [worker.id]);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        `visasra_worker_ui_v1_${worker.id}`,
        JSON.stringify({ activeTab, slotsFilter, activeSlotKey })
      );
    } catch {}
  }, [worker.id, activeTab, slotsFilter, activeSlotKey]);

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
  const heroSlot = activeLiveSlot || upcomingBooked[0] || openSlots[0] || null;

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
      showToast(nextOnline ? 'Status set to Ready' : 'Status set to Offline');
      if (nextOnline) onRetryGps(activeLiveSlot?.slotKey);
    }
  };

  const handleAcceptOpenSlot = async (slotKey: string) => {
    setAcceptingKey(slotKey);
    try {
      const res = await onExecAction({ action: 'accept', slotKey });
      if (res) {
        showToast('Slot accepted');
        await onRefresh();
        openSlotFlow(slotKey, 'detail');
      }
    } finally {
      setAcceptingKey(null);
    }
  };

  // Screens 03..13 (WorkerSlotFlow)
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

  const upcomingCount = upcomingBooked.length + openSlots.length;
  const filteredSlotCards: LiveSession[] =
    slotsFilter === 'live'
      ? liveSessions
      : slotsFilter === 'done'
      ? doneSessions
      : [...upcomingBooked, ...openSlots];

  const heroMeta = heroSlot
    ? formatDayAndTime(heroSlot.order?.slotDate, heroSlot.order?.slotLabel, todayDateStr)
    : null;
  const heroTier = heroSlot ? (heroSlot.slotTier || heroSlot.order?.slotTier || 'local').toLowerCase() : 'local';
  const heroDuration = heroSlot?.slotDurationHours || 3;
  const unreadNotifCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="w2-viewport">
      <div className="w2-app">
        {/* ============================================================
            HEADER BAR PER SCREEN (Matches Redesign Screenshots 01, 02, 14)
        ============================================================ */}
        {showNotifications ? (
          <header className="w2-topbar">
            <button
              type="button"
              className="w2-back-btn"
              onClick={() => setShowNotifications(false)}
              aria-label="Back"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#14213D" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </button>
            <div className="w2-topbar-title">
              <h2>Notifications</h2>
              <p>Live slot &amp; payment alerts</p>
            </div>
          </header>
        ) : activeTab === 'home' ? (
          <header className="w2-topbar" style={{ padding: '20px 20px 14px' }}>
            <img src="/logo.png" alt="Visasra" style={{ height: 30, width: 'auto' }} />
            <div style={{ flex: 1, fontSize: 15, fontWeight: 600, color: '#14213D' }}>
              Visasra Shopper
            </div>
            {isSyncingJobs && sessions.length > 0 && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: '#0C4DA2',
                  background: '#EDF4FF',
                  padding: '4px 8px',
                  borderRadius: 999,
                }}
              >
                Syncing…
              </span>
            )}
            {unreadNotifCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  onMarkNotificationsRead();
                  setShowNotifications(true);
                }}
                style={{
                  border: '1px solid #E3E7EE',
                  background: '#FFFFFF',
                  borderRadius: 999,
                  padding: '5px 9px',
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#0C4DA2',
                  cursor: 'pointer',
                }}
              >
                {unreadNotifCount} alerts
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleOnline}
              style={{
                border: 0,
                fontSize: 12,
                fontWeight: 600,
                color: worker.status === 'active' ? '#1B5E20' : '#5B6578',
                background: worker.status === 'active' ? '#E8F5E9' : '#EDF0F5',
                padding: '5px 10px',
                borderRadius: 999,
                cursor: 'pointer',
              }}
            >
              {worker.status === 'active' ? 'Ready' : 'Offline'}
            </button>
          </header>
        ) : activeTab === 'slots' ? (
          <header className="w2-topbar col" style={{ padding: '20px 20px 14px' }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: '#14213D' }}>My slots</div>
            <div className="w2-seg" style={{ marginTop: 14 }}>
              <button
                type="button"
                className={`w2-seg-btn ${slotsFilter === 'upcoming' ? 'active' : ''}`}
                onClick={() => setSlotsFilter('upcoming')}
              >
                Upcoming · {upcomingCount}
              </button>
              <button
                type="button"
                className={`w2-seg-btn ${slotsFilter === 'live' ? 'active' : ''}`}
                onClick={() => setSlotsFilter('live')}
              >
                Live · {liveSessions.length}
              </button>
              <button
                type="button"
                className={`w2-seg-btn ${slotsFilter === 'done' ? 'active' : ''}`}
                onClick={() => setSlotsFilter('done')}
              >
                Done · {doneSessions.length}
              </button>
            </div>
          </header>
        ) : activeTab === 'earn' ? (
          <header className="w2-topbar col" style={{ padding: '20px 20px 14px' }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: '#14213D' }}>Earnings</div>
            <div style={{ fontSize: 12, color: '#5B6578', marginTop: 2 }}>
              Paid every Wednesday by direct deposit
            </div>
          </header>
        ) : (
          <header className="w2-topbar col" style={{ padding: '20px 20px 14px' }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: '#14213D' }}>Profile</div>
            <div style={{ fontSize: 12, color: '#5B6578', marginTop: 2 }}>
              {worker.email || worker.phone}
            </div>
          </header>
        )}

        {/* GPS error strip if needed */}
        {worker.status === 'active' && gpsError && !showNotifications && (
          <div
            style={{
              background: '#FFF4E5',
              borderBottom: '1px solid #F5D9A8',
              padding: '8px 20px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              fontSize: 12,
              fontWeight: 600,
              color: '#5D3A00',
            }}
          >
            <span>{gpsError}</span>
            <button
              type="button"
              onClick={() => onRetryGps(activeLiveSlot?.slotKey)}
              style={{
                border: '1px solid #0C4DA2',
                background: '#FFFFFF',
                color: '#0C4DA2',
                borderRadius: 8,
                padding: '4px 10px',
                fontSize: 11.5,
                fontWeight: 600,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              Retry GPS
            </button>
          </div>
        )}

        {/* ============================================================
            SCROLLABLE BODY
        ============================================================ */}
        <div className="w2-scroll has-nav">
          {showNotifications ? (
            <>
              {notifications.length === 0 && actionItems.length === 0 ? (
                <div className="w2-card" style={{ textAlign: 'center', color: '#5B6578', fontSize: 13 }}>
                  No new alerts right now.
                </div>
              ) : (
                <>
                  {actionItems.map((act) => (
                    <div
                      key={`${act.session.slotKey}-${act.item.id}-${act.type}`}
                      className={`w2-card ${act.type === 'redo' ? 'rejected' : 'accepted'}`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => openSlotFlow(act.session.slotKey, act.subScreen, act.item.id)}
                    >
                      <div style={{ fontWeight: 600, fontSize: 14 }}>
                        {act.type === 'qr'
                          ? 'Customer accepted — Send Shop QR'
                          : act.type === 'buy'
                          ? 'Admin paid — Collect item'
                          : 'Rejected — Source replacement'}
                      </div>
                      <div style={{ fontSize: 12, color: '#5B6578', marginTop: 3 }}>
                        {act.item.name} · VIS-{act.session.order?.orderNumber || act.session.slotKey}
                      </div>
                    </div>
                  ))}
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className="w2-card"
                      style={{ cursor: n.slotKey ? 'pointer' : 'default' }}
                      onClick={() => n.slotKey && openSlotFlow(n.slotKey, 'live', n.itemId || null)}
                    >
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{n.name}</div>
                      {n.when && <div style={{ fontSize: 12, color: '#5B6578', marginTop: 2 }}>{n.when}</div>}
                    </div>
                  ))}
                </>
              )}
            </>
          ) : activeTab === 'home' ? (
            /* ============================================================
               01 · HOME (Exact Screenshot 1 Match)
            ============================================================ */
            <>
              <div>
                <div style={{ fontSize: 13, color: '#5B6578' }}>{greeting.replace(/,$/, '')}</div>
                <div style={{ fontSize: 24, fontWeight: 700, marginTop: 2, color: '#14213D' }}>
                  {worker.name || 'Shopper'}
                </div>
              </div>

              {heroSlot && heroMeta ? (
                <div className="w2-hero-card" style={{ marginTop: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        background: heroTier === 'premium' ? '#9B0A5C' : 'rgba(255,255,255,0.2)',
                        color: '#FFFFFF',
                        padding: '4px 10px',
                        borderRadius: 999,
                      }}
                    >
                      {heroTier === 'premium' ? 'Premium slot' : 'Local slot'}
                    </span>
                    <span style={{ fontSize: 12, opacity: 0.85 }}>
                      {activeLiveSlot
                        ? 'Live right now'
                        : !heroSlot.workerId
                        ? 'Available to claim'
                        : heroMeta.startsIn}
                    </span>
                  </div>

                  <div style={{ fontSize: 22, fontWeight: 700, marginTop: 14 }}>
                    {activeLiveSlot ? 'Live slot active' : heroMeta.headline}
                  </div>
                  <div style={{ fontSize: 14, opacity: 0.9, marginTop: 4 }}>
                    Lasts {heroDuration} hours from your go-live time
                  </div>

                    <div
                      style={{
                        marginTop: 14,
                        background: 'rgba(255,255,255,.12)',
                        borderRadius: 12,
                        padding: 12,
                        fontSize: 13,
                        lineHeight: 1.45,
                      }}
                    >
                      {heroTier === 'premium' && heroSlot.storeName ? (
                        <>
                          Preferred store: {heroSlot.storeName}
                          <br />
                          Be at the store before {formatSlotStartTime(heroSlot.order?.slotLabel)}
                        </>
                      ) : (
                        <>
                          Any local shop in Hyderabad
                          <br />
                          Be at the market before {formatSlotStartTime(heroSlot.order?.slotLabel)}
                        </>
                      )}
                    </div>

                    {Array.isArray(heroSlot.order?.items) && heroSlot.order.items.length > 0 && (
                      <div style={{ display: 'flex', gap: 8, marginTop: 12, overflowX: 'auto', paddingBottom: 2 }}>
                        {heroSlot.order.items.slice(0, 4).map((it) => (
                          <div
                            key={it.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              background: 'rgba(255,255,255,0.14)',
                              borderRadius: 10,
                              padding: '5px 8px',
                              flexShrink: 0,
                              maxWidth: 180,
                            }}
                          >
                            {it.image && (
                              <LoadingImage
                                src={it.image}
                                alt={it.name}
                                loadingText=""
                                style={{ width: 32, height: 32, borderRadius: 6, objectFit: 'cover', flexShrink: 0 }}
                              />
                            )}
                            <span style={{ fontSize: 12, fontWeight: 600, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {it.name}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                  {!heroSlot.workerId ? (
                    <button
                      type="button"
                      disabled={acceptingKey === heroSlot.slotKey}
                      onClick={() => handleAcceptOpenSlot(heroSlot.slotKey)}
                      style={{
                        marginTop: 14,
                        width: '100%',
                        border: 0,
                        borderRadius: 12,
                        padding: 13,
                        background: '#FFFFFF',
                        color: '#0C4DA2',
                        font: 'inherit',
                        fontSize: 15,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {acceptingKey === heroSlot.slotKey ? 'Claiming slot...' : 'Accept slot'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        openSlotFlow(
                          heroSlot.slotKey,
                          phaseOf(heroSlot) === 'handover'
                            ? 'handover'
                            : phaseOf(heroSlot) === 'shopping'
                            ? 'live'
                            : 'detail'
                        )
                      }
                      style={{
                        marginTop: 14,
                        width: '100%',
                        border: 0,
                        borderRadius: 12,
                        padding: 13,
                        background: '#FFFFFF',
                        color: '#0C4DA2',
                        font: 'inherit',
                        fontSize: 15,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {activeLiveSlot ? 'Open live slot' : 'View slot details'}
                    </button>
                  )}
                </div>
              ) : isLoadingJobs ? (
                <div className="w2-hero-card" style={{ marginTop: 4 }}>
                  <div style={{ fontSize: 12, opacity: 0.9 }}>Syncing with Visasra Dispatch</div>
                  <div style={{ fontSize: 20, fontWeight: 700, marginTop: 8 }}>
                    Loading your assigned slots...
                  </div>
                  <div style={{ fontSize: 13, opacity: 0.9, marginTop: 4 }}>
                    Checking scheduled orders and live shopping windows. Please wait a moment.
                  </div>
                </div>
              ) : (
                <div className="w2-hero-card" style={{ marginTop: 4 }}>
                  <div style={{ fontSize: 12, opacity: 0.85 }}>No active slots right now</div>
                  <div style={{ fontSize: 20, fontWeight: 700, marginTop: 8 }}>
                    All caught up
                  </div>
                  <div style={{ fontSize: 13, opacity: 0.9, marginTop: 4 }}>
                    New shopping slots assigned to you will appear right here and under Slots.
                  </div>
                </div>
              )}

              <div
                style={{
                  background: '#FFF4E5',
                  borderRadius: 14,
                  padding: 14,
                  fontSize: 13,
                  lineHeight: 1.5,
                  color: '#5D3A00',
                }}
              >
                <b>One slot at a time.</b> Finish your live slot before you can accept another.
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>
                <div
                  className="w2-card"
                  style={{ borderRadius: 14, padding: 12, cursor: 'pointer' }}
                  onClick={() => {
                    setSlotsFilter('live');
                    setActiveTab('slots');
                  }}
                >
                  <div style={{ fontSize: 12, color: '#5B6578' }}>Live</div>
                  <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }} className="tnum">
                    {isLoadingJobs && sessions.length === 0 ? '—' : liveSessions.length}
                  </div>
                </div>
                <div
                  className="w2-card"
                  style={{ borderRadius: 14, padding: 12, cursor: 'pointer' }}
                  onClick={() => {
                    setSlotsFilter('upcoming');
                    setActiveTab('slots');
                  }}
                >
                  <div style={{ fontSize: 12, color: '#5B6578' }}>Upcoming</div>
                  <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }} className="tnum">
                    {isLoadingJobs && sessions.length === 0 ? '—' : upcomingCount}
                  </div>
                </div>
                <div
                  className="w2-card"
                  style={{ borderRadius: 14, padding: 12, cursor: 'pointer' }}
                  onClick={() => setActiveTab('earn')}
                >
                  <div style={{ fontSize: 12, color: '#5B6578' }}>Paid this week</div>
                  <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }} className="tnum">
                    ₹{Math.round(worker.walletBalance || 0).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              {actionItems.length > 0 && (
                <>
                  <div className="w2-section-hd">Action needed</div>
                  {actionItems.map((act) => (
                    <div
                      key={`${act.session.slotKey}-${act.item.id}-${act.type}`}
                      className={`w2-card ${act.type === 'redo' ? 'rejected' : 'accepted'}`}
                      style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 14 }}
                      onClick={() => openSlotFlow(act.session.slotKey, act.subScreen, act.item.id)}
                    >
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 600 }}>{act.item.name}</div>
                        <div style={{ fontSize: 12, color: '#5B6578', marginTop: 2 }}>
                          {act.type === 'qr'
                            ? 'Accepted · Send shop QR to admin'
                            : act.type === 'buy'
                            ? 'Admin paid · Collect item'
                            : 'Rejected · Source a new item'}
                        </div>
                      </div>
                      <span style={{ fontSize: 13, fontWeight: 600, color: '#0C4DA2' }}>Open</span>
                    </div>
                  ))}
                </>
              )}
            </>
          ) : activeTab === 'slots' ? (
            /* ============================================================
               02 · MY SLOTS (Exact Screenshot 2 Match)
            ============================================================ */
            <>
              {filteredSlotCards.length === 0 ? (
                <div className="w2-card" style={{ textAlign: 'center', color: '#5B6578', padding: '28px 16px' }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: '#14213D', marginBottom: 4 }}>
                    {isLoadingJobs ? `Loading ${slotsFilter} slots...` : `No ${slotsFilter} slots`}
                  </div>
                  <div style={{ fontSize: 13 }}>
                    {isLoadingJobs
                      ? 'Fetching your allocated shopping slots from Visasra Dispatch.'
                      : slotsFilter === 'live'
                      ? 'Open an upcoming slot and tap Go live inside the store.'
                      : 'Assigned and open shopping slots will appear here.'}
                  </div>
                </div>
              ) : (
                filteredSlotCards.map((s) => {
                  const tier = (s.slotTier || s.order?.slotTier || 'local').toLowerCase();
                  const p = phaseOf(s);
                  const isOpen = !s.workerId;
                  const meta = formatDayAndTime(s.order?.slotDate, s.order?.slotLabel, todayDateStr);
                  const dur = s.slotDurationHours || 3;
                  const city = s.order?.shippingAddress?.city;
                  const itemCount = s.order?.items?.length || 0;

                  return (
                    <div
                      key={s.slotKey}
                      className="w2-card"
                      style={{ cursor: 'pointer' }}
                      onClick={() => {
                        openSlotFlow(
                          s.slotKey,
                          p === 'handover' ? 'handover' : p === 'shopping' ? 'live' : 'detail'
                        );
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span className={`w2-pill ${tier === 'premium' ? 'w2-pill-premium' : 'w2-pill-local'}`}>
                          {tier === 'premium' ? 'Premium' : 'Local'}
                        </span>
                        <span style={{ fontSize: 12, color: '#5B6578' }}>
                          {s.order?.orderNumber || s.slotKey}
                        </span>
                      </div>

                      <div style={{ fontSize: 18, fontWeight: 700, marginTop: 12, color: '#14213D' }}>
                        {p === 'shopping' ? 'Live right now' : p === 'handover' ? 'Dark store handover' : meta.headline}
                      </div>
                      <div style={{ fontSize: 13, color: '#5B6578', marginTop: 2 }}>
                        {meta.shortDate} · Lasts {dur} hours from go-live
                      </div>

                      <div style={{ marginTop: 12, fontSize: 13, lineHeight: 1.5, color: '#14213D' }}>
                        <div>
                          Store: {tier === 'premium' && s.storeName ? s.storeName : 'Any local shop in Hyderabad'}
                        </div>
                        <div>
                          Customer: {s.user?.name || 'Customer'}
                          {city ? `, ${city}` : ''}
                        </div>
                      </div>

                      {Array.isArray(s.order?.items) && s.order.items.length > 0 && (
                        <div style={{ display: 'flex', gap: 8, marginTop: 10, overflowX: 'auto', paddingBottom: 2 }}>
                          {s.order.items.slice(0, 4).map((it) => (
                            <div
                              key={it.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 7,
                                background: '#F8FAFC',
                                border: '1px solid #E2E8F0',
                                borderRadius: 10,
                                padding: '5px 8px',
                                flexShrink: 0,
                                maxWidth: 185,
                              }}
                            >
                              {it.image ? (
                                <LoadingImage
                                  src={it.image}
                                  alt={it.name}
                                  loadingText=""
                                  style={{ width: 34, height: 34, borderRadius: 6, objectFit: 'cover', flexShrink: 0 }}
                                />
                              ) : (
                                <div style={{ width: 34, height: 34, borderRadius: 6, background: '#EFF6FF', display: 'grid', placeItems: 'center', fontSize: 10, fontWeight: 700, color: '#0C4DA2', flexShrink: 0 }}>
                                  #{it.qty}
                                </div>
                              )}
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 12, fontWeight: 600, color: '#14213D', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {it.name}
                                </div>
                                <div style={{ fontSize: 11, color: '#5B6578' }}>Qty {it.qty}</div>
                              </div>
                            </div>
                          ))}
                          {s.order.items.length > 4 && (
                            <span style={{ alignSelf: 'center', fontSize: 12, fontWeight: 700, color: '#0C4DA2', flexShrink: 0 }}>
                              +{s.order.items.length - 4} more
                            </span>
                          )}
                        </div>
                      )}

                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginTop: 14,
                          paddingTop: 12,
                          borderTop: '1px solid #EDF0F5',
                          fontSize: 13,
                        }}
                      >
                        <span style={{ color: '#5B6578' }}>
                          {itemCount} {itemCount === 1 ? 'item' : 'items'} · Budget {budgetRangeOf(s.order?.items)}
                        </span>
                        {isOpen ? (
                          <button
                            type="button"
                            disabled={acceptingKey === s.slotKey}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAcceptOpenSlot(s.slotKey);
                            }}
                            style={{
                              border: 0,
                              background: 'none',
                              fontWeight: 600,
                              color: '#0C4DA2',
                              fontSize: 13,
                              cursor: 'pointer',
                              padding: 0,
                            }}
                          >
                            {acceptingKey === s.slotKey ? 'Claiming...' : 'Accept'}
                          </button>
                        ) : (
                          <span style={{ fontWeight: 600, color: '#0C4DA2' }}>Open</span>
                        )}
                      </div>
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

        {/* ============================================================
            BOTTOM NAVIGATION BAR (Exact SVG Icons from Redesign)
        ============================================================ */}
        <nav className="w2-bottom-nav">
          <button
            type="button"
            className={`w2-nav-btn ${activeTab === 'home' && !showNotifications ? 'active' : ''}`}
            onClick={() => {
              setShowNotifications(false);
              setActiveTab('home');
            }}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 11l8-6 8 6v8h-5v-5H9v5H4z" />
            </svg>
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
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="4" y="5" width="16" height="15" rx="2" />
              <path d="M4 10h16M9 3v4M15 3v4" />
            </svg>
            <span>Slots</span>
          </button>

          <button
            type="button"
            className={`w2-nav-btn ${activeTab === 'earn' && !showNotifications ? 'active' : ''}`}
            onClick={() => {
              setShowNotifications(false);
              setActiveTab('earn');
            }}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="6" width="18" height="13" rx="2" />
              <path d="M16 12.5h2" />
            </svg>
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
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 20c1-4 4-6 8-6s7 2 8 6" />
            </svg>
            <span>Profile</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
