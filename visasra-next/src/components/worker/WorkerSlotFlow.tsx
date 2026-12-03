'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LiveSession, OrderItem, ProductOption } from '@/types/worker';

export type SlotSubScreen =
  | 'detail'
  | 'route'
  | 'go-live'
  | 'live'
  | 'item-add'
  | 'waiting'
  | 'rejected'
  | 'accept-qr'
  | 'payments'
  | 'finish'
  | 'handover';

interface WorkerSlotFlowProps {
  session: LiveSession;
  allSessions: LiveSession[];
  initialSubScreen?: SlotSubScreen;
  initialItemId?: string | null;
  uploadingDoc: string | null;
  onUploadPhoto: (file: File, docKey: string) => Promise<string | null>;
  onExecAction: (data: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  onRefresh: () => Promise<void> | void;
  onExitToSlots: () => void;
  showToast: (msg: string) => void;
  phaseOf: (s: LiveSession) => string;
}

const DARK_STORE_NAME = 'Visasra Dark Store';
const DARK_STORE_ADDRESS =
  '324 Lakdikapool DownTown Mall, 4th Floor, Hyderabad, Telangana 500004';

const COLOUR_SWATCHES: { name: string; hex: string }[] = [
  { name: 'Crimson Red', hex: '#C62828' },
  { name: 'Maroon Gold', hex: '#7A1C33' },
  { name: 'Royal Blue', hex: '#0C4DA2' },
  { name: 'Emerald Green', hex: '#1B5E20' },
  { name: 'Mustard Gold', hex: '#D4AF37' },
  { name: 'Blush Pink', hex: '#C2185B' },
  { name: 'Ivory Cream', hex: '#F3EFE0' },
  { name: 'Jet Black', hex: '#111827' },
];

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

function formatCountdown(windowEndsAt?: string | null, nowMs?: number): {
  label: string;
  expired: boolean;
} {
  if (!windowEndsAt) return { label: '--:--:--', expired: false };
  const target = new Date(windowEndsAt).getTime();
  if (Number.isNaN(target)) return { label: '--:--:--', expired: false };
  const diff = Math.max(0, target - (nowMs ?? Date.now()));
  if (diff === 0) return { label: '00:00:00', expired: true };
  const totalSec = Math.floor(diff / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return { label: `${pad(hrs)}:${pad(mins)}:${pad(secs)}`, expired: false };
}

function parseScheduledStartPreview(slotDate?: string, slotLabel?: string): Date | null {
  if (!slotDate || !slotLabel) return null;
  const firstPart = slotLabel.split(/[–-]/)[0]?.trim() || '';
  const m = firstPart.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
  if (!m) return null;
  let hr = parseInt(m[1], 10);
  const min = parseInt(m[2] || '0', 10);
  const meridiem = m[3].toUpperCase();
  if (meridiem === 'PM' && hr < 12) hr += 12;
  if (meridiem === 'AM' && hr === 12) hr = 0;
  const [y, mo, day] = slotDate.split('-').map(Number);
  if (!y || !mo || !day) return null;
  // Treat slot date/time as IST (+05:30)
  const pad = (n: number) => String(n).padStart(2, '0');
  const iso = `${y}-${pad(mo)}-${pad(day)}T${pad(hr)}:${pad(min)}:00+05:30`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getOptionImages(opt: ProductOption): string[] {
  if (Array.isArray(opt.images) && opt.images.length > 0) {
    return opt.images.filter(Boolean);
  }
  return opt.image ? [opt.image] : [];
}

export default function WorkerSlotFlow({
  session,
  allSessions,
  initialSubScreen,
  initialItemId,
  uploadingDoc,
  onUploadPhoto,
  onExecAction,
  onRefresh,
  onExitToSlots,
  showToast,
  phaseOf,
}: WorkerSlotFlowProps) {
  const phase = phaseOf(session);
  const isLive = Boolean(session.onlineStartedAt) || phase === 'shopping' || phase === 'handover';
  const isCompleted = phase === 'done' || Boolean(session.handoverCompletedAt);
  const slotTier = (session.slotTier || session.order?.slotTier || 'local').toLowerCase();
  const isPremium = slotTier === 'premium';
  const items = useMemo(() => session.order?.items || [], [session.order?.items]);

  const computeDefaultSubScreen = (): SlotSubScreen => {
    if (initialSubScreen) return initialSubScreen;
    if (phase === 'handover') return 'handover';
    if (isLive && !isCompleted) return 'live';
    return 'detail';
  };

  const [subScreen, setSubScreen] = useState<SlotSubScreen>(computeDefaultSubScreen);
  const [activeItemId, setActiveItemId] = useState<string | null>(initialItemId || null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [busy, setBusy] = useState(false);

  // Sync when parent passes explicit initialSubScreen/initialItemId
  useEffect(() => {
    if (initialSubScreen) setSubScreen(initialSubScreen);
  }, [initialSubScreen]);

  useEffect(() => {
    if (initialItemId) setActiveItemId(initialItemId);
  }, [initialItemId]);

  // 1-second timer for live slot window & Go Live preview
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // One-slot-at-a-time guard check
  const anotherLiveSession = useMemo(() => {
    return allSessions.find(
      (s) =>
        s.slotKey !== session.slotKey &&
        phaseOf(s) !== 'done' &&
        !s.handoverCompletedAt &&
        Boolean(s.onlineStartedAt)
    );
  }, [allSessions, session.slotKey, phaseOf]);

  const activeItem: OrderItem | null = useMemo(() => {
    if (!activeItemId) return items[0] || null;
    return items.find((i) => i.id === activeItemId) || items[0] || null;
  }, [items, activeItemId]);

  // ------------------------------------------------------------------
  // Go Live screen state (Screen 05)
  // ------------------------------------------------------------------
  const [shareLocationOnGoLive, setShareLocationOnGoLive] = useState<boolean>(
    session.locationSharingEnabled !== false
  );

  // ------------------------------------------------------------------
  // Add Item Modal state (Screen 06)
  // ------------------------------------------------------------------
  const [showAddItemModal, setShowAddItemModal] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState('1');
  const [newItemMaxPrice, setNewItemMaxPrice] = useState('');
  const [newItemNote, setNewItemNote] = useState('');

  // ------------------------------------------------------------------
  // Add Options & Colours state (Screen 07)
  // ------------------------------------------------------------------
  const [editingOptionId, setEditingOptionId] = useState<string | null>(null);
  const [compPhotos, setCompPhotos] = useState<string[]>([]);
  const [compColorName, setCompColorName] = useState('Crimson Red');
  const [compColorHex, setCompColorHex] = useState('#C62828');
  const [compPrice, setCompPrice] = useState('');
  const [compDesc, setCompDesc] = useState('');
  const [workerNoteInput, setWorkerNoteInput] = useState('');
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (activeItem) {
      setWorkerNoteInput(activeItem.workerNote || '');
      setCompPrice((prev) => prev || String(activeItem.estMax || activeItem.estMin || ''));
    }
  }, [activeItem?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------------
  // Rejected -> Source New state (Screen 09)
  // ------------------------------------------------------------------
  const [replacementName, setReplacementName] = useState('');
  useEffect(() => {
    if (activeItem && subScreen === 'rejected') {
      setReplacementName(`${activeItem.name} (Replacement)`);
    }
  }, [activeItem?.id, subScreen]); // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------------
  // Accepted -> Send QR to Admin state (Screen 10)
  // ------------------------------------------------------------------
  const [qrUploadUrl, setQrUploadUrl] = useState('');
  const [qrAmountInput, setQrAmountInput] = useState('');
  const qrInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (activeItem) {
      setQrUploadUrl(activeItem.shopPaymentQr || '');
      const fallbackAmt =
        activeItem.shopPaymentAmount ||
        activeItem.approvedAmount ||
        activeItem.options?.find((o) => o.status === 'approved')?.price ||
        activeItem.estMax ||
        0;
      setQrAmountInput(fallbackAmt > 0 ? String(fallbackAmt) : '');
    }
  }, [activeItem?.id, activeItem?.shopPaymentQr, activeItem?.approvedAmount]);

  // ------------------------------------------------------------------
  // Handover 4-digit OTP state (Screen 13)
  // ------------------------------------------------------------------
  const [pinDigits, setPinDigits] = useState<string[]>(['', '', '', '']);
  const pinRefs = useRef<(HTMLInputElement | null)[]>([]);
  const billUploadItemRef = useRef<string | null>(null);
  const billInputRef = useRef<HTMLInputElement | null>(null);

  // Derived counters for Screen 06 Live Slot
  const acceptedItems = useMemo(
    () => items.filter((i) => i.status === 'approved' || i.status === 'purchased'),
    [items]
  );
  const waitingItems = useMemo(
    () => items.filter((i) => i.status === 'options_ready'),
    [items]
  );
  const rejectedItems = useMemo(
    () => items.filter((i) => i.status === 'needs_options'),
    [items]
  );
  const activeSourcingItems = useMemo(
    () => items.filter((i) => i.status !== 'approved' && i.status !== 'purchased'),
    [items]
  );

  // Payments metrics (Screen 11)
  const sentQrCount = useMemo(
    () =>
      acceptedItems.filter(
        (i) => i.shopPaymentStatus === 'qr_uploaded' || i.shopPaymentStatus === 'paid'
      ).length,
    [acceptedItems]
  );
  const paidByAdminCount = useMemo(
    () => acceptedItems.filter((i) => i.shopPaymentStatus === 'paid').length,
    [acceptedItems]
  );
  const collectedCount = useMemo(
    () => acceptedItems.filter((i) => Boolean(i.collectedAt) || i.status === 'purchased').length,
    [acceptedItems]
  );

  const goBack = () => {
    if (subScreen === 'detail') {
      onExitToSlots();
      return;
    }
    if (subScreen === 'route' || subScreen === 'go-live') {
      setSubScreen('detail');
      return;
    }
    if (subScreen === 'live') {
      setSubScreen('detail');
      return;
    }
    if (subScreen === 'handover') {
      setSubScreen(isCompleted ? 'detail' : 'finish');
      return;
    }
    setSubScreen(isLive ? 'live' : 'detail');
  };

  // Helper: upload multiple photos (up to 4) into active colour composer
  const handleSelectComposerPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    const remaining = 4 - compPhotos.length;
    if (remaining <= 0) {
      showToast('Maximum 4 photos per colour option');
      return;
    }
    const slice = files.slice(0, remaining);
    for (const file of slice) {
      const url = await onUploadPhoto(file, `opt_photo_${compPhotos.length}`);
      if (url) {
        setCompPhotos((prev) => [...prev.slice(0, 3), url]);
      }
    }
  };

  const handleSaveColourOption = async (): Promise<boolean> => {
    if (!activeItem) return false;
    const priceNum = Number(compPrice);
    if (!priceNum || priceNum <= 0) {
      showToast('Enter a valid item price in ₹');
      return false;
    }
    if (compPhotos.length === 0) {
      showToast('Upload at least 1 photo of this item');
      return false;
    }
    setBusy(true);
    try {
      if (editingOptionId) {
        const res = await onExecAction({
          action: 'update_option',
          slotKey: session.slotKey,
          itemId: activeItem.id,
          optionId: editingOptionId,
          image: compPhotos[0],
          images: compPhotos,
          colorName: compColorName.trim() || 'Default',
          colorHex: compColorHex,
          price: priceNum,
          description: compDesc.trim() || `Colour: ${compColorName}`,
        });
        if (res) {
          showToast('Colour option updated');
          setEditingOptionId(null);
          setCompPhotos([]);
          setCompDesc('');
          await onRefresh();
          return true;
        }
      } else {
        const res = await onExecAction({
          action: 'upload_option',
          slotKey: session.slotKey,
          itemId: activeItem.id,
          image: compPhotos[0],
          images: compPhotos,
          colorName: compColorName.trim() || 'Default',
          colorHex: compColorHex,
          price: priceNum,
          description: compDesc.trim() || `Colour: ${compColorName}`,
        });
        if (res) {
          showToast('Colour option added');
          setCompPhotos([]);
          setCompDesc('');
          await onRefresh();
          return true;
        }
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSendToCustomer = async () => {
    if (!activeItem) return;
    // If user currently has photos in the composer that aren't saved yet, save them first!
    if (compPhotos.length > 0 && Number(compPrice) > 0) {
      const saved = await handleSaveColourOption();
      if (!saved) return;
    }
    setBusy(true);
    try {
      const res = await onExecAction({
        action: 'share_options',
        slotKey: session.slotKey,
        itemId: activeItem.id,
        workerNote: workerNoteInput.trim(),
      });
      if (res) {
        showToast('Sent options to customer!');
        await onRefresh();
        setSubScreen('waiting');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleOpenItem = (item: OrderItem) => {
    setActiveItemId(item.id);
    setEditingOptionId(null);
    setCompPhotos([]);
    if (item.status === 'needs_options') {
      setSubScreen('rejected');
    } else if (item.status === 'approved') {
      if (item.shopPaymentStatus === 'paid' || item.shopPaymentStatus === 'qr_uploaded') {
        setSubScreen('payments');
      } else {
        setSubScreen('accept-qr');
      }
    } else if (item.status === 'purchased') {
      setSubScreen('payments');
    } else {
      setSubScreen('item-add');
    }
  };

  const handleTriggerBillUpload = (itemId: string) => {
    billUploadItemRef.current = itemId;
    billInputRef.current?.click();
  };

  const handleBillFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const itemId = billUploadItemRef.current;
    if (!file || !itemId) return;
    const url = await onUploadPhoto(file, `bill_${itemId}`);
    if (url) {
      const res = await onExecAction({
        action: 'upload_bill',
        slotKey: session.slotKey,
        itemId,
        billImage: url,
      });
      if (res) {
        showToast('Store bill attached');
        await onRefresh();
      }
    }
  };

  const handlePinInput = (idx: number, val: string) => {
    const clean = val.replace(/\D/g, '').slice(-1);
    const next = [...pinDigits];
    next[idx] = clean;
    setPinDigits(next);
    if (clean && idx < 3) {
      pinRefs.current[idx + 1]?.focus();
    }
  };

  const handlePinKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !pinDigits[idx] && idx > 0) {
      pinRefs.current[idx - 1]?.focus();
    }
  };

  // Top bar title mapping
  const topTitle: Record<SlotSubScreen, string> = {
    detail: `Slot #${session.order?.orderNumber || session.slotKey}`,
    route: 'Preferred Store Route',
    'go-live': 'Go Live',
    live: 'Live Slot',
    'item-add': activeItem?.name || 'Add Item & Colours',
    waiting: 'Waiting for Customer',
    rejected: 'Rejected · Source New',
    'accept-qr': 'Accepted · Send QR',
    payments: 'Payments & Collection',
    finish: 'Finish Shopping',
    handover: 'Dark Store Handover',
  };

  const countdown = formatCountdown(session.windowEndsAt, nowMs);
  const scheduledStart = parseScheduledStartPreview(
    session.order?.slotDate,
    session.order?.slotLabel
  );
  const durationHours = session.slotDurationHours || 3;
  const previewEnd = new Date(nowMs + durationHours * 3600000);
  const previewLateMins =
    scheduledStart && nowMs > scheduledStart.getTime()
      ? Math.floor((nowMs - scheduledStart.getTime()) / 60000)
      : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      {/* Hidden shared inputs */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: 'none' }}
        onChange={handleSelectComposerPhotos}
      />
      <input
        ref={qrInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const url = await onUploadPhoto(f, 'shop_qr');
          if (url) setQrUploadUrl(url);
        }}
      />
      <input
        ref={billInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleBillFileSelected}
      />

      {/* Top Bar */}
      <header className="w2-topbar">
        <button type="button" className="w2-back-btn" onClick={goBack} aria-label="Go back">
          ←
        </button>
        <div className="w2-topbar-title">
          <h2>{topTitle[subScreen]}</h2>
          <p>
            {session.user?.name || 'Customer'} · {session.order?.slotLabel || 'Slot'}
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {isLive && subScreen === 'live' && (
            <button
              type="button"
              className="w2-btn w2-btn-muted w2-btn-sm"
              style={{ borderRadius: 999, padding: '6px 10px' }}
              onClick={() => setSubScreen('payments')}
            >
              💳 {acceptedItems.length}
            </button>
          )}
          <span className={`w2-pill ${isPremium ? 'w2-pill-premium' : 'w2-pill-local'}`}>
            {isPremium ? 'Premium' : 'Local'}
          </span>
        </div>
      </header>

      {/* Scrollable Screen Body */}
      <div className="w2-scroll">
        {/* ============================================================
            03 · SLOT DETAIL
        ============================================================ */}
        {subScreen === 'detail' && (
          <>
            <div className="w2-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div>
                  <span className={`w2-pill ${isCompleted ? 'w2-pill-green' : isLive ? 'w2-pill-green' : 'w2-pill-blue'}`}>
                    {isCompleted ? 'Completed' : isLive ? 'Live now' : 'Assigned · Booked'}
                  </span>
                  <h3 style={{ margin: '8px 0 2px', fontSize: 17, fontWeight: 700 }}>
                    {session.user?.name || 'Customer'}
                  </h3>
                  <div style={{ fontSize: 12, color: 'var(--w2-muted)', fontWeight: 600 }}>
                    Order #{session.order?.orderNumber || session.slotKey} · {session.order?.slotDate}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 12, color: 'var(--w2-muted)' }}>Window</div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--w2-ink)' }}>
                    {session.onlineStartedAt && session.windowEndsAt
                      ? `${formatClock(session.onlineStartedAt)} – ${formatClock(session.windowEndsAt)}`
                      : session.order?.slotLabel}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--w2-muted)' }}>
                    {durationHours}h duration
                  </div>
                </div>
              </div>

              <div
                style={{
                  marginTop: 12,
                  padding: 12,
                  borderRadius: 12,
                  background: isPremium ? '#FDF2F8' : '#F4F7FB',
                  border: `1px solid ${isPremium ? '#FBCFE8' : '#E3E7EE'}`,
                }}
              >
                {isPremium && session.storeName ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: '#9B0A5C', textTransform: 'uppercase' }}>
                        Preferred Store
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 700, marginTop: 2 }}>{session.storeName}</div>
                      {session.storeAddress && (
                        <div style={{ fontSize: 12, color: 'var(--w2-muted)', marginTop: 2 }}>
                          {session.storeAddress}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      className="w2-btn w2-btn-outline w2-btn-sm"
                      onClick={() => setSubScreen('route')}
                    >
                      Directions
                    </button>
                  </div>
                ) : (
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#0C4DA2', textTransform: 'uppercase' }}>
                      Local Market Freedom
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 2 }}>
                      Choose any suitable shop in Hyderabad
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--w2-muted)', marginTop: 2 }}>
                      No fixed store address required. Reach the market before your slot time and tap Go live.
                    </div>
                  </div>
                )}
              </div>
            </div>

            {anotherLiveSession && !isLive && !isCompleted && (
              <div className="w2-card" style={{ background: '#FFF4E5', borderColor: '#FDBA74' }}>
                <div style={{ fontWeight: 700, color: '#8A5300', fontSize: 13.5 }}>
                  One slot at a time
                </div>
                <div style={{ fontSize: 12.5, color: '#8A5300', marginTop: 4 }}>
                  You currently have an active live slot (#{anotherLiveSession.order?.orderNumber || anotherLiveSession.slotKey}).
                  Complete dark store handover for that slot before starting this one.
                </div>
              </div>
            )}

            <div className="w2-section-hd">
              <span>Items to source ({items.length})</span>
            </div>

            {items.map((item) => (
              <div key={item.id} className="w2-card" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                {item.image ? (
                  <img
                    src={item.image}
                    alt={item.name}
                    style={{ width: 52, height: 52, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
                  />
                ) : (
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 10,
                      background: '#EFF3F8',
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: 20,
                      flexShrink: 0,
                    }}
                  >
                    🛍️
                  </div>
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14.5 }}>{item.name}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--w2-muted)', marginTop: 2 }}>
                    Qty {item.qty} · Budget ₹{item.estMin} – ₹{item.estMax}
                  </div>
                  {item.notes && (
                    <div style={{ fontSize: 12, color: '#8A5300', background: '#FFF4E5', padding: '4px 8px', borderRadius: 6, marginTop: 4 }}>
                      {item.notes}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </>
        )}

        {/* ============================================================
            04 · PREMIUM ROUTE
        ============================================================ */}
        {subScreen === 'route' && (
          <div className="w2-card">
            <span className="w2-pill w2-pill-premium">Premium Preferred Store</span>
            <h3 style={{ margin: '10px 0 4px', fontSize: 18, fontWeight: 700 }}>
              {session.storeName || 'Preferred Store'}
            </h3>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--w2-muted)' }}>
              {session.storeAddress || 'Hyderabad'}
            </p>

            <div
              style={{
                marginTop: 14,
                padding: 12,
                borderRadius: 12,
                background: '#EFF4FB',
                fontSize: 13,
                color: '#0C4DA2',
                lineHeight: 1.5,
              }}
            >
              <b>Timing rule:</b> Reach the store before {session.order?.slotLabel?.split(/[–-]/)[0] || 'slot start'}.
              Your {durationHours}-hour shopping countdown begins only when you tap <b>Go live</b> inside the store.
            </div>

            <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                  `${session.storeName || ''} ${session.storeAddress || 'Hyderabad'}`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="w2-btn w2-btn-outline"
                style={{ textDecoration: 'none' }}
              >
                Open in Google Maps ↗
              </a>
              <button
                type="button"
                className="w2-btn w2-btn-primary"
                onClick={() => setSubScreen('go-live')}
              >
                I reached the store · Continue to Go live
              </button>
            </div>
          </div>
        )}

        {/* ============================================================
            05 · GO LIVE & TIMER RULE
        ============================================================ */}
        {subScreen === 'go-live' && (
          <>
            <div className="w2-hero-card">
              <div style={{ fontSize: 12, opacity: 0.85, fontWeight: 600 }}>
                FULL {durationHours}-HOUR SHOPPING WINDOW
              </div>
              <div style={{ fontSize: 22, fontWeight: 800, marginTop: 6 }} className="tnum">
                {formatClock(new Date(nowMs).toISOString())} – {formatClock(previewEnd.toISOString())}
              </div>
              <div style={{ fontSize: 12.5, opacity: 0.9, marginTop: 6 }}>
                Scheduled slot: {session.order?.slotDate} · {session.order?.slotLabel}
              </div>
            </div>

            {previewLateMins > 0 && (
              <div className="w2-card" style={{ background: '#FFF4E5', borderColor: '#FDBA74' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, color: '#8A5300', fontSize: 13.5 }}>
                    Late arrival noted (+{previewLateMins} min)
                  </span>
                  <span className="w2-pill w2-pill-amber">Full {durationHours}h granted</span>
                </div>
                <p style={{ margin: '6px 0 0', fontSize: 12.5, color: '#8A5300', lineHeight: 1.45 }}>
                  Starting late will be recorded for Admin &amp; Customer transparency, while giving you the full{' '}
                  {durationHours} hours from right now to shop cleanly.
                </p>
              </div>
            )}

            <div className="w2-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14.5 }}>Share live location</div>
                <div style={{ fontSize: 12.5, color: 'var(--w2-muted)', marginTop: 2 }}>
                  Visible to Customer &amp; Admin while shopping
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShareLocationOnGoLive((v) => !v)}
                style={{
                  width: 50,
                  height: 28,
                  borderRadius: 999,
                  border: 'none',
                  background: shareLocationOnGoLive ? '#2E7D32' : '#CBD5E1',
                  position: 'relative',
                  cursor: 'pointer',
                  transition: 'background 0.2s',
                  flexShrink: 0,
                }}
                aria-label="Toggle live location sharing"
              >
                <span
                  style={{
                    position: 'absolute',
                    top: 3,
                    left: shareLocationOnGoLive ? 25 : 3,
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    background: '#fff',
                    transition: 'left 0.2s',
                  }}
                />
              </button>
            </div>
          </>
        )}

        {/* ============================================================
            06 · LIVE SLOT
        ============================================================ */}
        {subScreen === 'live' && (
          <>
            {/* Live Window Countdown */}
            <div className="w2-hero-card" style={{ padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 11.5, opacity: 0.85, fontWeight: 600 }}>TIME REMAINING</div>
                  <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: '0.5px' }} className="tnum">
                    {countdown.label}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  {(session.lateMinutes || 0) > 0 && (
                    <span className="w2-pill w2-pill-amber" style={{ marginBottom: 4 }}>
                      +{session.lateMinutes}m late start
                    </span>
                  )}
                  <div style={{ fontSize: 11.5, opacity: 0.9 }}>
                    {formatClock(session.onlineStartedAt)} – {formatClock(session.windowEndsAt)}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.2)' }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>
                  Live GPS: {session.locationSharingEnabled !== false ? 'Sharing with Customer' : 'Paused'}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    const next = session.locationSharingEnabled === false;
                    await onExecAction({
                      action: 'toggle_slot_location',
                      slotKey: session.slotKey,
                      enabled: next,
                    });
                    await onRefresh();
                    showToast(next ? 'Location sharing ON' : 'Location sharing paused');
                  }}
                  style={{
                    border: '1px solid rgba(255,255,255,0.4)',
                    background: 'rgba(255,255,255,0.16)',
                    color: '#fff',
                    borderRadius: 999,
                    padding: '4px 10px',
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {session.locationSharingEnabled !== false ? 'Pause GPS' : 'Resume GPS'}
                </button>
              </div>
            </div>

            {/* 3-Column Counters */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 14 }}>
              <div className="w2-card" style={{ marginBottom: 0, textAlign: 'center', padding: 10 }}>
                <div style={{ fontSize: 20, fontWeight: 800, color: '#1B5E20' }} className="tnum">
                  {acceptedItems.length}
                </div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--w2-muted)' }}>Accepted</div>
              </div>
              <div className="w2-card" style={{ marginBottom: 0, textAlign: 'center', padding: 10 }}>
                <div style={{ fontSize: 20, fontWeight: 800, color: '#8A5300' }} className="tnum">
                  {waitingItems.length}
                </div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--w2-muted)' }}>Waiting</div>
              </div>
              <div className="w2-card" style={{ marginBottom: 0, textAlign: 'center', padding: 10 }}>
                <div style={{ fontSize: 20, fontWeight: 800, color: '#B71C1C' }} className="tnum">
                  {rejectedItems.length}
                </div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--w2-muted)' }}>Rejected</div>
              </div>
            </div>

            {/* Active Sourcing Items */}
            <div className="w2-section-hd">
              <span>Items to source ({activeSourcingItems.length})</span>
              <button
                type="button"
                onClick={() => setShowAddItemModal(true)}
                style={{
                  border: 'none',
                  background: '#EFF4FB',
                  color: '#0C4DA2',
                  borderRadius: 8,
                  padding: '5px 10px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                + Add item
              </button>
            </div>

            {activeSourcingItems.length === 0 ? (
              <div className="w2-card" style={{ textAlign: 'center', color: 'var(--w2-muted)', fontSize: 13 }}>
                All items in this list have been accepted! Review payments below.
              </div>
            ) : (
              activeSourcingItems.map((item) => {
                const isRej = item.status === 'needs_options';
                const isWait = item.status === 'options_ready';
                return (
                  <div
                    key={item.id}
                    className={`w2-card ${isRej ? 'rejected' : ''}`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => handleOpenItem(item)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 15 }}>{item.name}</div>
                        <div style={{ fontSize: 12.5, color: 'var(--w2-muted)', marginTop: 2 }}>
                          Qty {item.qty} · ₹{item.estMin} – ₹{item.estMax}
                        </div>
                      </div>
                      <span
                        className={`w2-pill ${
                          isRej ? 'w2-pill-red' : isWait ? 'w2-pill-amber' : 'w2-pill-neutral'
                        }`}
                      >
                        {isRej
                          ? 'Rejected'
                          : isWait
                          ? `Waiting · ${item.options?.length || 0}`
                          : 'Tap to add photos'}
                      </span>
                    </div>
                    {isRej && item.rejectionReason && (
                      <div style={{ marginTop: 8, fontSize: 12.5, color: '#B71C1C', fontWeight: 600 }}>
                        “{item.rejectionReason}”
                      </div>
                    )}
                    <div style={{ marginTop: 8, fontSize: 12, color: '#0C4DA2', fontWeight: 700 }}>
                      {isRej
                        ? 'Source a new replacement item →'
                        : isWait
                        ? 'View sent colours / add more photos →'
                        : 'Upload photos & colour options →'}
                    </div>
                  </div>
                );
              })
            )}

            {/* Accepted by Customer Section at Bottom (Core Redesign Requirement) */}
            <div className="w2-section-hd" style={{ marginTop: 18 }}>
              <span style={{ color: '#1B5E20' }}>Accepted by Customer ({acceptedItems.length})</span>
              {acceptedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSubScreen('payments')}
                  style={{
                    border: 'none',
                    background: '#E8F5E9',
                    color: '#1B5E20',
                    borderRadius: 8,
                    padding: '5px 10px',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Open Payments →
                </button>
              )}
            </div>

            {acceptedItems.length === 0 ? (
              <div className="w2-card" style={{ fontSize: 13, color: 'var(--w2-muted)' }}>
                Accepted items will appear here at the bottom as soon as the customer approves them in real time.
              </div>
            ) : (
              acceptedItems.map((item) => {
                const approvedOpt = item.options?.find((o) => o.status === 'approved');
                const optImgs = approvedOpt ? getOptionImages(approvedOpt) : [];
                const paid = item.shopPaymentStatus === 'paid';
                const qrSent = item.shopPaymentStatus === 'qr_uploaded';
                const collected = Boolean(item.collectedAt) || item.status === 'purchased';
                return (
                  <div
                    key={item.id}
                    className={`w2-card ${collected || paid ? 'accepted' : 'waiting-admin'}`}
                    style={{ cursor: 'pointer', display: 'flex', gap: 12, alignItems: 'center' }}
                    onClick={() => handleOpenItem(item)}
                  >
                    {optImgs[0] ? (
                      <img
                        src={optImgs[0]}
                        alt={item.name}
                        style={{ width: 52, height: 52, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
                      />
                    ) : (
                      <div style={{ width: 52, height: 52, borderRadius: 10, background: '#DCFCE7', flexShrink: 0 }} />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 14.5 }}>{item.name}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--w2-muted)', marginTop: 2 }}>
                        {approvedOpt?.colorName ? `${approvedOpt.colorName} · ` : ''}
                        <b>₹{item.approvedAmount || approvedOpt?.price || item.estMax}</b>
                      </div>
                      <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <span
                          className={`w2-pill ${
                            collected
                              ? 'w2-pill-green'
                              : paid
                              ? 'w2-pill-green'
                              : qrSent
                              ? 'w2-pill-amber'
                              : 'w2-pill-blue'
                          }`}
                        >
                          {collected
                            ? 'Collected for Dark Store'
                            : paid
                            ? 'Admin Paid · Collect now'
                            : qrSent
                            ? 'QR Sent · Waiting Admin'
                            : 'Tap to Send Shop QR →'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}

            {/* Add Item Inline Modal */}
            {showAddItemModal && (
              <div
                style={{
                  position: 'fixed',
                  inset: 0,
                  background: 'rgba(15, 23, 42, 0.5)',
                  zIndex: 60,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 16,
                }}
              >
                <div className="w2-card" style={{ width: '100%', maxWidth: 400, margin: 0 }}>
                  <h3 style={{ margin: '0 0 10px', fontSize: 17 }}>Add Item to Slot</h3>
                  <label className="fl">Item Name *</label>
                  <input
                    className="kin"
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    placeholder="e.g. Matching Bangles Set"
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
                    <div>
                      <label className="fl">Qty</label>
                      <input
                        className="kin"
                        type="number"
                        value={newItemQty}
                        onChange={(e) => setNewItemQty(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="fl">Est. Price ₹</label>
                      <input
                        className="kin"
                        type="number"
                        value={newItemMaxPrice}
                        onChange={(e) => setNewItemMaxPrice(e.target.value)}
                        placeholder="1500"
                      />
                    </div>
                  </div>
                  <label className="fl" style={{ marginTop: 8 }}>Note</label>
                  <input
                    className="kin"
                    value={newItemNote}
                    onChange={(e) => setNewItemNote(e.target.value)}
                    placeholder="Customer requested on call / in-store"
                  />
                  <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                    <button
                      type="button"
                      className="w2-btn w2-btn-muted"
                      style={{ flex: 1 }}
                      onClick={() => setShowAddItemModal(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="w2-btn w2-btn-primary"
                      style={{ flex: 1 }}
                      onClick={async () => {
                        if (!newItemName.trim()) {
                          showToast('Enter item name');
                          return;
                        }
                        const est = Number(newItemMaxPrice) || 500;
                        const res = await onExecAction({
                          action: 'add_item',
                          slotKey: session.slotKey,
                          name: newItemName.trim(),
                          qty: Number(newItemQty) || 1,
                          estMin: est,
                          estMax: est,
                          notes: newItemNote.trim(),
                        });
                        if (res) {
                          setShowAddItemModal(false);
                          setNewItemName('');
                          setNewItemNote('');
                          await onRefresh();
                          showToast('Item added to slot');
                        }
                      }}
                    >
                      Add Item
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* ============================================================
            07 · ADD ITEM & COLOUR OPTIONS (REPEATABLE N TIMES)
        ============================================================ */}
        {subScreen === 'item-add' && activeItem && (
          <>
            <div className="w2-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 12, color: 'var(--w2-muted)', fontWeight: 600 }}>CUSTOMER REQUEST</div>
                  <div style={{ fontSize: 16, fontWeight: 700 }}>{activeItem.name}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--w2-muted)' }}>
                    Qty {activeItem.qty} · Budget ₹{activeItem.estMin} – ₹{activeItem.estMax}
                  </div>
                </div>
                {activeItem.options.length > 0 && (
                  <button
                    type="button"
                    className="w2-btn w2-btn-outline w2-btn-sm"
                    onClick={() => setSubScreen('waiting')}
                  >
                    Waiting view ({activeItem.options.length})
                  </button>
                )}
              </div>
              {activeItem.notes && (
                <div style={{ marginTop: 8, fontSize: 12.5, color: '#8A5300', background: '#FFF4E5', padding: 8, borderRadius: 8 }}>
                  {activeItem.notes}
                </div>
              )}
            </div>

            {/* 4-Photo Upload Grid */}
            <div className="w2-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span style={{ fontWeight: 700, fontSize: 14 }}>Photos · {compPhotos.length} of 4</span>
                <span style={{ fontSize: 12, color: 'var(--w2-muted)' }}>
                  {uploadingDoc?.startsWith('opt_photo') ? 'Uploading...' : 'Up to 4 per colour'}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                {[0, 1, 2, 3].map((slotIdx) => {
                  const url = compPhotos[slotIdx];
                  if (url) {
                    return (
                      <div key={slotIdx} style={{ position: 'relative', aspectRatio: '1 / 1' }}>
                        <img
                          src={url}
                          alt={`Option ${slotIdx + 1}`}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 10, border: '1px solid #E3E7EE' }}
                        />
                        <button
                          type="button"
                          onClick={() => setCompPhotos((prev) => prev.filter((_, i) => i !== slotIdx))}
                          style={{
                            position: 'absolute',
                            top: -6,
                            right: -6,
                            width: 22,
                            height: 22,
                            borderRadius: '50%',
                            border: 'none',
                            background: '#111827',
                            color: '#fff',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          ×
                        </button>
                      </div>
                    );
                  }
                  return (
                    <button
                      key={slotIdx}
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      style={{
                        aspectRatio: '1 / 1',
                        borderRadius: 10,
                        border: '1.5px dashed #CBD5E1',
                        background: '#F8FAFC',
                        color: '#64748B',
                        fontSize: 18,
                        cursor: 'pointer',
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      +
                    </button>
                  );
                })}
              </div>

              {/* Colour & Price */}
              <div style={{ marginTop: 14 }}>
                <label className="fl">Colour Name &amp; Swatch</label>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                  {COLOUR_SWATCHES.map((sw) => {
                    const active = compColorHex === sw.hex;
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        onClick={() => {
                          setCompColorName(sw.name);
                          setCompColorHex(sw.hex);
                        }}
                        title={sw.name}
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: '50%',
                          background: sw.hex,
                          border: active ? '2.5px solid #0C4DA2' : '1.5px solid #CBD5E1',
                          cursor: 'pointer',
                        }}
                      />
                    );
                  })}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 8 }}>
                  <input
                    className="kin"
                    value={compColorName}
                    onChange={(e) => setCompColorName(e.target.value)}
                    placeholder="Colour name"
                  />
                  <input
                    className="kin"
                    type="number"
                    value={compPrice}
                    onChange={(e) => setCompPrice(e.target.value)}
                    placeholder="Price ₹"
                  />
                </div>
                <input
                  className="kin"
                  style={{ marginTop: 8 }}
                  value={compDesc}
                  onChange={(e) => setCompDesc(e.target.value)}
                  placeholder="Material / fabric / size detail (optional)"
                />
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  {editingOptionId && (
                    <button
                      type="button"
                      className="w2-btn w2-btn-muted w2-btn-sm"
                      onClick={() => {
                        setEditingOptionId(null);
                        setCompPhotos([]);
                        setCompDesc('');
                      }}
                    >
                      Cancel Edit
                    </button>
                  )}
                  <button
                    type="button"
                    className="w2-btn w2-btn-outline"
                    style={{ flex: 1 }}
                    disabled={busy}
                    onClick={handleSaveColourOption}
                  >
                    {editingOptionId ? 'Update Colour Option' : '+ Add colour to item'}
                  </button>
                </div>
              </div>
            </div>

            {/* Existing / Added Colours on this item (unlimited) */}
            {activeItem.options.length > 0 && (
              <>
                <div className="w2-section-hd">
                  <span>Added colour options ({activeItem.options.length})</span>
                </div>
                {activeItem.options.map((opt) => {
                  const imgs = getOptionImages(opt);
                  return (
                    <div key={opt.id} className="w2-card" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      {imgs[0] && (
                        <img
                          src={imgs[0]}
                          alt={opt.colorName || 'Option'}
                          style={{ width: 50, height: 50, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
                        />
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {opt.colorHex && (
                            <span
                              style={{
                                width: 12,
                                height: 12,
                                borderRadius: '50%',
                                background: opt.colorHex,
                                border: '1px solid #CBD5E1',
                                flexShrink: 0,
                              }}
                            />
                          )}
                          <b style={{ fontSize: 14 }}>{opt.colorName || 'Option'}</b>
                          <span style={{ fontSize: 13.5, fontWeight: 700, color: '#0C4DA2' }}>₹{opt.price}</span>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--w2-muted)', marginTop: 2 }}>
                          {imgs.length} photo(s) · {opt.status}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="w2-btn w2-btn-muted w2-btn-sm"
                        onClick={() => {
                          setEditingOptionId(opt.id);
                          setCompPhotos(imgs.slice(0, 4));
                          setCompColorName(opt.colorName || 'Default');
                          setCompColorHex(opt.colorHex || '#C62828');
                          setCompPrice(String(opt.price));
                          setCompDesc(opt.description || '');
                        }}
                      >
                        Edit
                      </button>
                    </div>
                  );
                })}
              </>
            )}

            {/* Note for Customer */}
            <div className="w2-card">
              <label className="fl">Note for customer</label>
              <textarea
                className="kin"
                rows={2}
                value={workerNoteInput}
                onChange={(e) => setWorkerNoteInput(e.target.value)}
                placeholder="e.g. Shopkeeper says pure silk border, 2 pieces left in stock"
              />
            </div>
          </>
        )}

        {/* ============================================================
            08 · WAITING FOR CUSTOMER
        ============================================================ */}
        {subScreen === 'waiting' && activeItem && (
          <>
            <div className="w2-card" style={{ background: '#FFFBEB', borderColor: '#FDE68A' }}>
              <span className="w2-pill w2-pill-amber">Sent to customer</span>
              <h3 style={{ margin: '8px 0 4px', fontSize: 16 }}>Waiting for {session.user?.name || 'Customer'}</h3>
              <p style={{ margin: 0, fontSize: 12.5, color: '#78350F', lineHeight: 1.45 }}>
                You can leave this screen and work on other items. When the customer accepts or rejects, you’ll see it live on your slot screen.
              </p>

              {/* 3-Step Timeline */}
              <div style={{ marginTop: 14, display: 'grid', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: '#1B5E20' }}>
                  <span>✓</span> <span>1. Photos &amp; colour options sent</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, color: '#8A5300' }}>
                  <span>●</span> <span>2. Customer reviewing options in app</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--w2-muted)' }}>
                  <span>○</span> <span>3. Accepted → Upload Shop QR to Admin</span>
                </div>
              </div>
            </div>

            {activeItem.workerNote && (
              <div className="w2-card">
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--w2-muted)' }}>YOUR NOTE TO CUSTOMER</div>
                <div style={{ fontSize: 13.5, marginTop: 4 }}>{activeItem.workerNote}</div>
              </div>
            )}

            <div className="w2-section-hd">
              <span>Sent colour options ({activeItem.options.length})</span>
            </div>

            {activeItem.options.map((opt) => {
              const imgs = getOptionImages(opt);
              return (
                <div key={opt.id} className="w2-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {opt.colorHex && (
                        <span
                          style={{
                            width: 14,
                            height: 14,
                            borderRadius: '50%',
                            background: opt.colorHex,
                            border: '1px solid #CBD5E1',
                          }}
                        />
                      )}
                      <b>{opt.colorName || 'Option'}</b>
                    </div>
                    <b style={{ color: '#0C4DA2' }}>₹{opt.price}</b>
                  </div>
                  <div style={{ display: 'flex', gap: 6, overflowX: 'auto' }}>
                    {imgs.map((u, idx) => (
                      <img
                        key={idx}
                        src={u}
                        alt=""
                        style={{ width: 64, height: 64, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </>
        )}

        {/* ============================================================
            09 · REJECTED, SOURCE NEW
        ============================================================ */}
        {subScreen === 'rejected' && activeItem && (
          <>
            <div className="w2-card rejected">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="w2-pill w2-pill-red">Rejected by customer</span>
                {activeItem.rejectedAt && (
                  <span style={{ fontSize: 11.5, color: '#B71C1C', fontWeight: 600 }}>
                    {formatClock(activeItem.rejectedAt)}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#B71C1C', marginTop: 8 }}>
                “{activeItem.rejectionReason || 'Customer requested a different option'}”
              </div>
            </div>

            {/* Previous 4-tile photos */}
            <div className="w2-card">
              <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>Previous photos sent</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                {activeItem.options
                  .flatMap((o) => getOptionImages(o))
                  .slice(0, 4)
                  .map((url, idx) => (
                    <img
                      key={idx}
                      src={url}
                      alt=""
                      style={{ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: 8 }}
                    />
                  ))}
              </div>
            </div>

            {/* Replacement Input */}
            <div className="w2-card">
              <label className="fl">New replacement item name</label>
              <input
                className="kin"
                value={replacementName}
                onChange={(e) => setReplacementName(e.target.value)}
                placeholder="e.g. Floral Pastel Saree (New)"
              />
              <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--w2-muted)' }}>
                This keeps the rejected item in slot history and opens a fresh item so you can upload new photos cleanly.
              </p>
            </div>
          </>
        )}

        {/* ============================================================
            10 · ACCEPTED, SEND QR TO ADMIN
        ============================================================ */}
        {subScreen === 'accept-qr' && activeItem && (
          <>
            <div className="w2-card accepted">
              <span className="w2-pill w2-pill-green">Customer accepted!</span>
              <h3 style={{ margin: '8px 0 2px', fontSize: 16 }}>{activeItem.name}</h3>
              <div style={{ fontSize: 13, color: '#1B5E20', fontWeight: 600 }}>
                Approved at ₹{activeItem.approvedAmount || qrAmountInput || activeItem.estMax}
              </div>
            </div>

            <div className="w2-card">
              <div style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 8 }}>
                Shop Owner Counter UPI QR
              </div>
              {qrUploadUrl ? (
                <div style={{ textAlign: 'center', marginBottom: 12 }}>
                  <img
                    src={qrUploadUrl}
                    alt="Shop QR"
                    style={{ maxWidth: 190, maxHeight: 190, borderRadius: 12, border: '1px solid #E3E7EE' }}
                  />
                  <div style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      className="w2-btn w2-btn-muted w2-btn-sm"
                      onClick={() => qrInputRef.current?.click()}
                    >
                      Replace QR photo
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => qrInputRef.current?.click()}
                  style={{
                    width: '100%',
                    padding: '22px 12px',
                    borderRadius: 12,
                    border: '1.5px dashed #0C4DA2',
                    background: '#EFF4FB',
                    color: '#0C4DA2',
                    fontWeight: 700,
                    fontSize: 13.5,
                    cursor: 'pointer',
                    marginBottom: 12,
                  }}
                >
                  {uploadingDoc === 'shop_qr' ? 'Uploading Shop QR...' : '📷 Tap to photograph Shop Owner Counter QR'}
                </button>
              )}

              <label className="fl">Exact Counter Amount to Pay (₹)</label>
              <input
                className="kin"
                type="number"
                value={qrAmountInput}
                onChange={(e) => setQrAmountInput(e.target.value)}
                placeholder="Enter exact bill amount"
              />

              <div style={{ marginTop: 12, padding: 10, borderRadius: 10, background: '#F6F7FA', fontSize: 12, color: 'var(--w2-muted)', lineHeight: 1.5 }}>
                <b>Next:</b> 1. Send QR to Visasra Admin → 2. Admin pays shopkeeper directly → 3. Collect item &amp; store bill.
              </div>
            </div>
          </>
        )}

        {/* ============================================================
            11 · PAYMENTS & COLLECTION
        ============================================================ */}
        {subScreen === 'payments' && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 14 }}>
              <div className="w2-card" style={{ marginBottom: 0, textAlign: 'center', padding: 10 }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#0C4DA2' }} className="tnum">
                  {sentQrCount}
                </div>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--w2-muted)' }}>QRs Sent</div>
              </div>
              <div className="w2-card" style={{ marginBottom: 0, textAlign: 'center', padding: 10 }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#1B5E20' }} className="tnum">
                  {paidByAdminCount}
                </div>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--w2-muted)' }}>Admin Paid</div>
              </div>
              <div className="w2-card" style={{ marginBottom: 0, textAlign: 'center', padding: 10 }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#111827' }} className="tnum">
                  {collectedCount}/{acceptedItems.length}
                </div>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--w2-muted)' }}>Collected</div>
              </div>
            </div>

            {acceptedItems.length === 0 ? (
              <div className="w2-card" style={{ textAlign: 'center', color: 'var(--w2-muted)' }}>
                No accepted items yet.
              </div>
            ) : (
              acceptedItems.map((item) => {
                const isPaid = item.shopPaymentStatus === 'paid';
                const isSent = item.shopPaymentStatus === 'qr_uploaded';
                const isCollected = Boolean(item.collectedAt) || item.status === 'purchased';

                return (
                  <div
                    key={item.id}
                    className={`w2-card ${isCollected || isPaid ? 'accepted' : isSent ? 'waiting-admin' : ''}`}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 15 }}>{item.name}</div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: '#0C4DA2', marginTop: 2 }}>
                          ₹{item.shopPaymentAmount || item.approvedAmount || item.estMax}
                        </div>
                      </div>
                      <span
                        className={`w2-pill ${
                          isCollected
                            ? 'w2-pill-green'
                            : isPaid
                            ? 'w2-pill-green'
                            : isSent
                            ? 'w2-pill-amber'
                            : 'w2-pill-neutral'
                        }`}
                      >
                        {isCollected
                          ? 'Collected'
                          : isPaid
                          ? 'Admin Paid'
                          : isSent
                          ? 'Waiting Admin'
                          : 'QR Needed'}
                      </span>
                    </div>

                    {!isSent && !isPaid && !isCollected && (
                      <button
                        type="button"
                        className="w2-btn w2-btn-primary w2-btn-sm"
                        style={{ width: '100%', marginTop: 10 }}
                        onClick={() => {
                          setActiveItemId(item.id);
                          setSubScreen('accept-qr');
                        }}
                      >
                        Upload Shop QR &amp; Send to Admin
                      </button>
                    )}

                    {isSent && !isPaid && (
                      <div style={{ marginTop: 10 }}>
                        <div style={{ fontSize: 12, color: '#8A5300', marginBottom: 8 }}>
                          QR sent {item.qrSentAt ? `at ${formatClock(item.qrSentAt)}` : ''} · Admin will pay shopkeeper UPI shortly.
                          {item.paymentNudgeAt && ` (Nudged at ${formatClock(item.paymentNudgeAt)})`}
                        </div>
                        <button
                          type="button"
                          className="w2-btn w2-btn-outline w2-btn-sm"
                          style={{ width: '100%' }}
                          onClick={async () => {
                            const res = await onExecAction({
                              action: 'nudge_payment',
                              slotKey: session.slotKey,
                              itemId: item.id,
                            });
                            if (res) {
                              showToast('Urgent payment check sent to Admin');
                              await onRefresh();
                            }
                          }}
                        >
                          Ask admin to check payment
                        </button>
                      </div>
                    )}

                    {isPaid && (
                      <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
                        <div style={{ fontSize: 12.5, color: '#1B5E20', fontWeight: 600 }}>
                          ✓ Payment completed by Visasra Admin. Verify with shopkeeper &amp; collect item.
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            type="button"
                            className="w2-btn w2-btn-outline w2-btn-sm"
                            style={{ flex: 1 }}
                            onClick={() => handleTriggerBillUpload(item.id)}
                          >
                            {item.billImage ? '✓ Bill attached' : '📄 Upload Store Bill'}
                          </button>
                          {!isCollected && (
                            <button
                              type="button"
                              className="w2-btn w2-btn-green w2-btn-sm"
                              style={{ flex: 1.4 }}
                              onClick={async () => {
                                const res = await onExecAction({
                                  action: 'bought',
                                  slotKey: session.slotKey,
                                  itemId: item.id,
                                });
                                if (res) {
                                  showToast('Marked collected for dark store!');
                                  await onRefresh();
                                }
                              }}
                            >
                              Collected, send to dark store
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </>
        )}

        {/* ============================================================
            12 · FINISH SHOPPING & HEAD TO DARK STORE
        ============================================================ */}
        {subScreen === 'finish' && (
          <>
            <div className="w2-card">
              <h3 style={{ margin: '0 0 10px', fontSize: 16 }}>Pre-departure checklist</h3>
              <div style={{ display: 'grid', gap: 8, fontSize: 13.5 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Accepted items collected</span>
                  <b style={{ color: collectedCount === acceptedItems.length && acceptedItems.length > 0 ? '#1B5E20' : '#8A5300' }}>
                    {collectedCount} / {acceptedItems.length}
                  </b>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Waiting / unapproved items</span>
                  <b>{waitingItems.length}</b>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Store bills attached</span>
                  <b>{acceptedItems.filter((i) => Boolean(i.billImage)).length} / {acceptedItems.length}</b>
                </div>
              </div>
              {collectedCount < acceptedItems.length && (
                <div style={{ marginTop: 10, padding: 10, borderRadius: 10, background: '#FFF4E5', color: '#8A5300', fontSize: 12.5 }}>
                  Make sure all accepted items are paid by Admin and marked <b>Collected</b> in Payments before leaving the market.
                </div>
              )}
            </div>

            <div className="w2-card" style={{ borderColor: '#0C4DA2' }}>
              <span className="w2-pill w2-pill-blue">Drop-off Destination</span>
              <h3 style={{ margin: '8px 0 4px', fontSize: 16.5 }}>{DARK_STORE_NAME}</h3>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--w2-muted)', lineHeight: 1.45 }}>
                {DARK_STORE_ADDRESS}
              </p>
              <div style={{ marginTop: 10, fontSize: 12, color: '#0C4DA2', fontWeight: 600 }}>
                Your store live-location sharing stops automatically when you head to the dark store.
              </div>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(DARK_STORE_ADDRESS)}`}
                target="_blank"
                rel="noreferrer"
                className="w2-btn w2-btn-outline w2-btn-sm"
                style={{ marginTop: 12, textDecoration: 'none' }}
              >
                Open Dark Store Route ↗
              </a>
            </div>
          </>
        )}

        {/* ============================================================
            13 · DARK STORE HANDOVER & 4-DIGIT CODE
        ============================================================ */}
        {subScreen === 'handover' && (
          <>
            <div className="w2-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10, fontSize: 12, fontWeight: 700, color: '#0C4DA2' }}>
                <span>1. Hand over items</span>
                <span>2. Request code</span>
                <span>3. Enter OTP</span>
              </div>

              {acceptedItems.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 0',
                    borderTop: '1px solid #F1F5F9',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>{item.name}</div>
                    <div style={{ fontSize: 11.5, color: item.billImage ? '#1B5E20' : '#8A5300', fontWeight: 600 }}>
                      {item.billImage ? '✓ Bill attached' : 'Bill missing (optional)'}
                    </div>
                  </div>
                  {!item.billImage && (
                    <button
                      type="button"
                      className="w2-btn w2-btn-muted w2-btn-sm"
                      onClick={() => handleTriggerBillUpload(item.id)}
                    >
                      + Bill
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="w2-card">
              <div style={{ fontWeight: 700, fontSize: 14 }}>2. Request handover code from Admin</div>
              <p style={{ margin: '4px 0 10px', fontSize: 12.5, color: 'var(--w2-muted)' }}>
                {session.handoverRequestedAt
                  ? `Requested at ${formatClock(session.handoverRequestedAt)} · Ask dark store desk / Admin for the 4-digit code.`
                  : 'Tap below once you reach Visasra Dark Store desk so Admin generates your 4-digit handover PIN.'}
              </p>
              <button
                type="button"
                className="w2-btn w2-btn-outline"
                style={{ width: '100%' }}
                onClick={async () => {
                  const res = await onExecAction({
                    action: 'request_handover_code',
                    slotKey: session.slotKey,
                  });
                  if (res) {
                    showToast('Handover code requested from Admin');
                    await onRefresh();
                  }
                }}
              >
                {session.handoverRequestedAt ? 'Re-send code request to Admin' : 'Request code from admin'}
              </button>
            </div>

            <div className="w2-card">
              <div style={{ fontWeight: 700, fontSize: 14, textAlign: 'center' }}>
                3. Enter 4-digit handover code
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 12 }}>
                {[0, 1, 2, 3].map((idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      pinRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    className="w2-pin-input"
                    value={pinDigits[idx]}
                    onChange={(e) => handlePinInput(idx, e.target.value)}
                    onKeyDown={(e) => handlePinKeyDown(idx, e)}
                  />
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      {/* ============================================================
          STICKY BOTTOM CTA BAR PER SUB-SCREEN
      ============================================================ */}
      {subScreen === 'detail' && !isCompleted && (
        <div className="w2-sticky-bar">
          {isLive ? (
            <button
              type="button"
              className="w2-btn w2-btn-green"
              style={{ flex: 1 }}
              onClick={() => setSubScreen(phase === 'handover' ? 'handover' : 'live')}
            >
              Continue live shopping →
            </button>
          ) : (
            <button
              type="button"
              className="w2-btn w2-btn-primary"
              style={{ flex: 1 }}
              disabled={Boolean(anotherLiveSession)}
              onClick={() => setSubScreen(isPremium && session.storeName ? 'route' : 'go-live')}
            >
              Start shopping slot
            </button>
          )}
        </div>
      )}

      {subScreen === 'go-live' && (
        <div className="w2-sticky-bar">
          <button
            type="button"
            className="w2-btn w2-btn-green"
            style={{ flex: 1 }}
            disabled={busy || Boolean(anotherLiveSession)}
            onClick={async () => {
              setBusy(true);
              try {
                const res = await onExecAction({
                  action: 'go_live',
                  slotKey: session.slotKey,
                  locationSharingEnabled: shareLocationOnGoLive,
                });
                if (res) {
                  showToast('Slot is LIVE! Timer started.');
                  await onRefresh();
                  setSubScreen('live');
                }
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Starting live slot...' : 'Go live now'}
          </button>
        </div>
      )}

      {subScreen === 'live' && (
        <div className="w2-sticky-bar">
          <button
            type="button"
            className="w2-btn w2-btn-outline"
            style={{ flex: 1 }}
            onClick={() => setSubScreen('payments')}
          >
            Payments ({acceptedItems.length})
          </button>
          <button
            type="button"
            className="w2-btn w2-btn-dark"
            style={{ flex: 1.4 }}
            onClick={() => setSubScreen('finish')}
          >
            Finish shopping →
          </button>
        </div>
      )}

      {subScreen === 'item-add' && activeItem && (
        <div className="w2-sticky-bar">
          <button
            type="button"
            className="w2-btn w2-btn-primary"
            style={{ flex: 1 }}
            disabled={busy || (activeItem.options.length === 0 && compPhotos.length === 0)}
            onClick={handleSendToCustomer}
          >
            {busy ? 'Sending...' : 'Send to customer'}
          </button>
        </div>
      )}

      {subScreen === 'waiting' && (
        <div className="w2-sticky-bar">
          <button
            type="button"
            className="w2-btn w2-btn-outline"
            style={{ flex: 1 }}
            onClick={() => setSubScreen('item-add')}
          >
            Add photos
          </button>
          <button
            type="button"
            className="w2-btn w2-btn-primary"
            style={{ flex: 1 }}
            onClick={() => setSubScreen('live')}
          >
            Back to slot
          </button>
        </div>
      )}

      {subScreen === 'rejected' && activeItem && (
        <div className="w2-sticky-bar">
          <button
            type="button"
            className="w2-btn w2-btn-primary"
            style={{ flex: 1 }}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const res = await onExecAction({
                  action: 'source_replacement',
                  slotKey: session.slotKey,
                  itemId: activeItem.id,
                  newName: replacementName.trim() || `${activeItem.name} (Replacement)`,
                });
                const created = res?.newItem as { id?: string } | undefined;
                await onRefresh();
                if (created?.id) setActiveItemId(created.id);
                setCompPhotos([]);
                setSubScreen('item-add');
                showToast('New item ready — upload photos & send!');
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Creating item...' : 'Source a new item'}
          </button>
        </div>
      )}

      {subScreen === 'accept-qr' && activeItem && (
        <div className="w2-sticky-bar">
          <button
            type="button"
            className="w2-btn w2-btn-primary"
            style={{ flex: 1 }}
            disabled={busy || !qrUploadUrl}
            onClick={async () => {
              const amt = Number(qrAmountInput);
              if (!amt || amt <= 0) {
                showToast('Enter valid ₹ amount');
                return;
              }
              setBusy(true);
              try {
                const res = await onExecAction({
                  action: 'upload_qr',
                  slotKey: session.slotKey,
                  itemId: activeItem.id,
                  qrImage: qrUploadUrl,
                  amount: amt,
                });
                if (res) {
                  showToast('QR & price sent to Admin!');
                  await onRefresh();
                  setSubScreen('payments');
                }
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Sending...' : 'Send QR and price to admin'}
          </button>
        </div>
      )}

      {subScreen === 'finish' && (
        <div className="w2-sticky-bar">
          <button
            type="button"
            className="w2-btn w2-btn-primary"
            style={{ flex: 1 }}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const res = await onExecAction({
                  action: 'head_to_dark_store',
                  slotKey: session.slotKey,
                });
                if (res) {
                  showToast('Heading to Visasra Dark Store — store GPS paused');
                  await onRefresh();
                  setSubScreen('handover');
                }
              } finally {
                setBusy(false);
              }
            }}
          >
            Head to dark store
          </button>
        </div>
      )}

      {subScreen === 'handover' && (
        <div className="w2-sticky-bar">
          <button
            type="button"
            className="w2-btn w2-btn-green"
            style={{ flex: 1 }}
            disabled={busy || pinDigits.join('').length !== 4}
            onClick={async () => {
              const otp = pinDigits.join('');
              if (otp.length !== 4) {
                showToast('Enter 4-digit handover code');
                return;
              }
              setBusy(true);
              try {
                const res = await onExecAction({
                  action: 'finish',
                  slotKey: session.slotKey,
                  otp,
                });
                if (res) {
                  showToast('Handover verified! Earnings credited.');
                  await onRefresh();
                  onExitToSlots();
                }
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Verifying...' : 'Confirm handover'}
          </button>
        </div>
      )}
    </div>
  );
}
