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
const DARK_STORE_LINE1 = '324 Lakdikapool DownTown Mall';
const DARK_STORE_LINE2 = '4th Floor, Hyderabad, Telangana 500004';
const DARK_STORE_FULL = `${DARK_STORE_LINE1}, ${DARK_STORE_LINE2}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const COLOUR_SWATCHES: { name: string; hex: string }[] = [
  { name: 'Brass', hex: '#B5813A' },
  { name: 'Copper', hex: '#C77B5A' },
  { name: 'Wine Red', hex: '#8E1D3B' },
  { name: 'Bottle Green', hex: '#1B5E20' },
  { name: 'Royal Blue', hex: '#0C4DA2' },
  { name: 'Pink', hex: '#D81B60' },
  { name: 'Ivory', hex: '#EFECE6' },
  { name: 'Black', hex: '#14213D' },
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

function formatShortDate(slotDate?: string): string {
  if (!slotDate) return '';
  const [y, m, d] = slotDate.split('-').map(Number);
  if (!y || !m || !d) return slotDate;
  return `${MONTHS[m - 1]} ${d}`;
}

function formatSlotStartTime(slotLabel?: string): string {
  if (!slotLabel) return '11:00 AM';
  const m = slotLabel.match(/(\d{1,2}(?::\d{2})?\s*(?:AM|PM))/i);
  return m ? m[1].replace(/\s+/g, ' ').toUpperCase() : slotLabel;
}

function formatWindowRemaining(windowEndsAt?: string | null, nowMs?: number): {
  label: string;
  expired: boolean;
} {
  if (!windowEndsAt) return { label: '--', expired: false };
  const target = new Date(windowEndsAt).getTime();
  if (Number.isNaN(target)) return { label: '--', expired: false };
  const diff = Math.max(0, target - (nowMs ?? Date.now()));
  if (diff === 0) return { label: '0 min', expired: true };
  const totalMins = Math.floor(diff / 60000);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs > 0) return { label: `${hrs} h ${mins} min`, expired: false };
  const secs = Math.floor((diff % 60000) / 1000);
  return { label: `${mins} min ${String(secs).padStart(2, '0')} s`, expired: false };
}

function parseScheduledStartPreview(slotDate?: string, slotLabel?: string): Date | null {
  if (!slotDate || !slotLabel) return null;
  const m = slotLabel.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
  if (!m) return null;
  let hr = parseInt(m[1], 10);
  const min = parseInt(m[2] || '0', 10);
  const meridiem = m[3].toUpperCase();
  if (meridiem === 'PM' && hr < 12) hr += 12;
  if (meridiem === 'AM' && hr === 12) hr = 0;
  const [y, mo, day] = slotDate.split('-').map(Number);
  if (!y || !mo || !day) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  const parsed = new Date(`${y}-${pad(mo)}-${pad(day)}T${pad(hr)}:${pad(min)}:00+05:30`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getOptionImages(opt: ProductOption): string[] {
  if (Array.isArray(opt.images) && opt.images.length > 0) {
    return opt.images.filter(Boolean);
  }
  return opt.image ? [opt.image] : [];
}

const BackIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#14213D" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M15 5l-7 7 7 7" />
  </svg>
);

const BagIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 8h14l-1 12H6z" />
    <path d="M9 8V6a3 3 0 0 1 6 0v2" />
  </svg>
);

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
  const hasPurchasedInSession = useMemo(
    () => items.some((i) => i.status === 'purchased' || Boolean(i.collectedAt)),
    [items]
  );

  const computeDefaultSubScreen = (): SlotSubScreen => {
    if (initialSubScreen) return initialSubScreen;
    if (phase === 'handover' && hasPurchasedInSession) return 'handover';
    if (isLive && !isCompleted) return 'live';
    return 'detail';
  };

  const [subScreen, setSubScreen] = useState<SlotSubScreen>(computeDefaultSubScreen);
  const [activeItemId, setActiveItemId] = useState<string | null>(initialItemId || null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initialSubScreen) setSubScreen(initialSubScreen);
  }, [initialSubScreen]);

  useEffect(() => {
    if (initialItemId) setActiveItemId(initialItemId);
  }, [initialItemId]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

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

  // Go live screen state (05)
  const [shareLocationOnGoLive, setShareLocationOnGoLive] = useState<boolean>(
    session.locationSharingEnabled !== false
  );

  // Add Item Modal state (06)
  const [showAddItemModal, setShowAddItemModal] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState('1');
  const [newItemMaxPrice, setNewItemMaxPrice] = useState('');
  const [newItemNote, setNewItemNote] = useState('');

  // Add Item & Colour Options state (07)
  const [composerOpen, setComposerOpen] = useState(true);
  const [editingOptionId, setEditingOptionId] = useState<string | null>(null);
  const [compPhotos, setCompPhotos] = useState<string[]>([]);
  const [compColorName, setCompColorName] = useState('Brass');
  const [compColorHex, setCompColorHex] = useState('#B5813A');
  const [compPrice, setCompPrice] = useState('');
  const [compDesc, setCompDesc] = useState('');
  const [workerNoteInput, setWorkerNoteInput] = useState('');
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (activeItem) {
      setWorkerNoteInput(activeItem.workerNote || '');
      setCompPrice((prev) => prev || String(activeItem.estMax || activeItem.estMin || ''));
      setComposerOpen(activeItem.options.length === 0);
    }
  }, [activeItem?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rejected replacement state (09)
  const [replacementName, setReplacementName] = useState('');
  useEffect(() => {
    if (activeItem && subScreen === 'rejected') {
      setReplacementName(`${activeItem.name} (Replacement)`);
    }
  }, [activeItem?.id, subScreen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Accepted -> Send QR state (10)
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

  // Handover 4-digit PIN state (13)
  const [pinDigits, setPinDigits] = useState<string[]>(['', '', '', '']);
  const pinRefs = useRef<(HTMLInputElement | null)[]>([]);
  const billUploadItemRef = useRef<string | null>(null);
  const billInputRef = useRef<HTMLInputElement | null>(null);

  // Derived counters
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

  // Payments metrics (11)
  const sentQrCount = useMemo(
    () =>
      acceptedItems.filter(
        (i) => i.shopPaymentStatus === 'qr_uploaded' || i.shopPaymentStatus === 'paid'
      ).length,
    [acceptedItems]
  );
  const paidAmountSum = useMemo(
    () =>
      acceptedItems
        .filter((i) => i.shopPaymentStatus === 'paid')
        .reduce((s, i) => s + (i.shopPaymentAmount || i.approvedAmount || 0), 0),
    [acceptedItems]
  );
  const waitingAdminAmountSum = useMemo(
    () =>
      acceptedItems
        .filter((i) => i.shopPaymentStatus === 'qr_uploaded')
        .reduce((s, i) => s + (i.shopPaymentAmount || i.approvedAmount || 0), 0),
    [acceptedItems]
  );
  const collectedCount = useMemo(
    () => acceptedItems.filter((i) => Boolean(i.collectedAt) || i.status === 'purchased').length,
    [acceptedItems]
  );
  const notStartedItems = useMemo(
    () => items.filter((i) => i.status === 'waiting'),
    [items]
  );
  const uncollectedApprovedItems = useMemo(
    () => acceptedItems.filter((i) => i.status !== 'purchased' && !i.collectedAt),
    [acceptedItems]
  );
  const allItemsResolvedForFinish =
    collectedCount > 0 &&
    notStartedItems.length === 0 &&
    waitingItems.length === 0 &&
    uncollectedApprovedItems.length === 0;
  const allCollectedPaid =
    collectedCount > 0 &&
    uncollectedApprovedItems.length === 0 &&
    acceptedItems.every((i) => i.shopPaymentStatus === 'paid');
  const canHeadToDarkStore = allItemsResolvedForFinish && allCollectedPaid;

  const goBack = () => {
    if (subScreen === 'detail') {
      onExitToSlots();
      return;
    }
    if (subScreen === 'route' || subScreen === 'go-live' || subScreen === 'live') {
      setSubScreen('detail');
      return;
    }
    if (subScreen === 'handover') {
      setSubScreen(isCompleted ? 'detail' : 'finish');
      return;
    }
    setSubScreen(isLive ? 'live' : 'detail');
  };

  const handleSelectComposerPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    const remaining = 4 - compPhotos.length;
    if (remaining <= 0) {
      showToast('Up to 4 photos per colour option');
      return;
    }
    for (const file of files.slice(0, remaining)) {
      const url = await onUploadPhoto(file, `opt_photo_${compPhotos.length}`);
      if (url) setCompPhotos((prev) => [...prev.slice(0, 3), url]);
    }
  };

  const handleSaveColourOption = async (): Promise<boolean> => {
    if (!activeItem) return false;
    const priceNum = Number(compPrice);
    if (!priceNum || priceNum <= 0) {
      showToast('Enter price in ₹');
      return false;
    }
    if (compPhotos.length === 0) {
      showToast('Upload at least 1 photo');
      return false;
    }
    setBusy(true);
    try {
      const actionName = editingOptionId ? 'update_option' : 'upload_option';
      const res = await onExecAction({
        action: actionName,
        slotKey: session.slotKey,
        itemId: activeItem.id,
        ...(editingOptionId ? { optionId: editingOptionId } : {}),
        image: compPhotos[0],
        images: compPhotos,
        colorName: compColorName.trim() || 'Default',
        colorHex: compColorHex,
        price: priceNum,
        description: compDesc.trim() || compColorName.trim() || 'Option',
      });
      if (res) {
        showToast(editingOptionId ? 'Colour updated' : 'Colour added');
        setEditingOptionId(null);
        setCompPhotos([]);
        setCompDesc('');
        setComposerOpen(false);
        await onRefresh();
        return true;
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSendToCustomer = async () => {
    if (!activeItem) return;
    if (composerOpen && compPhotos.length > 0 && Number(compPrice) > 0) {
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
        showToast('Sent to customer');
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
    if (item.status === 'needs_options') setSubScreen('rejected');
    else if (item.status === 'approved') {
      if (item.shopPaymentStatus === 'paid' || item.shopPaymentStatus === 'qr_uploaded') setSubScreen('payments');
      else setSubScreen('accept-qr');
    } else if (item.status === 'purchased') setSubScreen('payments');
    else if (item.status === 'options_ready') setSubScreen('waiting');
    else setSubScreen('item-add');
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
    if (clean && idx < 3) pinRefs.current[idx + 1]?.focus();
  };

  const handlePinKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !pinDigits[idx] && idx > 0) {
      pinRefs.current[idx - 1]?.focus();
    }
  };

  const countdown = formatWindowRemaining(session.windowEndsAt, nowMs);
  const scheduledStart = parseScheduledStartPreview(session.order?.slotDate, session.order?.slotLabel);
  const scheduledStartLabel = formatSlotStartTime(session.order?.slotLabel);
  const durationHours = session.slotDurationHours || 3;
  const previewEnd = new Date(nowMs + durationHours * 3600000);
  const previewLateMins =
    scheduledStart && nowMs > scheduledStart.getTime()
      ? Math.floor((nowMs - scheduledStart.getTime()) / 60000)
      : 0;
  const isBeforeScheduledStart =
    !isLive && !session.onlineStartedAt && scheduledStart !== null && nowMs < scheduledStart.getTime();
  const isCheckInExpired =
    !isLive &&
    !session.onlineStartedAt &&
    scheduledStart !== null &&
    nowMs > scheduledStart.getTime() + 2 * 3600000;
  const shortDate = formatShortDate(session.order?.slotDate);
  const orderCode = session.order?.orderNumber || session.slotKey;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      {/* Hidden shared file inputs */}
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

      {/* ============================================================
          TOP HEADER PER SCREEN (Exact 03..13 Markup)
      ============================================================ */}
      {subScreen === 'detail' && (
        <header className="w2-topbar" style={{ padding: '20px 20px 14px' }}>
          <button type="button" className="w2-back-btn" onClick={goBack} aria-label="Back">
            <BackIcon />
          </button>
          <div className="w2-topbar-title">
            <h2>Slot {orderCode}</h2>
            <p>
              {isPremium ? 'Premium' : 'Local'} · {shortDate}
            </p>
          </div>
        </header>
      )}

      {subScreen === 'route' && (
        <header className="w2-topbar" style={{ padding: '20px 20px 14px' }}>
          <button type="button" className="w2-back-btn" onClick={goBack} aria-label="Back">
            <BackIcon />
          </button>
          <div className="w2-topbar-title">
            <h2>Go to preferred store</h2>
            <p>
              {isPremium ? 'Premium slot' : 'Local slot'} · {scheduledStartLabel}
            </p>
          </div>
        </header>
      )}

      {subScreen === 'go-live' && (
        <header className="w2-topbar col" style={{ padding: '20px 20px 14px' }}>
          <div style={{ fontSize: 17, fontWeight: 700, color: '#14213D' }}>Go live</div>
          <div style={{ fontSize: 12, color: '#5B6578', marginTop: 2 }}>
            Slot {orderCode} · {isPremium ? 'Premium' : 'Local'}
          </div>
        </header>
      )}

      {subScreen === 'live' && (
        <header className="w2-topbar" style={{ padding: '20px 20px 14px' }}>
          <button type="button" className="w2-back-btn" onClick={goBack} aria-label="Back">
            <BackIcon />
          </button>
          <div className="w2-topbar-title">
            <h2>Live slot</h2>
            <p>{session.storeName || 'Any local shop in Hyderabad'}</p>
          </div>
          <button
            type="button"
            className="w2-pill w2-pill-neutral"
            style={{ border: 0, cursor: 'pointer' }}
            onClick={() => setSubScreen('payments')}
          >
            Payments
          </button>
          <span className="w2-pill w2-pill-green">● Live</span>
        </header>
      )}

      {subScreen === 'item-add' && activeItem && (
        <header className="w2-topbar" style={{ padding: '20px 20px 14px' }}>
          <button type="button" className="w2-back-btn" onClick={goBack} aria-label="Back">
            <BackIcon />
          </button>
          <div className="w2-topbar-title">
            <h2>{activeItem.name}</h2>
            <p>
              Qty {activeItem.qty} · Budget ₹{activeItem.estMin.toLocaleString('en-IN')} – ₹
              {activeItem.estMax.toLocaleString('en-IN')}
            </p>
          </div>
        </header>
      )}

      {subScreen === 'waiting' && activeItem && (
        <header className="w2-topbar" style={{ padding: '20px 20px 14px' }}>
          <button type="button" className="w2-back-btn" onClick={goBack} aria-label="Back">
            <BackIcon />
          </button>
          <div className="w2-topbar-title">
            <h2>{activeItem.name}</h2>
            <p>
              Qty {activeItem.qty} · Budget ₹{activeItem.estMin.toLocaleString('en-IN')} – ₹
              {activeItem.estMax.toLocaleString('en-IN')}
            </p>
          </div>
          <span className="w2-pill w2-pill-blue">Waiting</span>
        </header>
      )}

      {subScreen === 'rejected' && activeItem && (
        <header className="w2-topbar" style={{ padding: '20px 20px 14px' }}>
          <button type="button" className="w2-back-btn" onClick={goBack} aria-label="Back">
            <BackIcon />
          </button>
          <div className="w2-topbar-title">
            <h2>{activeItem.name}</h2>
            <p>
              Qty {activeItem.qty} · Budget ₹{activeItem.estMax.toLocaleString('en-IN')}
            </p>
          </div>
          <span className="w2-pill w2-pill-red">Rejected</span>
        </header>
      )}

      {subScreen === 'accept-qr' && activeItem && (
        <header className="w2-topbar" style={{ padding: '20px 20px 14px' }}>
          <button type="button" className="w2-back-btn" onClick={goBack} aria-label="Back">
            <BackIcon />
          </button>
          <div className="w2-topbar-title">
            <h2>{activeItem.name}</h2>
            <p>
              {activeItem.options?.find((o) => o.status === 'approved')?.colorName || 'Selected'} ·
              Customer accepted
            </p>
          </div>
        </header>
      )}

      {subScreen === 'payments' && (
        <header className="w2-topbar" style={{ padding: '20px 20px 14px' }}>
          <button type="button" className="w2-back-btn" onClick={goBack} aria-label="Back">
            <BackIcon />
          </button>
          <div className="w2-topbar-title">
            <h2>Payments and collection</h2>
            <p>Slot {orderCode} · Product by product</p>
          </div>
        </header>
      )}

      {subScreen === 'finish' && (
        <header className="w2-topbar col" style={{ padding: '20px 20px 14px' }}>
          <div style={{ fontSize: 17, fontWeight: 700, color: '#14213D' }}>Finish shopping</div>
          <div style={{ fontSize: 12, color: '#5B6578', marginTop: 2 }}>
            Slot {orderCode}
            {session.windowEndsAt ? ` · Window ends ${formatClock(session.windowEndsAt)}` : ''}
          </div>
        </header>
      )}

      {subScreen === 'handover' && (
        <header className="w2-topbar col" style={{ padding: '20px 20px 14px' }}>
          <div style={{ fontSize: 17, fontWeight: 700, color: '#14213D' }}>Dark store handover</div>
          <div style={{ fontSize: 12, color: '#5B6578', marginTop: 2 }}>
            Hand items to the dark store, then get the code
          </div>
        </header>
      )}

      {/* ============================================================
          SCROLLABLE SCREEN BODY
      ============================================================ */}
      <div className="w2-scroll">
        {/* ------------------------------------------------------------
            03 · SLOT DETAIL
        ------------------------------------------------------------ */}
        {subScreen === 'detail' && (
          <>
            <div className="w2-card">
              <div style={{ fontSize: 12, color: '#5B6578' }}>Start time</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 2 }}>{scheduledStartLabel}</div>
              <div
                style={{
                  marginTop: 12,
                  background: '#E8EEF9',
                  color: '#0C4DA2',
                  borderRadius: 12,
                  padding: 12,
                  fontSize: 13,
                  lineHeight: 1.5,
                }}
              >
                <b>How the {durationHours} hours work.</b> Your {durationHours} hours start when you go
                live, not at {scheduledStartLabel}. Late starts are recorded.
              </div>
            </div>

            <div className="w2-card">
              {isPremium && session.storeName ? (
                <>
                  <div style={{ fontSize: 12, fontWeight: 600, color: '#9B0A5C' }}>
                    Customer&apos;s preferred store
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 600, marginTop: 6 }}>{session.storeName}</div>
                  <div style={{ fontSize: 13, color: '#5B6578', marginTop: 2 }}>
                    You must shop at this store for this slot.
                  </div>
                </>
              ) : (
                <>
                  <div style={{ fontSize: 12, fontWeight: 600, color: '#0C4DA2' }}>
                    Local shopping flexibility
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 600, marginTop: 6 }}>
                    Any local shop in Hyderabad
                  </div>
                  <div style={{ fontSize: 13, color: '#5B6578', marginTop: 2 }}>
                    You can choose any suitable shop once you start shopping.
                  </div>
                </>
              )}
            </div>

            {isBeforeScheduledStart && !isCompleted && (
              <div
                style={{
                  background: '#E8EEF9',
                  border: '1px solid #C5D6F2',
                  borderRadius: 14,
                  padding: 14,
                  fontSize: 13,
                  color: '#0C4DA2',
                  lineHeight: 1.5,
                }}
              >
                <b>Starts at {scheduledStartLabel}.</b> You can check the store details early, and{' '}
                <b>Go live</b> unlocks at {scheduledStartLabel} (within a 2-hour check-in window).
              </div>
            )}

            {isCheckInExpired && !isCompleted && (
              <div
                style={{
                  background: '#FDECEC',
                  border: '1px solid #F3C2C2',
                  borderRadius: 14,
                  padding: 14,
                  fontSize: 13,
                  color: '#B71C1C',
                  lineHeight: 1.5,
                }}
              >
                <b>Check-in window closed.</b> This slot expired 2 hours after {scheduledStartLabel}{' '}
                and can no longer be started. Contact Visasra Admin if a reassignment is needed.
              </div>
            )}

            {anotherLiveSession && !isLive && !isCompleted && (
              <div
                style={{
                  background: '#FFF4E5',
                  border: '1px solid #F5D9A8',
                  borderRadius: 14,
                  padding: 14,
                  fontSize: 13,
                  color: '#5D3A00',
                  lineHeight: 1.5,
                }}
              >
                <b>One slot at a time.</b> Finish live slot{' '}
                {anotherLiveSession.order?.orderNumber || anotherLiveSession.slotKey} before starting
                this one.
              </div>
            )}

            <div className="w2-card">
              <div style={{ fontSize: 13, fontWeight: 600 }}>Items to buy · {items.length}</div>
              {items.map((item, idx) => (
                <div
                  key={item.id}
                  style={{
                    marginTop: idx === 0 ? 12 : 14,
                    paddingTop: idx === 0 ? 0 : 12,
                    borderTop: idx === 0 ? 'none' : '1px solid #EDF0F5',
                  }}
                >
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    {item.image ? (
                      <img
                        src={item.image}
                        alt={item.name}
                        style={{
                          width: 48,
                          height: 48,
                          borderRadius: 12,
                          objectFit: 'cover',
                          flex: 'none',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: 48,
                          height: 48,
                          borderRadius: 12,
                          background: '#EDF0F5',
                          flex: 'none',
                        }}
                      />
                    )}
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>{item.name}</div>
                      <div style={{ fontSize: 12, color: '#5B6578' }}>
                        Qty {item.qty} · Budget ₹{item.estMin.toLocaleString('en-IN')} – ₹
                        {item.estMax.toLocaleString('en-IN')}
                      </div>
                    </div>
                  </div>
                  {item.notes && (
                    <div style={{ marginTop: 12, fontSize: 13, color: '#5B6578', lineHeight: 1.5 }}>
                      Customer note: {item.notes}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {/* ------------------------------------------------------------
            04 · PREMIUM ROUTE
        ------------------------------------------------------------ */}
        {subScreen === 'route' && (
          <>
            <div
              style={{
                height: 200,
                borderRadius: 16,
                background: '#E8EEF9',
                position: 'relative',
                overflow: 'hidden',
                border: '1px solid #D5DEEE',
              }}
            >
              <svg width="100%" height="100%" viewBox="0 0 350 200" preserveAspectRatio="none">
                <path
                  d="M40 170 C 90 150, 110 90, 170 96 S 260 40, 310 40"
                  fill="none"
                  stroke="#0C4DA2"
                  strokeWidth="4"
                  strokeDasharray="2 9"
                  strokeLinecap="round"
                />
                <circle cx="40" cy="170" r="7" fill="#0C4DA2" />
                <path
                  d="M310 22 C 300 22, 292 30, 292 40 C 292 52, 310 66, 310 66 S 328 52, 328 40 C 328 30, 320 22, 310 22 Z"
                  fill="#9B0A5C"
                />
                <circle cx="310" cy="40" r="4" fill="#FFFFFF" />
              </svg>
              <div
                style={{
                  position: 'absolute',
                  left: 14,
                  bottom: 12,
                  background: '#FFFFFF',
                  borderRadius: 10,
                  padding: '6px 10px',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                You are here
              </div>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                  `${session.storeName || ''} ${session.storeAddress || 'Hyderabad'}`
                )}`}
                target="_blank"
                rel="noreferrer"
                style={{
                  position: 'absolute',
                  right: 14,
                  bottom: 12,
                  background: '#0C4DA2',
                  color: '#FFFFFF',
                  borderRadius: 10,
                  padding: '6px 10px',
                  fontSize: 12,
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                Open Maps ↗
              </a>
            </div>

            <div className="w2-card">
              <div style={{ fontSize: 12, fontWeight: 600, color: '#9B0A5C' }}>Preferred store</div>
              <div style={{ fontSize: 17, fontWeight: 700, marginTop: 6 }}>
                {session.storeName || 'Preferred Store'}
              </div>
              <div style={{ fontSize: 13, color: '#5B6578', marginTop: 2 }}>
                {session.storeAddress || 'Hyderabad, Telangana'}
              </div>
            </div>

            <div className="w2-card">
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>What to do</div>
              <div style={{ display: 'flex', gap: 12, marginBottom: 12 }}>
                <div
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: '50%',
                    background: '#0C4DA2',
                    color: '#FFFFFF',
                    fontSize: 12,
                    fontWeight: 700,
                    display: 'grid',
                    placeItems: 'center',
                    flex: 'none',
                  }}
                >
                  1
                </div>
                <div style={{ fontSize: 14, lineHeight: 1.45 }}>
                  Reach the store before {scheduledStartLabel}.
                </div>
              </div>
              <div style={{ display: 'flex', gap: 12, marginBottom: 12 }}>
                <div
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: '50%',
                    background: '#0C4DA2',
                    color: '#FFFFFF',
                    fontSize: 12,
                    fontWeight: 700,
                    display: 'grid',
                    placeItems: 'center',
                    flex: 'none',
                  }}
                >
                  2
                </div>
                <div style={{ fontSize: 14, lineHeight: 1.45 }}>
                  Tap Go live once you are inside (from {scheduledStartLabel}). The timer and Admin tracking start then.
                </div>
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                <div
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: '50%',
                    background: '#0C4DA2',
                    color: '#FFFFFF',
                    fontSize: 12,
                    fontWeight: 700,
                    display: 'grid',
                    placeItems: 'center',
                    flex: 'none',
                  }}
                >
                  3
                </div>
                <div style={{ fontSize: 14, lineHeight: 1.45 }}>
                  Buy items here. Only this store counts for this slot.
                </div>
              </div>
            </div>

            <div style={{ fontSize: 13, color: '#5B6578', lineHeight: 1.5, padding: '0 4px' }}>
              Cannot reach this store? Call Visasra Ops before the slot. Do not change the store yourself.
            </div>
          </>
        )}

        {/* ------------------------------------------------------------
            05 · GO LIVE & SHIFTED TIMER
        ------------------------------------------------------------ */}
        {subScreen === 'go-live' && (
          <>
            <div className="w2-card" style={{ padding: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#5B6578' }}>
                <span>Scheduled start</span>
                <span>{scheduledStartLabel}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 13,
                  color: '#5B6578',
                  marginTop: 10,
                }}
              >
                <span>Your go-live time</span>
                <span style={{ color: '#14213D', fontWeight: 600 }}>
                  {formatClock(new Date(nowMs).toISOString())}
                </span>
              </div>
              <div style={{ height: 1, background: '#EDF0F5', margin: '14px 0' }} />
              <div style={{ fontSize: 12, color: '#5B6578' }}>Your {durationHours}-hour window</div>
              <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }} className="tnum">
                {formatClock(new Date(nowMs).toISOString())} – {formatClock(previewEnd.toISOString())}
              </div>
            </div>

            {isBeforeScheduledStart && (
              <div
                style={{
                  background: '#E8EEF9',
                  border: '1px solid #C5D6F2',
                  borderRadius: 14,
                  padding: 14,
                  fontSize: 13,
                  lineHeight: 1.55,
                  color: '#0C4DA2',
                }}
              >
                <b>Slot starts at {scheduledStartLabel}.</b> You cannot go live before your scheduled
                start time. Stay ready near the store and tap Go live at {scheduledStartLabel}.
              </div>
            )}

            {isCheckInExpired && (
              <div
                style={{
                  background: '#FDECEC',
                  border: '1px solid #F3C2C2',
                  borderRadius: 14,
                  padding: 14,
                  fontSize: 13,
                  lineHeight: 1.55,
                  color: '#B71C1C',
                }}
              >
                <b>Slot check-in expired (+{previewLateMins} minutes).</b> Shoppers can join up to
                2 hours after {scheduledStartLabel}. After 2 hours the slot closes and cannot be started.
              </div>
            )}

            {!isBeforeScheduledStart && !isCheckInExpired && previewLateMins > 0 && (
              <div
                style={{
                  background: '#FFF4E5',
                  border: '1px solid #F5D9A8',
                  borderRadius: 14,
                  padding: 14,
                  fontSize: 13,
                  lineHeight: 1.55,
                  color: '#5D3A00',
                }}
              >
                <b>You are {previewLateMins} minutes late.</b> This delay is recorded (allowed up to 2 hours). Your window
                moves to {formatClock(new Date(nowMs).toISOString())} –{' '}
                {formatClock(previewEnd.toISOString())} so the customer still gets {durationHours} full
                hours.
              </div>
            )}

            <div className="w2-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>Share live location</div>
                  <div style={{ fontSize: 12, color: '#5B6578', marginTop: 2 }}>
                    Only Visasra Admin / Ops can see where you are until the slot ends. Never shared with customer.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShareLocationOnGoLive((v) => !v)}
                  style={{
                    width: 44,
                    height: 26,
                    borderRadius: 999,
                    border: 0,
                    background: shareLocationOnGoLive ? '#2E7D32' : '#CBD5E1',
                    position: 'relative',
                    flex: 'none',
                    cursor: 'pointer',
                  }}
                  aria-label="Share live location"
                >
                  <div
                    style={{
                      position: 'absolute',
                      top: 3,
                      right: shareLocationOnGoLive ? 3 : 'auto',
                      left: shareLocationOnGoLive ? 'auto' : 3,
                      width: 20,
                      height: 20,
                      borderRadius: '50%',
                      background: '#FFFFFF',
                    }}
                  />
                </button>
              </div>
            </div>

            <div className="w2-card" style={{ fontSize: 13, lineHeight: 1.6, color: '#5B6578' }}>
              {isPremium && session.storeName ? (
                <>
                  Confirm you are inside <b style={{ color: '#14213D' }}>{session.storeName}</b>. Going
                  live from another place is not allowed for a premium slot.
                </>
              ) : (
                <>
                  Confirm you are inside a shop and ready to photograph options for the customer.
                </>
              )}
            </div>
          </>
        )}

        {/* ------------------------------------------------------------
            06 · LIVE SLOT
        ------------------------------------------------------------ */}
        {subScreen === 'live' && (
          <>
            <div className="w2-hero-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 12, opacity: 0.85 }}>Time left in your window</div>
              <div
                style={{ fontSize: 30, fontWeight: 700, marginTop: 2 }}
                className="tnum"
              >
                {countdown.label}
              </div>
              <div
                onClick={async () => {
                  const next = session.locationSharingEnabled === false;
                  await onExecAction({
                    action: 'toggle_slot_location',
                    slotKey: session.slotKey,
                    enabled: next,
                  });
                  await onRefresh();
                  showToast(next ? 'Location sharing on' : 'Location sharing paused');
                }}
                style={{ fontSize: 12, opacity: 0.85, marginTop: 4, cursor: 'pointer', textDecoration: 'underline', textDecorationColor: 'rgba(255,255,255,0.4)' }}
              >
                Ends {formatClock(session.windowEndsAt)} · Admin location sharing{' '}
                {session.locationSharingEnabled !== false ? 'on' : 'paused'}
                {(session.lateMinutes || 0) > 0 ? ` · +${session.lateMinutes}m late` : ''}
              </div>
            </div>

            {/* 3-Column Summary Strip */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>
              <div className="w2-card" style={{ padding: 10, textAlign: 'center', borderRadius: 14 }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: '#1B5E20' }} className="tnum">
                  {acceptedItems.length}
                </div>
                <div style={{ fontSize: 11, color: '#5B6578' }}>Accepted</div>
              </div>
              <div className="w2-card" style={{ padding: 10, textAlign: 'center', borderRadius: 14 }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: '#0C4DA2' }} className="tnum">
                  {waitingItems.length}
                </div>
                <div style={{ fontSize: 11, color: '#5B6578' }}>Waiting</div>
              </div>
              <div className="w2-card" style={{ padding: 10, textAlign: 'center', borderRadius: 14 }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: '#B71C1C' }} className="tnum">
                  {rejectedItems.length}
                </div>
                <div style={{ fontSize: 11, color: '#5B6578' }}>Rejected</div>
              </div>
            </div>

            <div className="w2-section-hd">Items</div>

            {/* Sourcing / Waiting / Rejected Cards */}
            {activeSourcingItems.map((item) => {
              const isRej = item.status === 'needs_options';
              const isWait = item.status === 'options_ready';
              return (
                <div
                  key={item.id}
                  className={`w2-card ${isRej ? 'rejected' : ''}`}
                  style={{ padding: 14, cursor: 'pointer' }}
                  onClick={() => handleOpenItem(item)}
                >
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    {item.image ? (
                      <img
                        src={item.image}
                        alt=""
                        style={{ width: 46, height: 46, borderRadius: 12, objectFit: 'cover', flex: 'none' }}
                      />
                    ) : (
                      <div style={{ width: 46, height: 46, borderRadius: 12, background: '#EDF0F5', flex: 'none' }} />
                    )}
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>{item.name}</div>
                      <div style={{ fontSize: 12, color: '#5B6578' }}>
                        {isWait
                          ? `${item.options.length} colours sent · ₹${item.estMin.toLocaleString('en-IN')} – ₹${item.estMax.toLocaleString('en-IN')}`
                          : `Qty ${item.qty} · Budget ₹${item.estMax.toLocaleString('en-IN')}`}
                      </div>
                    </div>
                    <span
                      className={`w2-pill ${
                        isRej ? 'w2-pill-red' : isWait ? 'w2-pill-blue' : 'w2-pill-neutral'
                      }`}
                    >
                      {isRej ? 'Rejected' : isWait ? 'Waiting' : 'Sourcing'}
                    </span>
                  </div>

                  {isWait && (
                    <div style={{ marginTop: 10, fontSize: 12, color: '#5B6578' }}>
                      Customer will accept or reject. You can keep shopping.
                    </div>
                  )}

                  {isRej && (
                    <button
                      type="button"
                      className="w2-btn w2-btn-dark"
                      style={{ marginTop: 12, borderRadius: 12, padding: 11, fontSize: 14 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenItem(item);
                      }}
                    >
                      Source a new item
                    </button>
                  )}
                </div>
              );
            })}

            {/* Accepted by Customer Section at Bottom */}
            {acceptedItems.length > 0 && (
              <>
                <div className="w2-section-hd" style={{ color: '#1B5E20' }}>
                  Accepted by Customer
                </div>
                {acceptedItems.map((item) => {
                  const approvedOpt = item.options?.find((o) => o.status === 'approved');
                  const thumb = approvedOpt ? getOptionImages(approvedOpt)[0] : item.image;
                  const amt = item.shopPaymentAmount || item.approvedAmount || approvedOpt?.price || item.estMax;
                  const isPaid = item.shopPaymentStatus === 'paid';
                  const isSent = item.shopPaymentStatus === 'qr_uploaded';
                  const isCollected = Boolean(item.collectedAt) || item.status === 'purchased';

                  return (
                    <div
                      key={item.id}
                      className="w2-card accepted"
                      style={{ padding: 14, cursor: 'pointer' }}
                      onClick={() => handleOpenItem(item)}
                    >
                      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                        {thumb ? (
                          <img
                            src={thumb}
                            alt=""
                            style={{ width: 46, height: 46, borderRadius: 12, objectFit: 'cover', flex: 'none' }}
                          />
                        ) : (
                          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#EDF0F5', flex: 'none' }} />
                        )}
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 14, fontWeight: 600 }}>{item.name}</div>
                          <div style={{ fontSize: 12, color: '#5B6578' }}>
                            {approvedOpt?.colorName ? `${approvedOpt.colorName} · ` : ''}₹
                            {amt.toLocaleString('en-IN')}
                          </div>
                        </div>
                        <span className="w2-pill w2-pill-green">
                          {isCollected ? 'Collected' : 'Accepted'}
                        </span>
                      </div>

                      {!isSent && !isPaid && !isCollected ? (
                        <button
                          type="button"
                          className="w2-btn w2-btn-green"
                          style={{ marginTop: 12, borderRadius: 12, padding: 11, fontSize: 14 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveItemId(item.id);
                            setSubScreen('accept-qr');
                          }}
                        >
                          Send QR and price to admin
                        </button>
                      ) : !isCollected ? (
                        <button
                          type="button"
                          className={`w2-btn ${isPaid ? 'w2-btn-green' : 'w2-btn-outline-blue'}`}
                          style={{ marginTop: 12, borderRadius: 12, padding: 11, fontSize: 14 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveItemId(item.id);
                            setSubScreen('payments');
                          }}
                        >
                          {isPaid ? 'Admin paid · Open Payments' : 'QR sent · Check Payments'}
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </>
            )}

            {/* Add Item Modal */}
            {showAddItemModal && (
              <div
                style={{
                  position: 'fixed',
                  inset: 0,
                  background: 'rgba(20, 33, 61, 0.45)',
                  zIndex: 60,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 18,
                }}
              >
                <div className="w2-card" style={{ width: '100%', maxWidth: 370 }}>
                  <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>Add item</div>
                  <input
                    className="w2-input"
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    placeholder="Item name"
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
                    <input
                      className="w2-input"
                      type="number"
                      value={newItemQty}
                      onChange={(e) => setNewItemQty(e.target.value)}
                      placeholder="Qty"
                    />
                    <input
                      className="w2-input"
                      type="number"
                      value={newItemMaxPrice}
                      onChange={(e) => setNewItemMaxPrice(e.target.value)}
                      placeholder="Budget ₹"
                    />
                  </div>
                  <input
                    className="w2-input"
                    style={{ marginTop: 10 }}
                    value={newItemNote}
                    onChange={(e) => setNewItemNote(e.target.value)}
                    placeholder="Note (optional)"
                  />
                  <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                    <button
                      type="button"
                      className="w2-btn w2-btn-outline"
                      style={{ flex: 1, padding: 11, fontSize: 14 }}
                      onClick={() => setShowAddItemModal(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="w2-btn w2-btn-primary"
                      style={{ flex: 1, padding: 11, fontSize: 14 }}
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
                          showToast('Item added');
                        }
                      }}
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* ------------------------------------------------------------
            07 · ADD ITEM AND OPTIONS (REPEATABLE N TIMES)
        ------------------------------------------------------------ */}
        {subScreen === 'item-add' && activeItem && (
          <>
            <div className="w2-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 600 }}>
                <span>Photos</span>
                <span style={{ color: '#5B6578', fontWeight: 500 }}>{compPhotos.length} of 4</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 8, marginTop: 12 }}>
                {[0, 1, 2, 3].map((idx) => {
                  const url = compPhotos[idx];
                  if (url) {
                    return (
                      <div key={idx} style={{ position: 'relative', aspectRatio: '1' }}>
                        <img
                          src={url}
                          alt=""
                          style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 12 }}
                        />
                        <button
                          type="button"
                          onClick={() => setCompPhotos((prev) => prev.filter((_, i) => i !== idx))}
                          style={{
                            position: 'absolute',
                            top: -6,
                            right: -6,
                            width: 20,
                            height: 20,
                            borderRadius: '50%',
                            border: 0,
                            background: '#14213D',
                            color: '#FFFFFF',
                            fontSize: 12,
                            cursor: 'pointer',
                            lineHeight: 1,
                          }}
                        >
                          ×
                        </button>
                      </div>
                    );
                  }
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      style={{
                        aspectRatio: '1',
                        borderRadius: 12,
                        border: '1.5px dashed #9AA6B8',
                        background: '#FFFFFF',
                        display: 'grid',
                        placeItems: 'center',
                        color: '#0C4DA2',
                        fontSize: 22,
                        fontWeight: 500,
                        cursor: 'pointer',
                      }}
                    >
                      +
                    </button>
                  );
                })}
              </div>

              <div style={{ fontSize: 12, color: '#5B6578', marginTop: 10 }}>
                {uploadingDoc?.startsWith('opt_photo')
                  ? 'Uploading photo...'
                  : 'Show the item, its label and the price tag. Up to 4 photos.'}
              </div>
            </div>

            {/* Colour options Card */}
            <div className="w2-card">
              <div style={{ fontSize: 13, fontWeight: 600 }}>Colour options</div>
              <div style={{ fontSize: 12, color: '#5B6578', marginTop: 2 }}>
                Add each colour you find. Customer picks one.
              </div>

              {activeItem.options.map((opt) => {
                const imgs = getOptionImages(opt);
                return (
                  <div
                    key={opt.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      marginTop: 14,
                      paddingBottom: 12,
                      borderBottom: '1px solid #EDF0F5',
                    }}
                  >
                    <div
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: '50%',
                        background: opt.colorHex || '#B5813A',
                        border: '2px solid #FFFFFF',
                        boxShadow: '0 0 0 1px #D5DEEE',
                        flex: 'none',
                      }}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>{opt.colorName || 'Option'}</div>
                      <div style={{ fontSize: 12, color: '#5B6578' }}>
                        {imgs.length} {imgs.length === 1 ? 'photo' : 'photos'} · ₹
                        {opt.price.toLocaleString('en-IN')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingOptionId(opt.id);
                        setCompPhotos(imgs.slice(0, 4));
                        setCompColorName(opt.colorName || 'Default');
                        setCompColorHex(opt.colorHex || '#B5813A');
                        setCompPrice(String(opt.price));
                        setCompDesc(opt.description || '');
                        setComposerOpen(true);
                      }}
                      style={{
                        border: 0,
                        background: 'none',
                        fontSize: 12,
                        color: '#0C4DA2',
                        fontWeight: 600,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      Edit
                    </button>
                  </div>
                );
              })}

              {!composerOpen ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingOptionId(null);
                    setCompPhotos([]);
                    setComposerOpen(true);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    marginTop: 12,
                    border: 0,
                    background: 'none',
                    padding: 0,
                    cursor: 'pointer',
                    width: '100%',
                    textAlign: 'left',
                  }}
                >
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      border: '1.5px dashed #9AA6B8',
                      flex: 'none',
                    }}
                  />
                  <div style={{ flex: 1, fontSize: 14, color: '#0C4DA2', fontWeight: 600 }}>
                    Add another colour
                  </div>
                </button>
              ) : (
                <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #EDF0F5' }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                    {COLOUR_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        onClick={() => {
                          setCompColorName(sw.name);
                          setCompColorHex(sw.hex);
                        }}
                        title={sw.name}
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: '50%',
                          background: sw.hex,
                          border: compColorHex === sw.hex ? '2px solid #0C4DA2' : '2px solid #FFFFFF',
                          boxShadow: '0 0 0 1px #D5DEEE',
                          cursor: 'pointer',
                        }}
                      />
                    ))}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 8 }}>
                    <input
                      className="w2-input"
                      value={compColorName}
                      onChange={(e) => setCompColorName(e.target.value)}
                      placeholder="Colour name"
                    />
                    <input
                      className="w2-input"
                      type="number"
                      value={compPrice}
                      onChange={(e) => setCompPrice(e.target.value)}
                      placeholder="Price ₹"
                    />
                  </div>
                  <button
                    type="button"
                    className="w2-btn w2-btn-outline-blue"
                    style={{ marginTop: 10, padding: 10, fontSize: 13.5 }}
                    disabled={busy}
                    onClick={handleSaveColourOption}
                  >
                    {editingOptionId ? 'Save colour changes' : 'Save colour option'}
                  </button>
                </div>
              )}
            </div>

            <div className="w2-card">
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Note for customer</div>
              <textarea
                className="w2-input"
                rows={2}
                value={workerNoteInput}
                onChange={(e) => setWorkerNoteInput(e.target.value)}
                placeholder="Brass is the closest to your photo. Copper is lighter."
              />
            </div>
          </>
        )}

        {/* ------------------------------------------------------------
            08 · WAITING FOR CUSTOMER
        ------------------------------------------------------------ */}
        {subScreen === 'waiting' && activeItem && (
          <>
            <div className="w2-card">
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 14 }}>Progress</div>
              <div style={{ display: 'flex', gap: 12 }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      background: '#2E7D32',
                      color: '#FFFFFF',
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    ✓
                  </div>
                  <div style={{ width: 2, flex: 1, background: '#2E7D32', minHeight: 26 }} />
                </div>
                <div style={{ paddingBottom: 16 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>Sent to customer</div>
                  <div style={{ fontSize: 12, color: '#5B6578' }}>
                    {activeItem.options[0]?.createdAt ? formatClock(activeItem.options[0].createdAt) : 'Just now'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 12 }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      border: '2px solid #0C4DA2',
                      background: '#FFFFFF',
                      flex: 'none',
                    }}
                  />
                  <div style={{ width: 2, flex: 1, background: '#E3E7EE', minHeight: 26 }} />
                </div>
                <div style={{ paddingBottom: 16 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#0C4DA2' }}>
                    Customer decision
                  </div>
                  <div style={{ fontSize: 12, color: '#5B6578' }}>Accept or reject this item</div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 12 }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      border: '2px solid #C8CFDB',
                      background: '#FFFFFF',
                      flex: 'none',
                    }}
                  />
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 500, color: '#5B6578' }}>
                    Buy and send shop QR
                  </div>
                </div>
              </div>
            </div>

            <div className="w2-section-hd">Colours sent to customer</div>
            <div className="w2-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {activeItem.options.map((opt, idx) => {
                const imgs = getOptionImages(opt);
                return (
                  <div
                    key={opt.id}
                    style={{
                      display: 'flex',
                      gap: 12,
                      alignItems: 'center',
                      borderTop: idx === 0 ? 'none' : '1px solid #EDF0F5',
                      paddingTop: idx === 0 ? 0 : 12,
                    }}
                  >
                    {imgs[0] ? (
                      <img
                        src={imgs[0]}
                        alt=""
                        style={{ width: 44, height: 44, borderRadius: 12, objectFit: 'cover', flex: 'none' }}
                      />
                    ) : (
                      <div style={{ width: 44, height: 44, borderRadius: 12, background: '#CFD7E3', flex: 'none' }} />
                    )}
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>{opt.colorName || 'Option'}</div>
                      <div style={{ fontSize: 12, color: '#5B6578' }}>
                        ₹{opt.price.toLocaleString('en-IN')} · {imgs.length}{' '}
                        {imgs.length === 1 ? 'photo' : 'photos'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ fontSize: 13, color: '#5B6578', lineHeight: 1.5, padding: '0 4px' }}>
              You do not need to wait here. Keep shopping, and this item will update when the customer replies.
            </div>
          </>
        )}

        {/* ------------------------------------------------------------
            09 · REJECTED, SOURCE NEW
        ------------------------------------------------------------ */}
        {subScreen === 'rejected' && activeItem && (
          <>
            <div className="w2-card rejected">
              <div style={{ fontSize: 13, fontWeight: 600, color: '#B71C1C' }}>
                Customer rejected this item
              </div>
              <div style={{ fontSize: 14, lineHeight: 1.5, marginTop: 8, color: '#14213D' }}>
                “{activeItem.rejectionReason || 'Customer requested a different option'}”
              </div>
              <div style={{ fontSize: 12, color: '#5B6578', marginTop: 8 }}>
                {activeItem.rejectedAt ? `Rejected ${formatClock(activeItem.rejectedAt)}` : 'Rejected'}
              </div>
            </div>

            <div className="w2-card">
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>What happens next</div>
              <div style={{ fontSize: 13, color: '#5B6578', lineHeight: 1.6 }}>
                Find a replacement that matches the note. Send new photos to the customer. The rejected
                item stays in your history for admin to see.
              </div>
            </div>

            <div className="w2-card">
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>Previous photos</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 8 }}>
                {activeItem.options
                  .flatMap((o) => getOptionImages(o))
                  .slice(0, 4)
                  .map((url, idx) => (
                    <img
                      key={idx}
                      src={url}
                      alt=""
                      style={{ width: '100%', aspectRatio: '1', borderRadius: 12, objectFit: 'cover' }}
                    />
                  ))}
              </div>
            </div>

            <div className="w2-card">
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Replacement item</div>
              <div style={{ fontSize: 13, color: '#5B6578', marginBottom: 12 }}>
                Choose what you bought instead. This will become a new item in the slot.
              </div>
              <input
                className="w2-input"
                value={replacementName}
                onChange={(e) => setReplacementName(e.target.value)}
                placeholder="Replacement item name"
              />
            </div>
          </>
        )}

        {/* ------------------------------------------------------------
            10 · ACCEPTED, SEND QR TO ADMIN
        ------------------------------------------------------------ */}
        {subScreen === 'accept-qr' && activeItem && (
          <>
            <div
              style={{
                background: '#E8F5E9',
                border: '1px solid #C8E6C9',
                borderRadius: 14,
                padding: 14,
                fontSize: 13,
                lineHeight: 1.5,
                color: '#1B5E20',
              }}
            >
              <b>Customer accepted.</b> Send this item&apos;s shop QR and price to admin. Do not pay
              the shop yourself.
            </div>

            <div className="w2-card">
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>Shop QR for this item</div>
              {qrUploadUrl ? (
                <div
                  onClick={() => qrInputRef.current?.click()}
                  style={{
                    height: 170,
                    border: '1.5px dashed #9AA6B8',
                    borderRadius: 14,
                    display: 'grid',
                    placeItems: 'center',
                    overflow: 'hidden',
                    cursor: 'pointer',
                    background: '#FAFBFD',
                  }}
                >
                  <img
                    src={qrUploadUrl}
                    alt="Shop QR"
                    style={{ maxHeight: 156, maxWidth: '100%', objectFit: 'contain' }}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => qrInputRef.current?.click()}
                  style={{
                    width: '100%',
                    height: 170,
                    border: '1.5px dashed #9AA6B8',
                    borderRadius: 14,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    color: '#0C4DA2',
                    fontSize: 13,
                    fontWeight: 600,
                    background: '#FAFBFD',
                    cursor: 'pointer',
                  }}
                >
                  <svg
                    width="34"
                    height="34"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="3" y="3" width="7" height="7" rx="1" />
                    <rect x="14" y="3" width="7" height="7" rx="1" />
                    <rect x="3" y="14" width="7" height="7" rx="1" />
                    <path d="M14 14h3v3h-3zM19 19h2v2h-2zM14 19h3" />
                  </svg>
                  {uploadingDoc === 'shop_qr' ? 'Uploading QR...' : 'Scan or upload the shop QR'}
                </button>
              )}

              <div style={{ fontSize: 12, color: '#5B6578', marginTop: 10 }}>
                Use the QR printed at the shop counter for this item. Not your own QR.
              </div>

              <div style={{ fontSize: 12, fontWeight: 600, color: '#5B6578', marginTop: 16 }}>
                Price to pay the shop (₹)
              </div>
              <input
                type="number"
                className="w2-input tnum"
                style={{ fontSize: 20, fontWeight: 700, marginTop: 6 }}
                value={qrAmountInput}
                onChange={(e) => setQrAmountInput(e.target.value)}
                placeholder="1850"
              />
            </div>

            <div className="w2-card">
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 14 }}>What happens next</div>
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', marginBottom: 14 }}>
                <div
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    background: '#0C4DA2',
                    color: '#FFFFFF',
                    fontSize: 12,
                    fontWeight: 700,
                    display: 'grid',
                    placeItems: 'center',
                    flex: 'none',
                  }}
                >
                  1
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>Send QR and price to admin</div>
                  <div style={{ fontSize: 12, color: '#5B6578' }}>You are here</div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', marginBottom: 14 }}>
                <div
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    border: '1.5px solid #C8CFDB',
                    color: '#5B6578',
                    fontSize: 12,
                    fontWeight: 700,
                    display: 'grid',
                    placeItems: 'center',
                    flex: 'none',
                  }}
                >
                  2
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#5B6578' }}>
                    Admin pays the shop
                  </div>
                  <div style={{ fontSize: 12, color: '#5B6578' }}>Shown on the item and in Payments</div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    border: '1.5px solid #C8CFDB',
                    color: '#5B6578',
                    fontSize: 12,
                    fontWeight: 700,
                    display: 'grid',
                    placeItems: 'center',
                    flex: 'none',
                  }}
                >
                  3
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#5B6578' }}>
                    Collect the product
                  </div>
                  <div style={{ fontSize: 12, color: '#5B6578' }}>
                    Only after admin confirms payment
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {/* ------------------------------------------------------------
            11 · PAYMENTS AND COLLECTION
        ------------------------------------------------------------ */}
        {subScreen === 'payments' && (
          <>
            <div className="w2-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#5B6578' }}>
                <span>Items sent to admin</span>
                <span style={{ fontWeight: 600, color: '#14213D' }} className="tnum">
                  {sentQrCount} of {acceptedItems.length}
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 13,
                  color: '#5B6578',
                  marginTop: 8,
                }}
              >
                <span>Admin has paid</span>
                <span style={{ fontWeight: 600, color: '#1B5E20' }} className="tnum">
                  ₹{paidAmountSum.toLocaleString('en-IN')}
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 13,
                  color: '#5B6578',
                  marginTop: 8,
                }}
              >
                <span>Waiting for admin</span>
                <span style={{ fontWeight: 600, color: '#8A5300' }} className="tnum">
                  ₹{waitingAdminAmountSum.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {items.map((item) => {
              const isPaid = item.shopPaymentStatus === 'paid';
              const isSent = item.shopPaymentStatus === 'qr_uploaded';
              const isCollected = Boolean(item.collectedAt) || item.status === 'purchased';
              const isApproved = item.status === 'approved' || item.status === 'purchased';
              const amt = item.shopPaymentAmount || item.approvedAmount || item.estMax;

              if (!isApproved) {
                return (
                  <div key={item.id} className="w2-card" style={{ padding: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 12,
                          background: '#EEF2F6',
                          color: '#5B6578',
                          display: 'grid',
                          placeItems: 'center',
                          flex: 'none',
                        }}
                      >
                        <BagIcon />
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 14, fontWeight: 600 }}>{item.name}</div>
                        <div style={{ fontSize: 12, color: '#5B6578' }}>
                          Waiting for customer to accept
                        </div>
                      </div>
                      <span className="w2-pill w2-pill-blue">Waiting</span>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={item.id}
                  className={`w2-card ${isPaid || isCollected ? 'accepted' : isSent ? 'waiting-admin' : ''}`}
                  style={{ padding: 14 }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        background: isPaid || isCollected ? '#E8F5E9' : isSent ? '#FDF3E4' : '#EEF2F6',
                        color: isPaid || isCollected ? '#1B5E20' : isSent ? '#8A5300' : '#5B6578',
                        display: 'grid',
                        placeItems: 'center',
                        flex: 'none',
                      }}
                    >
                      <BagIcon />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>{item.name}</div>
                      <div style={{ fontSize: 12, color: '#5B6578' }}>
                        ₹{amt.toLocaleString('en-IN')}
                        {isSent && item.qrSentAt ? ` · QR sent ${formatClock(item.qrSentAt)}` : ''}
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
                      {isCollected ? 'Collected' : isPaid ? 'Admin paid' : isSent ? 'Admin paying' : 'Send QR'}
                    </span>
                  </div>

                  {!isSent && !isPaid && !isCollected && (
                    <button
                      type="button"
                      className="w2-btn w2-btn-primary"
                      style={{ marginTop: 12, borderRadius: 12, padding: 11, fontSize: 13 }}
                      onClick={() => {
                        setActiveItemId(item.id);
                        setSubScreen('accept-qr');
                      }}
                    >
                      Send QR and price to admin
                    </button>
                  )}

                  {isSent && !isPaid && (
                    <>
                      <div style={{ marginTop: 12, fontSize: 12, color: '#5B6578', lineHeight: 1.5 }}>
                        Do not collect yet. You will see a payment confirmation here first.
                        {item.paymentNudgeAt ? ` Nudged at ${formatClock(item.paymentNudgeAt)}.` : ''}
                      </div>
                      <button
                        type="button"
                        className="w2-btn w2-btn-outline-blue"
                        style={{ marginTop: 12, borderRadius: 12, padding: 10, fontSize: 13 }}
                        onClick={async () => {
                          const res = await onExecAction({
                            action: 'nudge_payment',
                            slotKey: session.slotKey,
                            itemId: item.id,
                          });
                          if (res) {
                            showToast('Asked admin to check payment');
                            await onRefresh();
                          }
                        }}
                      >
                        Ask admin to check payment
                      </button>
                    </>
                  )}

                  {isPaid && (
                    <>
                      <div
                        style={{
                          marginTop: 12,
                          fontSize: 12,
                          color: '#1B5E20',
                          background: '#F1F8F2',
                          borderRadius: 10,
                          padding: 10,
                        }}
                      >
                        {isCollected
                          ? 'Collected for Visasra Dark Store.'
                          : 'Payment received. Collect this product from the shop now.'}
                      </div>
                      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                        <button
                          type="button"
                          className="w2-btn w2-btn-outline"
                          style={{ flex: 1, borderRadius: 12, padding: 10, fontSize: 12.5 }}
                          onClick={() => handleTriggerBillUpload(item.id)}
                        >
                          {item.billImage ? 'Bill attached' : 'Upload bill'}
                        </button>
                        {!isCollected && (
                          <button
                            type="button"
                            className="w2-btn w2-btn-green"
                            style={{ flex: 1.6, borderRadius: 12, padding: 10, fontSize: 13 }}
                            onClick={async () => {
                              const res = await onExecAction({
                                action: 'bought',
                                slotKey: session.slotKey,
                                itemId: item.id,
                              });
                              if (res) {
                                showToast('Collected for dark store');
                                await onRefresh();
                              }
                            }}
                          >
                            Collected, send to dark store
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}

            <div style={{ fontSize: 12, color: '#5B6578', lineHeight: 1.5, padding: '0 4px' }}>
              Each product is paid and collected on its own. You get paid for the slot after admin
              confirms the handover code.
            </div>
          </>
        )}

        {/* ------------------------------------------------------------
            12 · COMPLETE SHOPPING
        ------------------------------------------------------------ */}
        {subScreen === 'finish' && (
          <>
            <div className="w2-card">
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>
                Before you leave the market
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, padding: '6px 0' }}>
                <div
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 6,
                    background: allItemsResolvedForFinish ? '#2E7D32' : '#EDF0F5',
                    color: '#FFFFFF',
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: 12,
                    fontWeight: 700,
                    flex: 'none',
                  }}
                >
                  {allItemsResolvedForFinish ? '✓' : ''}
                </div>
                <span>Every item is sourced, accepted, and collected</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, padding: '6px 0' }}>
                <div
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 6,
                    background: allCollectedPaid ? '#2E7D32' : '#EDF0F5',
                    color: '#FFFFFF',
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: 12,
                    fontWeight: 700,
                    flex: 'none',
                  }}
                >
                  {allCollectedPaid ? '✓' : ''}
                </div>
                <span>Admin has paid the shop for each item you collected</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, padding: '6px 0' }}>
                <div
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 6,
                    background:
                      acceptedItems.length > 0 && acceptedItems.every((i) => Boolean(i.billImage))
                        ? '#2E7D32'
                        : 'transparent',
                    border:
                      acceptedItems.length > 0 && acceptedItems.every((i) => Boolean(i.billImage))
                        ? 'none'
                        : '1.5px solid #9AA6B8',
                    color: '#FFFFFF',
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: 12,
                    fontWeight: 700,
                    flex: 'none',
                  }}
                >
                  {acceptedItems.length > 0 && acceptedItems.every((i) => Boolean(i.billImage)) ? '✓' : ''}
                </div>
                <span>All bills photographed</span>
              </div>
            </div>

            {!canHeadToDarkStore && (
              <div
                style={{
                  background: '#FEF2F2',
                  border: '1px solid #FECACA',
                  borderRadius: 12,
                  padding: '12px 14px',
                  fontSize: 12.5,
                  color: '#991B1B',
                  lineHeight: 1.45,
                }}
              >
                <b>Cannot complete or head to dark store yet.</b>{' '}
                {notStartedItems.length > 0
                  ? `${notStartedItems.length} item(s) still need photos/options sent to the customer. `
                  : ''}
                {waitingItems.length > 0
                  ? `${waitingItems.length} item(s) are still awaiting customer acceptance. `
                  : ''}
                {uncollectedApprovedItems.length > 0
                  ? `${uncollectedApprovedItems.length} approved item(s) still need Store QR payment and collection. `
                  : ''}
                {collectedCount === 0
                  ? 'You must get customer approval, confirm Admin payment, and buy at least 1 item first.'
                  : ''}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>
              <div className="w2-card" style={{ padding: 12, textAlign: 'center', borderRadius: 14 }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: '#1B5E20' }} className="tnum">
                  {collectedCount}
                </div>
                <div style={{ fontSize: 11, color: '#5B6578' }}>Bought</div>
              </div>
              <div className="w2-card" style={{ padding: 12, textAlign: 'center', borderRadius: 14 }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: '#0C4DA2' }} className="tnum">
                  {waitingItems.length + notStartedItems.length}
                </div>
                <div style={{ fontSize: 11, color: '#5B6578' }}>Pending</div>
              </div>
              <div className="w2-card" style={{ padding: 12, textAlign: 'center', borderRadius: 14 }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: '#B71C1C' }} className="tnum">
                  {rejectedItems.length}
                </div>
                <div style={{ fontSize: 11, color: '#5B6578' }}>Rejected</div>
              </div>
            </div>

            <div className="w2-card">
              <div style={{ fontSize: 12, fontWeight: 600, color: '#0C4DA2' }}>
                Drop-off point · {DARK_STORE_NAME}
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, marginTop: 6 }}>{DARK_STORE_LINE1}</div>
              <div style={{ fontSize: 13, color: '#5B6578', marginTop: 2, lineHeight: 1.5 }}>
                {DARK_STORE_LINE2}
              </div>
              <div style={{ fontSize: 12, color: '#5B6578', marginTop: 10 }}>
                This address is the same for every slot.
              </div>
            </div>

            <div style={{ fontSize: 13, color: '#5B6578', lineHeight: 1.5, padding: '0 4px' }}>
              Tap Head to dark store to stop location sharing for the shop and start the drop-off. Your
              slot window keeps running until you confirm handover.
            </div>
          </>
        )}

        {/* ------------------------------------------------------------
            13 · HANDOVER AND OTP
        ------------------------------------------------------------ */}
        {subScreen === 'handover' && (
          <>
            <div style={{ display: 'flex', gap: 8 }}>
              <div style={{ flex: 1, height: 4, borderRadius: 4, background: '#0C4DA2' }} />
              <div
                style={{
                  flex: 1,
                  height: 4,
                  borderRadius: 4,
                  background: session.handoverRequestedAt ? '#0C4DA2' : '#D5DEEE',
                }}
              />
              <div
                style={{
                  flex: 1,
                  height: 4,
                  borderRadius: 4,
                  background: pinDigits.join('').length === 4 ? '#0C4DA2' : '#D5DEEE',
                }}
              />
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 11,
                color: '#5B6578',
                marginTop: -6,
              }}
            >
              <span>Deliver</span>
              <span>Admin check</span>
              <span>Enter code</span>
            </div>

            <div className="w2-card">
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>
                1 · Hand over these items
              </div>
              {collectedCount === 0 ? (
                <div style={{ fontSize: 12.5, color: '#B91C1C', lineHeight: 1.5 }}>
                  No purchased or collected items yet. Return to live shopping until the customer approves and Admin clears payment for the item(s).
                  <button
                    type="button"
                    className="w2-btn w2-btn-primary"
                    style={{ marginTop: 10, padding: 11, fontSize: 13 }}
                    onClick={async () => {
                      await onExecAction({ action: 'return_to_shopping', slotKey: session.slotKey });
                      await onRefresh();
                      setSubScreen('live');
                    }}
                  >
                    Back to live shopping
                  </button>
                </div>
              ) : acceptedItems.map((item, idx) => (
                <div
                  key={item.id}
                  onClick={() => !item.billImage && handleTriggerBillUpload(item.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    fontSize: 14,
                    padding: '8px 0',
                    borderBottom: idx === acceptedItems.length - 1 ? 'none' : '1px solid #EDF0F5',
                    cursor: item.billImage ? 'default' : 'pointer',
                  }}
                >
                  {item.billImage ? (
                    <div
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 6,
                        background: '#2E7D32',
                        color: '#FFFFFF',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: 12,
                        fontWeight: 700,
                        flex: 'none',
                      }}
                    >
                      ✓
                    </div>
                  ) : (
                    <div
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 6,
                        border: '1.5px solid #9AA6B8',
                        flex: 'none',
                      }}
                    />
                  )}
                  <span style={{ flex: 1 }}>{item.name}</span>
                  <span style={{ fontSize: 12, color: item.billImage ? '#5B6578' : '#8A5300' }}>
                    {item.billImage ? 'Bill attached' : 'Bill missing'}
                  </span>
                </div>
              ))}
            </div>

            <div className="w2-card">
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                2 · Request code from admin
              </div>
              <div style={{ fontSize: 13, color: '#5B6578', lineHeight: 1.5, marginBottom: 12 }}>
                {session.handoverRequestedAt
                  ? `Requested at ${formatClock(session.handoverRequestedAt)}. Admin checks your list and shares the 4-digit code.`
                  : 'Admin gets a request with the item list and bills. Admin checks them, then shares a 4-digit code with you.'}
              </div>
              <button
                type="button"
                className="w2-btn w2-btn-primary"
                disabled={busy || !canHeadToDarkStore}
                style={{ borderRadius: 12, padding: 12, fontSize: 14 }}
                onClick={async () => {
                  const res = await onExecAction({
                    action: 'request_handover_code',
                    slotKey: session.slotKey,
                  });
                  if (res) {
                    showToast('Code requested from admin');
                    await onRefresh();
                  }
                }}
              >
                Request code from admin
              </button>
            </div>

            <div className="w2-card">
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>3 · Enter the code</div>
              <div style={{ fontSize: 12, color: '#5B6578', marginBottom: 12 }}>
                Waiting for admin to share the code.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 8 }}>
                {[0, 1, 2, 3].map((idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      pinRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    placeholder="–"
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
          STICKY BOTTOM CTA BARS (Exact 03..13 Positioning & Style)
      ============================================================ */}
      {subScreen === 'detail' && !isCompleted && (
        <div className="w2-sticky-bar">
          {isLive ? (
            <button
              type="button"
              className="w2-btn w2-btn-primary"
              onClick={() => setSubScreen(phase === 'handover' ? 'handover' : 'live')}
            >
              Open live slot
            </button>
          ) : (
            <button
              type="button"
              className="w2-btn w2-btn-primary"
              disabled={
                Boolean(anotherLiveSession) ||
                isCheckInExpired ||
                (isBeforeScheduledStart && !(isPremium && session.storeName))
              }
              onClick={() => setSubScreen(isPremium && session.storeName ? 'route' : 'go-live')}
            >
              {isCheckInExpired
                ? 'Slot expired (2h window closed)'
                : isPremium && session.storeName
                ? 'Get directions to store'
                : isBeforeScheduledStart
                ? `Starts at ${scheduledStartLabel}`
                : 'Start shopping slot'}
            </button>
          )}
          <div style={{ textAlign: 'center', fontSize: 12, color: '#5B6578' }}>
            {isCheckInExpired
              ? 'Past 2-hour check-in cutoff · Contact Visasra Admin'
              : `Go live unlocks at ${scheduledStartLabel} inside the store`}
          </div>
        </div>
      )}

      {subScreen === 'route' && (
        <div className="w2-sticky-bar row">
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
              `${session.storeName || ''} ${session.storeAddress || 'Hyderabad'}`
            )}`}
            target="_blank"
            rel="noreferrer"
            className="w2-btn w2-btn-outline"
            style={{ flex: 1, fontSize: 14, textDecoration: 'none' }}
          >
            Call Ops / Maps
          </a>
          <button
            type="button"
            className="w2-btn w2-btn-primary"
            style={{ flex: 1.6, fontSize: 14 }}
            onClick={() => setSubScreen('go-live')}
          >
            I am at the store
          </button>
        </div>
      )}

      {subScreen === 'go-live' && (
        <div className="w2-sticky-bar">
          <button
            type="button"
            className="w2-btn w2-btn-primary"
            disabled={busy || Boolean(anotherLiveSession) || isBeforeScheduledStart || isCheckInExpired}
            onClick={async () => {
              setBusy(true);
              try {
                const res = await onExecAction({
                  action: 'go_live',
                  slotKey: session.slotKey,
                  locationSharingEnabled: shareLocationOnGoLive,
                });
                if (res) {
                  showToast('Slot is live');
                  await onRefresh();
                  setSubScreen('live');
                }
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy
              ? 'Going live...'
              : isCheckInExpired
              ? 'Check-in window expired'
              : isBeforeScheduledStart
              ? `Unlocks at ${scheduledStartLabel}`
              : `Go live now · ${formatClock(new Date(nowMs).toISOString())}`}
          </button>
          <button
            type="button"
            className="w2-btn w2-btn-outline"
            style={{ padding: 13, fontSize: 14 }}
            onClick={() => setSubScreen('detail')}
          >
            Not at the store yet
          </button>
        </div>
      )}

      {subScreen === 'live' && (
        <div className="w2-sticky-bar row">
          <button
            type="button"
            className="w2-btn w2-btn-outline"
            style={{ flex: 1, fontSize: 14 }}
            onClick={() => setShowAddItemModal(true)}
          >
            Add item
          </button>
          <button
            type="button"
            className="w2-btn w2-btn-primary"
            style={{ flex: 1.4, fontSize: 14 }}
            onClick={() => setSubScreen('finish')}
          >
            Finish shopping
          </button>
        </div>
      )}

      {subScreen === 'item-add' && activeItem && (
        <div className="w2-sticky-bar">
          <button
            type="button"
            className="w2-btn w2-btn-primary"
            disabled={busy || (activeItem.options.length === 0 && compPhotos.length === 0)}
            onClick={handleSendToCustomer}
          >
            {busy ? 'Sending...' : 'Send to customer'}
          </button>
          <div style={{ textAlign: 'center', fontSize: 12, color: '#5B6578' }}>
            You can keep shopping while the customer decides.
          </div>
        </div>
      )}

      {subScreen === 'waiting' && (
        <div className="w2-sticky-bar row">
          <button
            type="button"
            className="w2-btn w2-btn-outline"
            style={{ flex: 1, fontSize: 14 }}
            onClick={() => setSubScreen('item-add')}
          >
            Add photos
          </button>
          <button
            type="button"
            className="w2-btn w2-btn-dark"
            style={{ flex: 1.2, fontSize: 14 }}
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
                setComposerOpen(true);
                setSubScreen('item-add');
                showToast('New item ready');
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
            className="w2-btn w2-btn-green"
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
                  showToast('QR and price sent to admin');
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
            disabled={busy || !canHeadToDarkStore}
            onClick={async () => {
              if (!canHeadToDarkStore) {
                showToast('Purchase & collect all customer-approved items first');
                return;
              }
              setBusy(true);
              try {
                const res = await onExecAction({
                  action: 'head_to_dark_store',
                  slotKey: session.slotKey,
                });
                if (res) {
                  showToast('Heading to Visasra Dark Store');
                  await onRefresh();
                  setSubScreen('handover');
                }
              } finally {
                setBusy(false);
              }
            }}
          >
            {canHeadToDarkStore ? 'Head to dark store' : 'Complete shopping & payment first'}
          </button>
          <button
            type="button"
            className="w2-btn w2-btn-outline"
            style={{ padding: 13, fontSize: 14 }}
            onClick={() => setSubScreen('live')}
          >
            Back to items
          </button>
        </div>
      )}

      {subScreen === 'handover' && (
        <div className="w2-sticky-bar">
          <button
            type="button"
            className={`w2-btn ${pinDigits.join('').length === 4 && canHeadToDarkStore ? 'w2-btn-green' : ''}`}
            disabled={busy || !canHeadToDarkStore || pinDigits.join('').length !== 4}
            onClick={async () => {
              const otp = pinDigits.join('');
              if (otp.length !== 4 || !canHeadToDarkStore) return;
              setBusy(true);
              try {
                const res = await onExecAction({
                  action: 'finish',
                  slotKey: session.slotKey,
                  handoverOtp: otp,
                  otp,
                });
                if (res) {
                  showToast('Handover confirmed!');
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
          <div style={{ textAlign: 'center', fontSize: 12, color: '#5B6578' }}>
            Enable after you enter the 4-digit code
          </div>
        </div>
      )}
    </div>
  );
}
