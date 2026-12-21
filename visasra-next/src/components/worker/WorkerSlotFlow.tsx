'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LiveSession, OrderItem, ProductOption } from '@/types/worker';
import { LoadingImage, LoadingSpinner } from '@/components/ui/LoadingImage';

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

type FlowScreen = 'overview' | 'live' | 'handover';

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

const DARK_STORE_NAME = 'Visasra Office & Dark Store';
const DARK_STORE_LINE1 = '423, Lakdikapool DownTown Mall';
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

function mapInitialToFlow(sub?: SlotSubScreen, session?: LiveSession): FlowScreen {
  if (sub === 'handover' || sub === 'finish') return 'handover';
  if (
    sub === 'live' ||
    sub === 'item-add' ||
    sub === 'waiting' ||
    sub === 'rejected' ||
    sub === 'accept-qr' ||
    sub === 'payments'
  ) {
    return 'live';
  }
  if (session?.stage === 'heading_to_dark_store' || session?.stage === 'purchased' || session?.stage === 'packed') {
    return 'handover';
  }
  if (session?.status === 'live' || session?.stage === 'shopping' || Boolean(session?.onlineStartedAt)) {
    return 'live';
  }
  return 'overview';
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

function parseSlotStartDate(slotDate?: string, slotLabel?: string): Date | null {
  if (!slotDate || !/^\d{4}-\d{2}-\d{2}$/.test(slotDate)) return null;
  let hr = 11;
  let min = 0;
  const m = (slotLabel || '').match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
  if (m) {
    hr = parseInt(m[1], 10);
    min = parseInt(m[2] || '0', 10);
    const mer = m[3].toUpperCase();
    if (mer === 'PM' && hr < 12) hr += 12;
    if (mer === 'AM' && hr === 12) hr = 0;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const d = new Date(`${slotDate}T${pad(hr)}:${pad(min)}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatWindowRemaining(windowEndsAt?: string | null, nowMs?: number): { text: string; expired: boolean } {
  if (!windowEndsAt) return { text: '', expired: false };
  const end = new Date(windowEndsAt).getTime();
  if (Number.isNaN(end)) return { text: '', expired: false };
  const diff = end - (nowMs || Date.now());
  if (diff <= 0) return { text: '0m left', expired: true };
  const minsTotal = Math.floor(diff / 60000);
  const h = Math.floor(minsTotal / 60);
  const m = minsTotal % 60;
  return {
    text: h > 0 ? `${h}h ${String(m).padStart(2, '0')}m left` : `${m}m left`,
    expired: false,
  };
}

function getOptionImages(opt: ProductOption): string[] {
  if (Array.isArray(opt.images) && opt.images.length > 0) {
    return opt.images.filter((u): u is string => typeof u === 'string' && u.trim().length > 0);
  }
  return opt.image ? [opt.image] : [];
}

function getBudgetRange(items: OrderItem[]): string {
  const minSum = items.reduce((s, i) => s + (i.estMin || 0) * (i.qty || 1), 0);
  const maxSum = items.reduce((s, i) => s + (i.estMax || i.estMin || 0) * (i.qty || 1), 0);
  if (minSum === maxSum) return `₹${Math.round(maxSum).toLocaleString('en-IN')}`;
  return `₹${Math.round(minSum).toLocaleString('en-IN')}–₹${Math.round(maxSum).toLocaleString('en-IN')}`;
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
  const [flowScreen, setFlowScreen] = useState<FlowScreen>(() => mapInitialToFlow(initialSubScreen, session));
  const [workspaceTab, setWorkspaceTab] = useState<'items' | 'payments'>(
    initialSubScreen === 'payments' ? 'payments' : 'items'
  );
  const [activeItemId, setActiveItemId] = useState<string | null>(
    initialItemId || session.order?.items?.[0]?.id || null
  );
  const [shareLocationOnGoLive, setShareLocationOnGoLive] = useState<boolean>(
    session.locationSharingEnabled !== false
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [inspectItem, setInspectItem] = useState<OrderItem | null>(null);

  // Per-item option composer state (used inside the expanded card)
  const [compPhotos, setCompPhotos] = useState<string[]>([]);
  const [compColour, setCompColour] = useState<{ name: string; hex: string } | null>(COLOUR_SWATCHES[0]);
  const [compCustomColour, setCompCustomColour] = useState('');
  const [compPrice, setCompPrice] = useState('');
  const [compNote, setCompNote] = useState('');

  // Per-item Shop QR state
  const [qrUploadByItem, setQrUploadByItem] = useState<Record<string, string>>({});
  const [qrAmountByItem, setQrAmountByItem] = useState<Record<string, string>>({});
  const [qrUpdateOpenFor, setQrUpdateOpenFor] = useState<Record<string, boolean>>({});

  // Add Extra Product modal inside Live Workspace
  const [showAddItemModal, setShowAddItemModal] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState('1');
  const [newItemEstMax, setNewItemEstMax] = useState('');
  const [newItemNotes, setNewItemNotes] = useState('');

  // Handover state (Screen 3)
  const [finalNote, setFinalNote] = useState('');
  const [pinDigits, setPinDigits] = useState<string[]>(['', '', '', '']);
  const [showStoreDirections, setShowStoreDirections] = useState(false);
  const pinRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Camera & Gallery hidden refs (supporting both Direct Camera and Gallery)
  const optionCameraRef = useRef<HTMLInputElement | null>(null);
  const optionGalleryRef = useRef<HTMLInputElement | null>(null);
  const qrCameraRef = useRef<HTMLInputElement | null>(null);
  const qrGalleryRef = useRef<HTMLInputElement | null>(null);
  const qrTargetItemRef = useRef<string | null>(null);
  const billInputRef = useRef<HTMLInputElement | null>(null);
  const billTargetItemRef = useRef<string | null>(null);

  useEffect(() => {
    const iv = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(iv);
  }, []);

  useEffect(() => {
    if (initialSubScreen) {
      setFlowScreen(mapInitialToFlow(initialSubScreen, session));
      if (initialSubScreen === 'payments') setWorkspaceTab('payments');
    }
    if (initialItemId) {
      setActiveItemId(initialItemId);
    }
  }, [initialSubScreen, initialItemId, session.slotKey]);

  const items = session.order?.items || [];
  const orderCode = session.order?.orderNumber || session.slotKey.split('|')[1] || 'Slot';
  const tier = (session.slotTier || session.order?.slotTier || 'local').toLowerCase();
  const isPremium = tier === 'premium';
  const durationHours = session.slotDurationHours || 3;
  const shortDate = formatShortDate(session.order?.slotDate);
  const scheduledStartLabel = formatSlotStartTime(session.order?.slotLabel);
  const isCompleted = phaseOf(session) === 'done' || session.stage === 'packed' || session.status === 'completed';

  const scheduledStartDate = useMemo(
    () => parseSlotStartDate(session.order?.slotDate, session.order?.slotLabel),
    [session.order?.slotDate, session.order?.slotLabel]
  );
  const isBeforeScheduledStart = Boolean(
    !session.onlineStartedAt && scheduledStartDate && nowMs < scheduledStartDate.getTime()
  );
  const isCheckInExpired = Boolean(
    !session.onlineStartedAt &&
      scheduledStartDate &&
      nowMs > scheduledStartDate.getTime() + 2 * 60 * 60 * 1000
  );

  const anotherLiveSession = useMemo(
    () =>
      allSessions.find(
        (s) =>
          s.slotKey !== session.slotKey &&
          s.status === 'live' &&
          ['shopping', 'purchased', 'heading_to_dark_store'].includes(s.stage)
      ),
    [allSessions, session.slotKey]
  );

  // Derived item status sets (keep online store items visible to worker, but scope shopper tasks to in-store items)
  const marketItems = useMemo(
    () => items.filter((i) => i.sourceType !== 'online'),
    [items]
  );
  const onlineItems = useMemo(
    () => items.filter((i) => i.sourceType === 'online'),
    [items]
  );
  const approvedOrPurchasedItems = useMemo(
    () => marketItems.filter((i) => i.status === 'approved' || i.status === 'purchased'),
    [marketItems]
  );
  const purchasedItems = useMemo(
    () => marketItems.filter((i) => i.status === 'purchased' || Boolean(i.collectedAt)),
    [marketItems]
  );
  const allActiveItemsCollected = useMemo(() => {
    if (purchasedItems.length === 0) return false;
    const blockingItems = marketItems.filter(
      (i) => i.status === 'waiting' || i.status === 'options_ready' || i.status === 'approved'
    );
    return blockingItems.length === 0;
  }, [marketItems, purchasedItems.length]);

  const paidAmountSum = useMemo(
    () =>
      approvedOrPurchasedItems
        .filter((i) => i.shopPaymentStatus === 'paid')
        .reduce((s, i) => s + (i.shopPaymentAmount || i.approvedAmount || i.estMax || 0), 0),
    [approvedOrPurchasedItems]
  );
  const waitingAmountSum = useMemo(
    () =>
      approvedOrPurchasedItems
        .filter((i) => i.shopPaymentStatus === 'qr_uploaded')
        .reduce((s, i) => s + (i.shopPaymentAmount || i.approvedAmount || i.estMax || 0), 0),
    [approvedOrPurchasedItems]
  );

  const windowRem = formatWindowRemaining(session.windowEndsAt, nowMs);

  const handleGoLive = async () => {
    if (anotherLiveSession) {
      showToast('Finish your active live slot before starting another.');
      return;
    }
    if (isBeforeScheduledStart) {
      showToast(`Shopping opens at ${scheduledStartLabel}`);
      return;
    }
    if (isCheckInExpired) {
      showToast('Check-in window expired. Ask Visasra Admin to reassign.');
      return;
    }

    // 0ms optimistic transition straight into Live Workspace
    setFlowScreen('live');
    showToast('Slot is live!');

    const res = await onExecAction({
      action: 'go_live',
      slotKey: session.slotKey,
      locationSharingEnabled: shareLocationOnGoLive,
    });
    if (!res) {
      setFlowScreen('overview');
    }
  };

  const handleOptionPhotoFiles = async (fileList: FileList | null, targetItem: OrderItem) => {
    if (!fileList || fileList.length === 0) return;
    const remaining = Math.max(0, 4 - compPhotos.length);
    const slice = Array.from(fileList).slice(0, remaining);
    const added: string[] = [];
    for (const file of slice) {
      const url = await onUploadPhoto(file, `option_${targetItem.id}`);
      if (url) added.push(url);
    }
    if (added.length > 0) {
      setCompPhotos((prev) => [...prev, ...added].slice(0, 4));
    }
  };

  const handleSendOptionToCustomer = async (item: OrderItem) => {
    if (compPhotos.length === 0) {
      showToast('Take or upload at least 1 photo first');
      return;
    }
    const priceNum = Number(compPrice);
    if (!priceNum || priceNum <= 0) {
      showToast('Enter exact ₹ price for this item');
      return;
    }

    const chosenColorName = compCustomColour.trim() || compColour?.name || '';
    const desc = [
      chosenColorName ? `Color/Style: ${chosenColorName}` : null,
      compNote.trim() || null,
    ]
      .filter(Boolean)
      .join(' · ') || 'Sourced in store';

    setBusy(true);
    try {
      const res = await onExecAction({
        action: 'upload_option',
        slotKey: session.slotKey,
        itemId: item.id,
        autoShare: true,
        workerNote: compNote.trim() || undefined,
        optionData: {
          images: compPhotos,
          image: compPhotos[0],
          colorName: chosenColorName || undefined,
          colorHex: compColour?.hex || undefined,
          price: priceNum,
          description: desc,
        },
      });
      if (res) {
        setCompPhotos([]);
        setCompPrice('');
        setCompNote('');
        setCompCustomColour('');
        showToast('Sent to customer for approval');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSendShopQr = async (item: OrderItem) => {
    const qrUrl = qrUploadByItem[item.id];
    const amt = Number(qrAmountByItem[item.id] ?? (item.approvedAmount || item.estMin || 0));
    if (!qrUrl) {
      showToast('Scan or upload the shop counter QR first');
      return;
    }
    if (!amt || amt <= 0) {
      showToast('Enter valid ₹ amount to pay the shop');
      return;
    }

    setBusy(true);
    try {
      const res = await onExecAction({
        action: 'upload_qr',
        slotKey: session.slotKey,
        itemId: item.id,
        qrImage: qrUrl,
        amount: amt,
      });
      if (res) {
        setQrUpdateOpenFor((prev) => ({ ...prev, [item.id]: false }));
        showToast('Shop QR & ₹ amount sent to Admin');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAddExtraItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim()) {
      showToast('Enter product name');
      return;
    }
    setBusy(true);
    try {
      const res = await onExecAction({
        action: 'add_item',
        slotKey: session.slotKey,
        newName: newItemName.trim(),
        qty: Math.max(1, Number(newItemQty) || 1),
        estMax: Math.max(100, Number(newItemEstMax) || 1500),
        notes: newItemNotes.trim() || undefined,
      });
      if (res?.createdItemId) {
        setActiveItemId(String(res.createdItemId));
      }
      setNewItemName('');
      setNewItemQty('1');
      setNewItemEstMax('');
      setNewItemNotes('');
      setShowAddItemModal(false);
      showToast('Item added to slot');
    } finally {
      setBusy(false);
    }
  };

  const handleGoToOfficeHandover = async () => {
    if (!allActiveItemsCollected) {
      showToast('Complete customer approval, Admin counter pay, and collect all approved items first.');
      return;
    }
    setFlowScreen('handover');
    if (session.stage !== 'heading_to_dark_store' && session.stage !== 'packed') {
      await onExecAction({
        action: 'head_to_dark_store',
        slotKey: session.slotKey,
      });
    }
  };

  const handleCompleteHandover = async () => {
    const cleanOtp = pinDigits.join('');
    if (!/^\d{4}$/.test(cleanOtp)) {
      showToast('Enter the 4-digit handover PIN from Visasra Admin');
      return;
    }
    setBusy(true);
    try {
      const res = await onExecAction({
        action: 'finish',
        slotKey: session.slotKey,
        handoverOtp: cleanOtp,
        finalNote: finalNote.trim() || undefined,
      });
      if (res) {
        showToast('Handover verified! +₹350 credited to your Earnings');
        await onRefresh();
        onExitToSlots();
      }
    } finally {
      setBusy(false);
    }
  };

  const getItemBadge = (it: OrderItem) => {
    if (it.sourceType === 'online') {
      return { text: 'Online · Admin Ops', bg: '#ECFDF5', color: '#047857' };
    }
    if (it.status === 'purchased' || it.collectedAt) {
      return { text: 'Collected', bg: '#DCFCE7', color: '#166534' };
    }
    if (it.status === 'approved' && it.shopPaymentStatus === 'paid') {
      return { text: 'Paid by Admin · Collect', bg: '#DCFCE7', color: '#166534' };
    }
    if (it.status === 'approved' && it.shopPaymentStatus === 'qr_uploaded') {
      return { text: 'QR Sent · Waiting Admin Pay', bg: '#FEF3C7', color: '#92400E' };
    }
    if (it.status === 'approved') {
      return { text: 'Customer Approved · Send QR', bg: '#DBEAFE', color: '#1E40AF' };
    }
    if (it.status === 'needs_options') {
      return { text: 'Change Requested', bg: '#FEE2E2', color: '#B91C1C' };
    }
    if (it.status === 'options_ready') {
      return { text: 'Sent · Waiting Customer', bg: '#EFF6FF', color: '#0C4DA2' };
    }
    return { text: 'Needs Photo Option', bg: '#F1F5F9', color: '#475569' };
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100dvh', paddingBottom: 105 }}>
      {/* Hidden Direct Camera + Gallery Inputs */}
      <input
        ref={optionCameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const item = items.find((i) => i.id === activeItemId);
          if (item) await handleOptionPhotoFiles(e.target.files, item);
          e.target.value = '';
        }}
      />
      <input
        ref={optionGalleryRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: 'none' }}
        onChange={async (e) => {
          const item = items.find((i) => i.id === activeItemId);
          if (item) await handleOptionPhotoFiles(e.target.files, item);
          e.target.value = '';
        }}
      />
      <input
        ref={qrCameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          const targetId = qrTargetItemRef.current;
          e.target.value = '';
          if (f && targetId) {
            const url = await onUploadPhoto(f, `shop_qr_${targetId}`);
            if (url) setQrUploadByItem((prev) => ({ ...prev, [targetId]: url }));
          }
        }}
      />
      <input
        ref={qrGalleryRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          const targetId = qrTargetItemRef.current;
          e.target.value = '';
          if (f && targetId) {
            const url = await onUploadPhoto(f, `shop_qr_${targetId}`);
            if (url) setQrUploadByItem((prev) => ({ ...prev, [targetId]: url }));
          }
        }}
      />
      <input
        ref={billInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          const targetId = billTargetItemRef.current;
          e.target.value = '';
          if (f && targetId) {
            const url = await onUploadPhoto(f, `bill_${targetId}`);
            if (url) {
              await onExecAction({
                action: 'upload_bill',
                slotKey: session.slotKey,
                itemId: targetId,
                billImage: url,
              });
              showToast('Optional store bill attached');
            }
          }
        }}
      />

      {/* TOP BAR */}
      <header className="w2-topbar" style={{ padding: '18px 18px 12px', borderBottom: '1px solid #EDF0F5', background: '#fff' }}>
        <button
          type="button"
          className="w2-back-btn"
          onClick={() => {
            if (flowScreen === 'handover') setFlowScreen('live');
            else onExitToSlots();
          }}
          aria-label="Back"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#14213D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>

        <div className="w2-topbar-title">
          <h2 style={{ fontSize: 17 }}>
            {flowScreen === 'overview'
              ? `Slot ${orderCode}`
              : flowScreen === 'handover'
                ? 'Office Handover'
                : `Live · ${orderCode}`}
          </h2>
          <p>
            {isPremium ? 'Premium' : 'Local'} · {shortDate || 'Today'} ·{' '}
            {windowRem.text || `${durationHours}h window`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onRefresh()}
          style={{
            border: '1px solid #E2E8F0',
            background: '#F8FAFC',
            color: '#0C4DA2',
            borderRadius: 8,
            padding: '6px 10px',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Sync
        </button>
      </header>

      {/* BODY */}
      <main style={{ flex: 1, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* ==================== SCREEN 1: SLOT OVERVIEW & GO LIVE ==================== */}
        {flowScreen === 'overview' && (
          <>
            <div className="w2-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span className={`w2-pill ${isPremium ? 'w2-pill-premium' : 'w2-pill-local'}`}>
                  {isPremium ? 'Preferred Store Slot' : 'Local Market Slot'}
                </span>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: '#0C4DA2' }}>
                  Starts {scheduledStartLabel}
                </span>
              </div>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: '#14213D' }}>
                {session.storeName || 'Any local market shop in Hyderabad'}
              </div>
              <div style={{ fontSize: 12.5, color: '#5B6578', marginTop: 4 }}>
                Customer: {session.user?.name || 'Customer'} · {items.length} product{items.length === 1 ? '' : 's'}
                {onlineItems.length > 0 ? ` (${marketItems.length} in-store · ${onlineItems.length} online via Ops)` : ''} · Budget {getBudgetRange(items)}
              </div>

              {session.order?.customerNotes && (
                <div
                  style={{
                    marginTop: 10,
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    fontSize: 12.5,
                    color: '#1E293B',
                  }}
                >
                  <b>Slot note:</b> {session.order.customerNotes}
                </div>
              )}

              {session.storeName && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(session.storeAddress || session.storeName)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-block',
                    marginTop: 10,
                    padding: '7px 12px',
                    borderRadius: 8,
                    background: '#EFF6FF',
                    color: '#0C4DA2',
                    fontSize: 12.5,
                    fontWeight: 700,
                    textDecoration: 'none',
                  }}
                >
                  Open Store in Google Maps ↗
                </a>
              )}
            </div>

            <div className="w2-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: '#14213D' }}>
                  Products Requested ({items.length})
                </div>
                <span style={{ fontSize: 11.5, color: '#5B6578' }}>Tap item to inspect</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {items.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => setInspectItem(it)}
                    style={{
                      display: 'flex',
                      gap: 12,
                      alignItems: 'flex-start',
                      padding: 10,
                      borderRadius: 12,
                      background: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                      cursor: 'pointer',
                      textAlign: 'left',
                      width: '100%',
                    }}
                  >
                    {it.image ? (
                      <LoadingImage
                        src={it.image}
                        alt={it.name}
                        loadingText=""
                        style={{ width: 68, height: 68, borderRadius: 10, objectFit: 'cover', flexShrink: 0, border: '1px solid #CBD5E1' }}
                      />
                    ) : (
                      <div style={{ width: 68, height: 68, borderRadius: 10, background: '#EFF6FF', display: 'grid', placeItems: 'center', fontWeight: 700, color: '#0C4DA2', fontSize: 12, flexShrink: 0 }}>
                        No Photo
                      </div>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                        <div style={{ fontWeight: 700, fontSize: 14, color: '#14213D', lineHeight: 1.3 }}>{it.name}</div>
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: '#0C4DA2', flexShrink: 0 }}>View</span>
                      </div>
                      {it.sourceType === 'online' ? (
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#047857', marginTop: 2 }}>
                          Online Store ({it.onlinePlatform || 'Web'}) · Handled by Admin Ops
                        </div>
                      ) : it.category ? (
                        <div style={{ fontSize: 11, fontWeight: 600, color: '#475569', marginTop: 2 }}>
                          {it.category}
                        </div>
                      ) : null}
                      <div style={{ fontSize: 12, color: '#5B6578', marginTop: 3 }}>
                        Qty {it.qty} · Est ₹{it.estMin.toLocaleString('en-IN')}–₹{it.estMax.toLocaleString('en-IN')}
                      </div>
                      {it.notes && (
                        <div
                          style={{
                            fontSize: 11.5,
                            color: '#0C4DA2',
                            marginTop: 4,
                            background: '#EFF6FF',
                            padding: '4px 8px',
                            borderRadius: 6,
                          }}
                        >
                          {it.notes}
                        </div>
                      )}
                      {it.sourceUrl && (
                        <div style={{ fontSize: 11, color: '#047857', fontWeight: 600, marginTop: 4 }}>
                          Includes reference / store link
                        </div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {!isCompleted && (
              <div className="w2-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13, color: '#14213D' }}>Share Admin Live Route</div>
                  <div style={{ fontSize: 11.5, color: '#5B6578' }}>Customer does not see your GPS coordinates</div>
                </div>
                <input
                  type="checkbox"
                  checked={shareLocationOnGoLive}
                  onChange={(e) => setShareLocationOnGoLive(e.target.checked)}
                />
              </div>
            )}
          </>
        )}

        {/* ==================== SCREEN 2: UNIFIED LIVE WORKSPACE ==================== */}
        {flowScreen === 'live' && (
          <>
            {/* Top Mode Toggle: Items vs QR History */}
            <div className="w2-seg">
              <button
                type="button"
                className={`w2-seg-btn ${workspaceTab === 'items' ? 'active' : ''}`}
                onClick={() => setWorkspaceTab('items')}
              >
                Items ({items.length})
              </button>
              <button
                type="button"
                className={`w2-seg-btn ${workspaceTab === 'payments' ? 'active' : ''}`}
                onClick={() => setWorkspaceTab('payments')}
              >
                QR History ({approvedOrPurchasedItems.length})
              </button>
            </div>

            {/* SUB-TAB A: EXPANDABLE ITEM CARDS (ALL IN ONE PLACE) */}
            {workspaceTab === 'items' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {items.map((item, idx) => {
                  const isOpen = activeItemId === item.id;
                  const badge = getItemBadge(item);
                  const pendingOrApprovedOpts = item.options.filter((o) => o.status === 'pending' || o.status === 'approved');
                  const rejectedOpts = item.options.filter((o) => o.status === 'rejected');
                  const approvedOpt = item.options.find((o) => o.status === 'approved');
                  const isItemApproved = item.status === 'approved' || item.status === 'purchased';
                  const isPaid = item.shopPaymentStatus === 'paid';
                  const isQrSent = item.shopPaymentStatus === 'qr_uploaded';
                  const isCollected = item.status === 'purchased' || Boolean(item.collectedAt);

                  return (
                    <div
                      key={item.id}
                      className="w2-card"
                      style={{
                        padding: 14,
                        border: item.status === 'needs_options'
                          ? '1.5px solid #EF4444'
                          : isOpen
                            ? '1.5px solid #0C4DA2'
                            : '1px solid #E2E8F0',
                      }}
                    >
                      {/* Compact Header Row (Always Visible) */}
                      <div
                        style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer' }}
                        onClick={() => setActiveItemId(isOpen ? null : item.id)}
                      >
                        {item.image ? (
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                              setInspectItem(item);
                            }}
                            title="Tap to enlarge reference photo"
                            style={{ flexShrink: 0, cursor: 'zoom-in' }}
                          >
                            <LoadingImage
                              src={item.image}
                              alt={item.name}
                              loadingText=""
                              style={{ width: 52, height: 52, borderRadius: 8, objectFit: 'cover', border: '1px solid #CBD5E1' }}
                            />
                          </div>
                        ) : (
                          <div style={{ width: 52, height: 52, borderRadius: 8, background: '#EFF6FF', display: 'grid', placeItems: 'center', fontWeight: 700, color: '#0C4DA2', flexShrink: 0 }}>
                            #{idx + 1}
                          </div>
                        )}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 14, color: '#14213D' }}>{item.name}</div>
                          <div style={{ fontSize: 11.5, color: '#5B6578' }}>
                            Qty {item.qty} · Budget ₹{item.estMin.toLocaleString('en-IN')}–₹{item.estMax.toLocaleString('en-IN')}
                          </div>
                        </div>
                        <span
                          style={{
                            padding: '4px 8px',
                            borderRadius: 999,
                            fontSize: 11,
                            fontWeight: 700,
                            background: badge.bg,
                            color: badge.color,
                            flexShrink: 0,
                          }}
                        >
                          {badge.text}
                        </span>
                      </div>

                      {/* Expanded Workspace Inside Card */}
                      {isOpen && (
                        <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid #EDF0F5', display: 'flex', flexDirection: 'column', gap: 12 }}>
                          {/* Customer Reference Preview (Photo + Category + Specs + Store Link) */}
                          <div
                            style={{
                              display: 'flex',
                              gap: 12,
                              alignItems: 'flex-start',
                              background: '#F8FAFC',
                              padding: 10,
                              borderRadius: 12,
                              border: '1px solid #E2E8F0',
                            }}
                          >
                            {item.image && (
                              <button
                                type="button"
                                onClick={() => setInspectItem(item)}
                                style={{
                                  border: '1px solid #CBD5E1',
                                  borderRadius: 10,
                                  padding: 0,
                                  background: '#fff',
                                  cursor: 'zoom-in',
                                  flexShrink: 0,
                                  overflow: 'hidden',
                                }}
                              >
                                <LoadingImage
                                  src={item.image}
                                  alt={item.name}
                                  loadingText=""
                                  style={{ width: 72, height: 72, objectFit: 'cover', display: 'block' }}
                                />
                              </button>
                            )}
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontSize: 11.5, fontWeight: 700, color: '#5B6578' }}>
                                  Requested Item Reference
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setInspectItem(item)}
                                  style={{
                                    border: 'none',
                                    background: 'none',
                                    color: '#0C4DA2',
                                    fontSize: 11.5,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    padding: 0,
                                  }}
                                >
                                  Zoom &amp; Details
                                </button>
                              </div>
                              {item.category && (
                                <div style={{ fontSize: 11.5, color: '#334155', fontWeight: 600, marginTop: 2 }}>
                                  Category: {item.category}
                                </div>
                              )}
                              {item.notes ? (
                                <div style={{ fontSize: 12.5, color: '#1E3A8A', marginTop: 4, lineHeight: 1.4 }}>
                                  <b>Customer note:</b> {item.notes}
                                </div>
                              ) : (
                                <div style={{ fontSize: 12, color: '#64748B', marginTop: 4 }}>
                                  Tap Zoom &amp; Details to inspect full product photo.
                                </div>
                              )}
                              {item.sourceUrl && (
                                <a
                                  href={item.sourceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{
                                    display: 'inline-block',
                                    marginTop: 6,
                                    fontSize: 12,
                                    fontWeight: 700,
                                    color: '#0C4DA2',
                                    textDecoration: 'none',
                                  }}
                                >
                                  Open Reference / Store Link ↗
                                </a>
                              )}
                            </div>
                          </div>

                          {/* Bold Customer Change Request Banner (when customer clicked Request Change / Different color) */}
                          {(item.status === 'needs_options' || item.rejectionReason) && (
                            <div
                              style={{
                                background: '#FEF2F2',
                                border: '1px solid #FECACA',
                                borderRadius: 10,
                                padding: 10,
                                fontSize: 12.5,
                                color: '#991B1B',
                              }}
                            >
                              <div style={{ fontWeight: 800 }}>Customer Requested a Change:</div>
                              <div style={{ marginTop: 3, fontWeight: 600 }}>
                                &ldquo;{item.rejectionReason || 'Send another color or option'}&rdquo;
                              </div>
                              <div style={{ fontSize: 11.5, marginTop: 4, color: '#7F1D1D' }}>
                                Snap and send a matching new photo option below.
                              </div>
                            </div>
                          )}

                          {/* ONLINE STORE ITEM: HANDLED BY ADMIN OPS (NO IN-STORE WORKER ACTION NEEDED) */}
                          {item.sourceType === 'online' ? (
                            <div
                              style={{
                                background: '#ECFDF5',
                                border: '1px solid #A7F3D0',
                                borderRadius: 10,
                                padding: 12,
                                fontSize: 12.5,
                                color: '#065F46',
                                lineHeight: 1.5,
                              }}
                            >
                              <div style={{ fontWeight: 800 }}>Online Store Order · Managed by Visasra Admin Ops</div>
                              <div style={{ marginTop: 3 }}>
                                The customer ordered this product from <b>{item.onlinePlatform || 'an online store'}</b>. Admin Ops purchases online link items directly—you do not need to shop or collect this item in person.
                              </div>
                            </div>
                          ) : (
                            <>
                              {/* SECTION A: NOT YET APPROVED -> ADD PHOTOS / COLORS & SEND */}
                              {!isItemApproved && (
                            <>
                              {/* Already-sent active options on this item */}
                              {pendingOrApprovedOpts.length > 0 && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                  <div style={{ fontSize: 11.5, fontWeight: 700, color: '#5B6578' }}>
                                    Sent to customer ({pendingOrApprovedOpts.length})
                                  </div>
                                  {pendingOrApprovedOpts.map((opt) => (
                                    <div
                                      key={opt.id}
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 10,
                                        background: '#F8FAFC',
                                        padding: 8,
                                        borderRadius: 10,
                                        border: '1px solid #E2E8F0',
                                      }}
                                    >
                                      <LoadingImage
                                        src={getOptionImages(opt)[0] || '/images/placeholders/placeholder-item.svg'}
                                        alt={opt.colorName || 'Option'}
                                        loadingText=""
                                        style={{ width: 42, height: 42, borderRadius: 8, objectFit: 'cover' }}
                                      />
                                      <div style={{ flex: 1 }}>
                                        <div style={{ fontSize: 13, fontWeight: 700 }}>
                                          {opt.colorName || 'Option'} · ₹{opt.price.toLocaleString('en-IN')}
                                        </div>
                                        <div style={{ fontSize: 11.5, color: '#5B6578' }}>
                                          Waiting for customer decision
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Inline Option Composer (Camera + Gallery + Swatches + Price -> 1-Tap Send) */}
                              <div style={{ background: '#F8FAFC', borderRadius: 12, padding: 12, border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: 10 }}>
                                <div style={{ fontWeight: 700, fontSize: 13, color: '#14213D' }}>
                                  {item.status === 'needs_options' ? 'Send New Matching Option' : 'Add Option Photos & Price'}
                                </div>

                                {/* Direct Camera vs Gallery Buttons */}
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                                  <button
                                    type="button"
                                    disabled={Boolean(uploadingDoc)}
                                    onClick={() => optionCameraRef.current?.click()}
                                    style={{
                                      padding: '10px 8px',
                                      borderRadius: 10,
                                      border: '1.5px solid #0C4DA2',
                                      background: '#0C4DA2',
                                      color: '#fff',
                                      fontWeight: 700,
                                      fontSize: 12.5,
                                      cursor: 'pointer',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      gap: 6,
                                    }}
                                  >
                                    {uploadingDoc === `option_${item.id}` ? (
                                      <LoadingSpinner size={14} color="#fff" />
                                    ) : (
                                      <span>Open Camera</span>
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    disabled={Boolean(uploadingDoc)}
                                    onClick={() => optionGalleryRef.current?.click()}
                                    style={{
                                      padding: '10px 8px',
                                      borderRadius: 10,
                                      border: '1.5px solid #CBD5E1',
                                      background: '#fff',
                                      color: '#14213D',
                                      fontWeight: 700,
                                      fontSize: 12.5,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    Choose Gallery
                                  </button>
                                </div>

                                {/* Preview Staged Photos */}
                                {compPhotos.length > 0 && (
                                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                    {compPhotos.map((pUrl, pIdx) => (
                                      <div key={`${pUrl}-${pIdx}`} style={{ position: 'relative' }}>
                                        <LoadingImage
                                          src={pUrl}
                                          alt={`Option ${pIdx + 1}`}
                                          loadingText=""
                                          style={{ width: 58, height: 58, borderRadius: 8, objectFit: 'cover', border: '1px solid #CBD5E1' }}
                                        />
                                        <button
                                          type="button"
                                          onClick={() => setCompPhotos((prev) => prev.filter((_, x) => x !== pIdx))}
                                          style={{
                                            position: 'absolute',
                                            top: -6,
                                            right: -6,
                                            width: 18,
                                            height: 18,
                                            borderRadius: 999,
                                            border: 'none',
                                            background: '#EF4444',
                                            color: '#fff',
                                            fontSize: 11,
                                            cursor: 'pointer',
                                          }}
                                        >
                                          ×
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {/* Colour Swatches */}
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                  {COLOUR_SWATCHES.map((sw) => (
                                    <button
                                      key={sw.name}
                                      type="button"
                                      onClick={() => {
                                        setCompColour(sw);
                                        setCompCustomColour('');
                                      }}
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 5,
                                        padding: '4px 8px',
                                        borderRadius: 999,
                                        fontSize: 11,
                                        fontWeight: 700,
                                        border: compColour?.name === sw.name && !compCustomColour ? '1.5px solid #0C4DA2' : '1px solid #CBD5E1',
                                        background: '#fff',
                                        cursor: 'pointer',
                                      }}
                                    >
                                      <span style={{ width: 10, height: 10, borderRadius: '50%', background: sw.hex, border: '1px solid #CBD5E1' }} />
                                      <span>{sw.name}</span>
                                    </button>
                                  ))}
                                </div>

                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                                  <input
                                    type="number"
                                    className="w2-input"
                                    placeholder="Price (₹) *"
                                    value={compPrice}
                                    onChange={(e) => setCompPrice(e.target.value)}
                                  />
                                  <input
                                    type="text"
                                    className="w2-input"
                                    placeholder="Color / size (optional)"
                                    value={compCustomColour}
                                    onChange={(e) => setCompCustomColour(e.target.value)}
                                  />
                                </div>

                                <input
                                  type="text"
                                  className="w2-input"
                                  placeholder="Note for customer (fabric, weight, store)..."
                                  value={compNote}
                                  onChange={(e) => setCompNote(e.target.value)}
                                />

                                <button
                                  type="button"
                                  className="w2-btn w2-btn-primary"
                                  disabled={busy || Boolean(uploadingDoc) || compPhotos.length === 0}
                                  onClick={() => handleSendOptionToCustomer(item)}
                                >
                                  {busy ? 'Sending...' : 'Send Photo Option to Customer'}
                                </button>
                              </div>

                              {/* Previous Rejected Options History */}
                              {rejectedOpts.length > 0 && (
                                <div style={{ fontSize: 11.5, color: '#64748B' }}>
                                  <div style={{ fontWeight: 700, marginBottom: 4 }}>Previous Rejected Options ({rejectedOpts.length})</div>
                                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                    {rejectedOpts.map((ro) => (
                                      <div key={ro.id} style={{ opacity: 0.65 }}>
                                        <LoadingImage
                                          src={getOptionImages(ro)[0] || ''}
                                          alt="Rejected"
                                          loadingText=""
                                          style={{ width: 40, height: 40, borderRadius: 6, objectFit: 'cover' }}
                                        />
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </>
                          )}

                          {/* SECTION B: CUSTOMER APPROVED -> SHOP COUNTER QR & HISTORY -> MARK COLLECTED */}
                          {isItemApproved && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                              {approvedOpt && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 10, borderRadius: 10, background: '#ECFDF5', border: '1px solid #A7F3D0' }}>
                                  <LoadingImage
                                    src={getOptionImages(approvedOpt)[0] || ''}
                                    alt="Approved"
                                    loadingText=""
                                    style={{ width: 48, height: 48, borderRadius: 8, objectFit: 'cover' }}
                                  />
                                  <div>
                                    <div style={{ fontWeight: 700, fontSize: 13, color: '#065F46' }}>
                                      Customer Approved: ₹{(item.approvedAmount || approvedOpt.price * item.qty).toLocaleString('en-IN')}
                                    </div>
                                    <div style={{ fontSize: 11.5, color: '#047857' }}>
                                      {approvedOpt.colorName || 'Selected option'} · Admin pays counter QR directly
                                    </div>
                                  </div>
                                </div>
                              )}

                              {/* Shop QR History Box (if already uploaded or paid) */}
                              {(isQrSent || isPaid) && !qrUpdateOpenFor[item.id] && (
                                <div style={{ background: isPaid ? '#ECFDF5' : '#FFFBEB', border: `1px solid ${isPaid ? '#A7F3D0' : '#FDE68A'}`, borderRadius: 12, padding: 12 }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                    <strong style={{ fontSize: 13, color: isPaid ? '#065F46' : '#92400E' }}>
                                      {isPaid ? 'Paid by Admin' : 'Shop QR Sent · Waiting Admin Payment'}
                                    </strong>
                                    <span style={{ fontSize: 11.5, color: '#5B6578' }}>
                                      {item.qrSentAt ? formatClock(item.qrSentAt) : ''}
                                    </span>
                                  </div>
                                  <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                                    {item.shopPaymentQr && (
                                      <LoadingImage
                                        src={item.shopPaymentQr}
                                        alt="Sent Shop QR"
                                        loadingText="QR..."
                                        style={{ width: 72, height: 72, borderRadius: 8, objectFit: 'contain', background: '#fff', border: '1px solid #CBD5E1' }}
                                      />
                                    )}
                                    <div style={{ flex: 1, fontSize: 12.5 }}>
                                      <div><b>Requested:</b> ₹{(item.shopPaymentAmount || item.approvedAmount || 0).toLocaleString('en-IN')}</div>
                                      {isPaid && item.shopPaymentProof && (
                                        <a href={item.shopPaymentProof} target="_blank" rel="noopener noreferrer" style={{ color: '#047857', fontWeight: 700, display: 'inline-block', marginTop: 4 }}>
                                          View Admin Payment Proof ↗
                                        </a>
                                      )}
                                      {!isPaid && (
                                        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                                          <button
                                            type="button"
                                            onClick={async () => {
                                              await onExecAction({ action: 'nudge_payment', slotKey: session.slotKey, itemId: item.id });
                                              showToast('Admin reminded to pay this counter QR');
                                            }}
                                            style={{ padding: '6px 10px', borderRadius: 8, border: 'none', background: '#D97706', color: '#fff', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                                          >
                                            Remind Admin
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setQrUpdateOpenFor((prev) => ({ ...prev, [item.id]: true }))}
                                            style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #CBD5E1', background: '#fff', color: '#14213D', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                                          >
                                            Change QR
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )}

                              {/* Upload New / Updated QR Form */}
                              {(!isQrSent && !isPaid) || qrUpdateOpenFor[item.id] ? (
                                <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                                  <div style={{ fontWeight: 700, fontSize: 13, color: '#14213D' }}>
                                    Send Shop Counter QR &amp; Price to Admin
                                  </div>
                                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        qrTargetItemRef.current = item.id;
                                        qrCameraRef.current?.click();
                                      }}
                                      style={{ padding: '9px 8px', borderRadius: 8, border: 'none', background: '#0C4DA2', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
                                    >
                                      Scan QR (Camera)
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        qrTargetItemRef.current = item.id;
                                        qrGalleryRef.current?.click();
                                      }}
                                      style={{ padding: '9px 8px', borderRadius: 8, border: '1px solid #CBD5E1', background: '#fff', color: '#14213D', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
                                    >
                                      QR from Gallery
                                    </button>
                                  </div>

                                  {qrUploadByItem[item.id] && (
                                    <LoadingImage
                                      src={qrUploadByItem[item.id]}
                                      alt="Shop QR Preview"
                                      loadingText="Loading QR..."
                                      style={{ width: '100%', height: 130, objectFit: 'contain', background: '#fff', borderRadius: 8, border: '1px solid #CBD5E1' }}
                                    />
                                  )}

                                  <input
                                    type="number"
                                    className="w2-input"
                                    placeholder={`Shop counter ₹ price (default ${item.approvedAmount || item.estMin})`}
                                    value={qrAmountByItem[item.id] ?? String(item.approvedAmount || item.estMin || '')}
                                    onChange={(e) => setQrAmountByItem((prev) => ({ ...prev, [item.id]: e.target.value }))}
                                  />

                                  <button
                                    type="button"
                                    className="w2-btn w2-btn-green"
                                    disabled={busy || !qrUploadByItem[item.id]}
                                    onClick={() => handleSendShopQr(item)}
                                  >
                                    {busy ? 'Sending...' : 'Send QR & Price to Admin'}
                                  </button>
                                </div>
                              ) : null}

                              {/* Collect Button once Paid + Optional Store Bill */}
                              {isPaid && !isCollected && (
                                <button
                                  type="button"
                                  className="w2-btn w2-btn-primary"
                                  disabled={busy}
                                  onClick={async () => {
                                    setBusy(true);
                                    try {
                                      await onExecAction({ action: 'bought', slotKey: session.slotKey, itemId: item.id });
                                      showToast('Marked as collected!');
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                >
                                  Mark Item Collected from Shop
                                </button>
                              )}

                              {(isPaid || isCollected) && (
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                                  <span style={{ color: '#5B6578' }}>
                                    {item.billImage ? 'Optional bill attached' : 'Bill upload is optional'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      billTargetItemRef.current = item.id;
                                      billInputRef.current?.click();
                                    }}
                                    style={{ border: 'none', background: 'none', color: '#0C4DA2', fontWeight: 700, cursor: 'pointer' }}
                                  >
                                    {uploadingDoc === `bill_${item.id}` ? 'Uploading...' : item.billImage ? 'Replace Bill' : '+ Attach Optional Bill'}
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* SUB-TAB B: SHOP QR & PAYMENT HISTORY */}
            {workspaceTab === 'payments' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="w2-card" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 11.5, color: '#5B6578' }}>Admin Paid to Shop</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#166534' }}>₹{paidAmountSum.toLocaleString('en-IN')}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11.5, color: '#5B6578' }}>Waiting Admin Pay</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#D97706' }}>₹{waitingAmountSum.toLocaleString('en-IN')}</div>
                  </div>
                </div>

                {approvedOrPurchasedItems.length === 0 ? (
                  <div className="w2-card" style={{ textAlign: 'center', padding: 24, color: '#5B6578', fontSize: 13 }}>
                    Once the customer approves items, their Shop QR history and Admin payments appear here.
                  </div>
                ) : (
                  approvedOrPurchasedItems.map((it) => {
                    const paid = it.shopPaymentStatus === 'paid';
                    const sent = it.shopPaymentStatus === 'qr_uploaded';
                    return (
                      <div key={it.id} className="w2-card" style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 12 }}>
                        {it.shopPaymentQr ? (
                          <LoadingImage
                            src={it.shopPaymentQr}
                            alt="QR"
                            loadingText=""
                            style={{ width: 58, height: 58, borderRadius: 8, objectFit: 'contain', background: '#fff', border: '1px solid #CBD5E1', flexShrink: 0 }}
                          />
                        ) : (
                          <div style={{ width: 58, height: 58, borderRadius: 8, background: '#EFF6FF', display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 700, color: '#0C4DA2', flexShrink: 0 }}>
                            No QR
                          </div>
                        )}
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: 13.5, color: '#14213D' }}>{it.name}</div>
                          <div style={{ fontSize: 12, color: '#5B6578' }}>
                            ₹{(it.shopPaymentAmount || it.approvedAmount || 0).toLocaleString('en-IN')} ·{' '}
                            {paid ? 'Paid by Admin' : sent ? `QR sent ${formatClock(it.qrSentAt)}` : 'Needs QR upload'}
                          </div>
                          {paid && it.shopPaymentProof && (
                            <a href={it.shopPaymentProof} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11.5, color: '#166534', fontWeight: 700 }}>
                              View Admin Proof ↗
                            </a>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveItemId(it.id);
                            setWorkspaceTab('items');
                          }}
                          style={{ border: '1px solid #CBD5E1', background: '#fff', borderRadius: 8, padding: '6px 10px', fontSize: 12, fontWeight: 700, color: '#0C4DA2', cursor: 'pointer' }}
                        >
                          Open
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </>
        )}

        {/* ==================== SCREEN 3: OFFICE HANDOVER (#423 LAKDIKAPOOL) ==================== */}
        {flowScreen === 'handover' && (
          <>
            <div className="w2-card" style={{ background: '#EFF6FF', border: '1px solid #BFDBFE' }}>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: '#0C4DA2', textTransform: 'uppercase' }}>
                All Items Ready · Return to Office
              </div>
              <div style={{ fontWeight: 800, fontSize: 16, color: '#14213D', marginTop: 4 }}>{DARK_STORE_NAME}</div>
              <div style={{ fontSize: 13, color: '#334155', marginTop: 2 }}>{DARK_STORE_FULL}</div>
              <div style={{ fontSize: 12, color: '#5B6578', marginTop: 6 }}>
                Live store GPS sharing stops automatically on your return trip.
              </div>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(DARK_STORE_FULL)}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setShowStoreDirections(!showStoreDirections)}
                style={{
                  display: 'inline-block',
                  marginTop: 10,
                  padding: '8px 12px',
                  borderRadius: 8,
                  background: '#0C4DA2',
                  color: '#fff',
                  fontSize: 12.5,
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                Open Visasra Office in Google Maps ↗
              </a>
            </div>

            <div className="w2-card">
              <div style={{ fontWeight: 700, fontSize: 14, color: '#14213D', marginBottom: 8 }}>
                Collected Bags Summary ({purchasedItems.length})
              </div>
              {purchasedItems.map((it) => (
                <div key={it.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '6px 0', borderBottom: '1px solid #EDF0F5' }}>
                  <span>{it.name} (Qty {it.qty})</span>
                  <button
                    type="button"
                    onClick={() => {
                      billTargetItemRef.current = it.id;
                      billInputRef.current?.click();
                    }}
                    style={{ border: 'none', background: 'none', color: '#0C4DA2', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                  >
                    {it.billImage ? 'Bill Added' : '+ Optional Bill'}
                  </button>
                </div>
              ))}
              <input
                type="text"
                className="w2-input"
                style={{ marginTop: 10 }}
                placeholder="Optional packing / bag note for Admin..."
                value={finalNote}
                onChange={(e) => setFinalNote(e.target.value)}
              />
            </div>

            <div className="w2-card">
              <div style={{ fontWeight: 700, fontSize: 14, color: '#14213D', marginBottom: 4 }}>
                4-Digit Office Handover Code
              </div>
              <div style={{ fontSize: 12.5, color: '#5B6578', marginBottom: 12 }}>
                Once at Visasra Office (#423, 4th Floor), tap Request Code and enter the 4-digit PIN shown to Admin.
              </div>

              <button
                type="button"
                className="w2-btn w2-btn-outline-blue"
                style={{ width: '100%', marginBottom: 14 }}
                onClick={async () => {
                  await onExecAction({ action: 'request_handover_code', slotKey: session.slotKey });
                  showToast('Handover code requested from Admin');
                }}
              >
                {session.handoverRequestedAt ? 'Code Requested · Ping Again' : 'Request 4-Digit Code from Admin'}
              </button>

              <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                {pinDigits.map((d, i) => (
                  <input
                    key={i}
                    ref={(el) => {
                      pinRefs.current[i] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={d}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '').slice(-1);
                      const next = [...pinDigits];
                      next[i] = val;
                      setPinDigits(next);
                      if (val && i < 3) pinRefs.current[i + 1]?.focus();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Backspace' && !pinDigits[i] && i > 0) {
                        pinRefs.current[i - 1]?.focus();
                      }
                    }}
                    style={{
                      width: 52,
                      height: 54,
                      textAlign: 'center',
                      fontSize: 22,
                      fontWeight: 800,
                      borderRadius: 12,
                      border: '1.5px solid #CBD5E1',
                    }}
                  />
                ))}
              </div>
            </div>
          </>
        )}
      </main>

      {/* STICKY BOTTOM CTA PER SCREEN */}
      {flowScreen === 'overview' && !isCompleted && (
        <div className="w2-sticky-bar">
          {!session.workerId ? (
            <button
              type="button"
              className="w2-btn w2-btn-primary"
              disabled={busy || Boolean(anotherLiveSession)}
              onClick={async () => {
                setBusy(true);
                try {
                  const res = await onExecAction({ action: 'accept', slotKey: session.slotKey });
                  if (res) {
                    showToast('Slot accepted');
                    await onRefresh();
                  }
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? 'Claiming slot...' : 'Accept This Slot'}
            </button>
          ) : (
            <button
              type="button"
              className="w2-btn w2-btn-primary"
              disabled={busy || Boolean(anotherLiveSession) || isBeforeScheduledStart || isCheckInExpired}
              onClick={handleGoLive}
            >
              {isCheckInExpired
                ? 'Check-in Window Expired'
                : isBeforeScheduledStart
                  ? `Unlocks at ${scheduledStartLabel}`
                  : `Go Live Now · ${formatClock(new Date(nowMs).toISOString())}`}
            </button>
          )}
        </div>
      )}

      {flowScreen === 'live' && !isCompleted && (
        <div className="w2-sticky-bar row">
          <button
            type="button"
            className="w2-btn w2-btn-outline"
            style={{ flex: 0.9, fontSize: 13 }}
            onClick={() => setShowAddItemModal(true)}
          >
            + Add Item
          </button>
          <button
            type="button"
            className={`w2-btn ${allActiveItemsCollected ? 'w2-btn-green' : 'w2-btn-primary'}`}
            style={{ flex: 1.7, fontSize: 13 }}
            onClick={handleGoToOfficeHandover}
          >
            {allActiveItemsCollected
              ? 'All Done · Return to Office (#423)'
              : `Return to Office (${purchasedItems.length}/${marketItems.length || items.length} Done)`}
          </button>
        </div>
      )}

      {flowScreen === 'handover' && !isCompleted && (
        <div className="w2-sticky-bar">
          <button
            type="button"
            className="w2-btn w2-btn-green"
            disabled={busy || pinDigits.join('').length !== 4}
            onClick={handleCompleteHandover}
          >
            {busy ? 'Verifying...' : 'Confirm Office Handover (+₹350)'}
          </button>
        </div>
      )}

      {/* PRODUCT DETAIL & FULL REFERENCE PHOTO MODAL */}
      {inspectItem && (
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
          onClick={() => setInspectItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#fff',
              width: '100%',
              maxWidth: 440,
              maxHeight: '88vh',
              overflowY: 'auto',
              borderRadius: 18,
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              boxShadow: '0 24px 48px rgba(15, 23, 42, 0.35)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div>
                {inspectItem.category && (
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#0C4DA2', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    {inspectItem.category}
                  </div>
                )}
                <div style={{ fontSize: 17, fontWeight: 800, color: '#14213D', marginTop: 2 }}>
                  {inspectItem.name}
                </div>
                <div style={{ fontSize: 13, color: '#5B6578', marginTop: 2 }}>
                  Qty {inspectItem.qty} · Budget ₹{inspectItem.estMin.toLocaleString('en-IN')}–₹{inspectItem.estMax.toLocaleString('en-IN')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectItem(null)}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 999,
                  border: '1px solid #CBD5E1',
                  background: '#F8FAFC',
                  color: '#334155',
                  fontSize: 18,
                  fontWeight: 700,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                ×
              </button>
            </div>

            {inspectItem.image ? (
              <div
                style={{
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: 12,
                  padding: 8,
                  display: 'flex',
                  justifyContent: 'center',
                }}
              >
                <LoadingImage
                  src={inspectItem.image}
                  alt={inspectItem.name}
                  loadingText="Loading product photo..."
                  style={{ width: '100%', maxHeight: '52vh', objectFit: 'contain', borderRadius: 8 }}
                />
              </div>
            ) : (
              <div
                style={{
                  background: '#F8FAFC',
                  border: '1px dashed #CBD5E1',
                  borderRadius: 12,
                  padding: 24,
                  textAlign: 'center',
                  fontSize: 13,
                  color: '#64748B',
                }}
              >
                Customer did not attach a reference photo for this item. Follow the item title &amp; notes below.
              </div>
            )}

            {inspectItem.notes && (
              <div style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: 10, padding: 10, fontSize: 13, color: '#1E3A8A', lineHeight: 1.45 }}>
                <div style={{ fontWeight: 700, marginBottom: 2 }}>Customer Instructions</div>
                <div>{inspectItem.notes}</div>
              </div>
            )}

            {inspectItem.rejectionReason && (
              <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, padding: 10, fontSize: 13, color: '#991B1B', lineHeight: 1.45 }}>
                <div style={{ fontWeight: 700, marginBottom: 2 }}>Customer Requested Change</div>
                <div>{inspectItem.rejectionReason}</div>
              </div>
            )}

            {inspectItem.sourceUrl && (
              <a
                href={inspectItem.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w2-btn w2-btn-outline"
                style={{ textDecoration: 'none', textAlign: 'center', fontSize: 13 }}
              >
                Open Reference / Store Link ↗
              </a>
            )}

            <button
              type="button"
              className="w2-btn w2-btn-primary"
              onClick={() => setInspectItem(null)}
            >
              Close Preview
            </button>
          </div>
        </div>
      )}

      {/* ADD EXTRA PRODUCT MODAL */}
      {showAddItemModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
          }}
          onClick={() => setShowAddItemModal(false)}
        >
          <form
            onSubmit={handleAddExtraItem}
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#fff',
              width: '100%',
              maxWidth: 460,
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ fontWeight: 800, fontSize: 16, color: '#14213D' }}>Add Product to This Slot</div>
            <input
              type="text"
              className="w2-input"
              placeholder="Product name *"
              value={newItemName}
              onChange={(e) => setNewItemName(e.target.value)}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input
                type="number"
                className="w2-input"
                placeholder="Qty"
                value={newItemQty}
                onChange={(e) => setNewItemQty(e.target.value)}
              />
              <input
                type="number"
                className="w2-input"
                placeholder="Est. Price (₹)"
                value={newItemEstMax}
                onChange={(e) => setNewItemEstMax(e.target.value)}
              />
            </div>
            <input
              type="text"
              className="w2-input"
              placeholder="Notes (size, brand, color)..."
              value={newItemNotes}
              onChange={(e) => setNewItemNotes(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <button
                type="button"
                className="w2-btn w2-btn-outline"
                style={{ flex: 1 }}
                onClick={() => setShowAddItemModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className="w2-btn w2-btn-primary" style={{ flex: 1.5 }} disabled={busy}>
                {busy ? 'Adding...' : 'Add Item'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
