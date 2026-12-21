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

interface DraftOption {
  id: string;
  photos: string[];
  colour: { name: string; hex: string } | null;
  customColour: string;
  price: string;
  note: string;
}

function createEmptyDraft(): DraftOption {
  return {
    id: `opt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    photos: [],
    colour: null,
    customColour: '',
    price: '',
    note: '',
  };
}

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

  // Per-item multi-option composer drafts (each customer product holds its own staged options)
  const [draftsByItem, setDraftsByItem] = useState<Record<string, DraftOption[]>>({});

  // Multi-product Store Counter QR state (select 1 or more approved items bought from same store)
  const [selectedQrItemIds, setSelectedQrItemIds] = useState<string[]>([]);
  const [batchQrImage, setBatchQrImage] = useState<string>('');
  const [batchQrAmount, setBatchQrAmount] = useState<string>('');
  const [batchQrAmountManual, setBatchQrAmountManual] = useState<boolean>(false);
  const [replaceBatchQrTarget, setReplaceBatchQrTarget] = useState<{ itemIds: string[]; defaultAmt: number } | null>(null);

  // Handover state (Screen 3)
  const [finalNote, setFinalNote] = useState('');
  const [pinDigits, setPinDigits] = useState<string[]>(['', '', '', '']);
  const [showStoreDirections, setShowStoreDirections] = useState(false);
  const pinRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Camera & Gallery hidden refs (supporting Direct Camera + Gallery for Option drafts & Store QR)
  const optionCameraRef = useRef<HTMLInputElement | null>(null);
  const optionGalleryRef = useRef<HTMLInputElement | null>(null);
  const optionTargetRef = useRef<{ itemId: string; draftIdx: number } | null>(null);
  const qrCameraRef = useRef<HTMLInputElement | null>(null);
  const qrGalleryRef = useRef<HTMLInputElement | null>(null);
  const qrReplaceCameraRef = useRef<HTMLInputElement | null>(null);
  const qrReplaceGalleryRef = useRef<HTMLInputElement | null>(null);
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

  const waitingQrItems = useMemo(
    () =>
      marketItems.filter(
        (i) =>
          (i.status === 'approved' || i.status === 'purchased') &&
          (!i.shopPaymentStatus || i.shopPaymentStatus === 'none')
      ),
    [marketItems]
  );

  const waitingQrKey = waitingQrItems.map((i) => i.id).join(',');
  useEffect(() => {
    const validIds = waitingQrItems.map((i) => i.id);
    setSelectedQrItemIds((prev) => {
      const kept = prev.filter((id) => validIds.includes(id));
      return kept.length > 0 ? kept : validIds;
    });
  }, [waitingQrKey]);

  const selectedQrSuggestedTotal = useMemo(
    () =>
      waitingQrItems
        .filter((i) => selectedQrItemIds.includes(i.id))
        .reduce((s, i) => s + (i.approvedAmount || i.estMin || 0), 0),
    [waitingQrItems, selectedQrItemIds]
  );

  useEffect(() => {
    if (!batchQrAmountManual) {
      setBatchQrAmount(selectedQrSuggestedTotal > 0 ? String(selectedQrSuggestedTotal) : '');
    }
  }, [selectedQrSuggestedTotal, batchQrAmountManual]);

  const qrBatches = useMemo(() => {
    const sentItems = approvedOrPurchasedItems.filter(
      (i) => i.shopPaymentStatus === 'qr_uploaded' || i.shopPaymentStatus === 'paid'
    );
    const groups = new Map<string, OrderItem[]>();
    sentItems.forEach((it) => {
      const key = it.shopPaymentQr || `noqr_${it.id}`;
      const list = groups.get(key) || [];
      list.push(it);
      groups.set(key, list);
    });
    return Array.from(groups.entries()).map(([qrKey, batchItems]) => ({
      qrUrl: batchItems[0].shopPaymentQr || '',
      key: qrKey,
      items: batchItems,
      totalAmount: batchItems.reduce(
        (s, it) => s + (it.shopPaymentAmount || it.approvedAmount || 0),
        0
      ),
      isPaid: batchItems.every((it) => it.shopPaymentStatus === 'paid'),
      allCollected: batchItems.every((it) => it.status === 'purchased' || Boolean(it.collectedAt)),
      qrSentAt: batchItems[0].qrSentAt,
      proofUrl: batchItems.find((it) => it.shopPaymentProof)?.shopPaymentProof,
    }));
  }, [approvedOrPurchasedItems]);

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

  const getDraftsForItem = (itemId: string): DraftOption[] =>
    draftsByItem[itemId] && draftsByItem[itemId].length > 0 ? draftsByItem[itemId] : [createEmptyDraft()];

  const updateItemDraft = (itemId: string, draftIdx: number, updater: (d: DraftOption) => DraftOption) => {
    setDraftsByItem((prev) => {
      const list = prev[itemId] && prev[itemId].length > 0 ? [...prev[itemId]] : [createEmptyDraft()];
      if (!list[draftIdx]) return prev;
      list[draftIdx] = updater(list[draftIdx]);
      return { ...prev, [itemId]: list };
    });
  };

  const handleOptionPhotoFiles = async (fileList: FileList | null, targetItemId: string, draftIdx: number) => {
    if (!fileList || fileList.length === 0) return;
    const currentPhotos = getDraftsForItem(targetItemId)[draftIdx]?.photos || [];
    const remaining = Math.max(0, 4 - currentPhotos.length);
    const slice = Array.from(fileList).slice(0, remaining);
    const added: string[] = [];
    for (const file of slice) {
      const url = await onUploadPhoto(file, `option_${targetItemId}_${draftIdx}`);
      if (url) added.push(url);
    }
    if (added.length > 0) {
      updateItemDraft(targetItemId, draftIdx, (d) => ({
        ...d,
        photos: [...d.photos, ...added].slice(0, 4),
      }));
    }
  };

  const handleSendOptionsBatch = async (item: OrderItem) => {
    const drafts = getDraftsForItem(item.id);
    const payload: Array<{
      images: string[];
      image: string;
      colorName?: string;
      colorHex?: string;
      price: number;
      description: string;
    }> = [];

    for (let i = 0; i < drafts.length; i++) {
      const d = drafts[i];
      if (d.photos.length === 0) {
        showToast(`Take or upload at least 1 photo for Option ${i + 1}`);
        return;
      }
      const priceNum = Number(d.price);
      if (!priceNum || priceNum <= 0) {
        showToast(`Enter valid ₹ price for Option ${i + 1}`);
        return;
      }
      const chosenColorName = d.customColour.trim() || d.colour?.name || '';
      const desc =
        [chosenColorName ? `Color/Style: ${chosenColorName}` : null, d.note.trim() || null]
          .filter(Boolean)
          .join(' · ') || 'Verified in store';
      payload.push({
        images: d.photos,
        image: d.photos[0],
        colorName: chosenColorName || undefined,
        colorHex: d.colour?.hex || undefined,
        price: priceNum,
        description: desc,
      });
    }

    setBusy(true);
    try {
      const firstNote = drafts.map((d) => d.note.trim()).filter(Boolean)[0];
      const res = await onExecAction({
        action: 'upload_options_batch',
        slotKey: session.slotKey,
        itemId: item.id,
        workerNote: firstNote || undefined,
        options: payload,
      });
      if (res) {
        setDraftsByItem((prev) => ({ ...prev, [item.id]: [createEmptyDraft()] }));
        showToast(`Sent ${payload.length} option${payload.length > 1 ? 's' : ''} to customer`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSendBatchShopQr = async () => {
    if (selectedQrItemIds.length === 0) {
      showToast('Select at least 1 approved product bought at this store');
      return;
    }
    if (!batchQrImage) {
      showToast('Scan or upload the store counter QR first');
      return;
    }
    const amt = Number(batchQrAmount);
    if (!amt || amt <= 0) {
      showToast('Enter valid ₹ bill amount to pay shop');
      return;
    }

    setBusy(true);
    try {
      const res = await onExecAction({
        action: 'upload_qr',
        slotKey: session.slotKey,
        itemId: selectedQrItemIds[0],
        itemIds: selectedQrItemIds,
        qrImage: batchQrImage,
        amount: amt,
      });
      if (res) {
        const count = selectedQrItemIds.length;
        setBatchQrImage('');
        setBatchQrAmountManual(false);
        showToast(`Store QR sent to Admin for ${count} item${count > 1 ? 's' : ''} (₹${amt.toLocaleString('en-IN')})`);
      }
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
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, height: '100%' }}>
      {/* Hidden Direct Camera + Gallery Inputs */}
      <input
        ref={optionCameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const t = optionTargetRef.current;
          if (t) await handleOptionPhotoFiles(e.target.files, t.itemId, t.draftIdx);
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
          const t = optionTargetRef.current;
          if (t) await handleOptionPhotoFiles(e.target.files, t.itemId, t.draftIdx);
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
          e.target.value = '';
          if (f) {
            const url = await onUploadPhoto(f, 'shop_qr_batch');
            if (url) setBatchQrImage(url);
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
          e.target.value = '';
          if (f) {
            const url = await onUploadPhoto(f, 'shop_qr_batch');
            if (url) setBatchQrImage(url);
          }
        }}
      />
      <input
        ref={qrReplaceCameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          const target = replaceBatchQrTarget;
          e.target.value = '';
          if (f && target) {
            const url = await onUploadPhoto(f, `shop_qr_${target.itemIds[0]}`);
            if (url) {
              await onExecAction({
                action: 'upload_qr',
                slotKey: session.slotKey,
                itemId: target.itemIds[0],
                itemIds: target.itemIds,
                qrImage: url,
                amount: target.defaultAmt,
              });
              setReplaceBatchQrTarget(null);
              showToast('Updated Store QR sent to Admin');
            }
          }
        }}
      />
      <input
        ref={qrReplaceGalleryRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          const target = replaceBatchQrTarget;
          e.target.value = '';
          if (f && target) {
            const url = await onUploadPhoto(f, `shop_qr_${target.itemIds[0]}`);
            if (url) {
              await onExecAction({
                action: 'upload_qr',
                slotKey: session.slotKey,
                itemId: target.itemIds[0],
                itemIds: target.itemIds,
                qrImage: url,
                amount: target.defaultAmt,
              });
              setReplaceBatchQrTarget(null);
              showToast('Updated Store QR sent to Admin');
            }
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

      {/* SCROLLABLE BODY (uses .w2-scroll inside .w2-app flex container so touch scrolling works smoothly) */}
      <main className="w2-scroll" style={{ padding: '14px 16px 120px' }}>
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
            {/* Top Mode Toggle: Products vs Store QR */}
            <div className="w2-seg">
              <button
                type="button"
                className={`w2-seg-btn ${workspaceTab === 'items' ? 'active' : ''}`}
                onClick={() => setWorkspaceTab('items')}
              >
                Products ({items.length})
              </button>
              <button
                type="button"
                className={`w2-seg-btn ${workspaceTab === 'payments' ? 'active' : ''}`}
                onClick={() => setWorkspaceTab('payments')}
              >
                Store QR ({waitingQrItems.length > 0 ? `${waitingQrItems.length} ready` : qrBatches.length})
              </button>
            </div>

            {workspaceTab === 'items' && waitingQrItems.length > 0 && (
              <button
                type="button"
                onClick={() => setWorkspaceTab('payments')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  width: '100%',
                  background: '#EFF6FF',
                  border: '1.5px solid #0C4DA2',
                  borderRadius: 12,
                  padding: '10px 12px',
                  color: '#0C4DA2',
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span>
                  {waitingQrItems.length} item{waitingQrItems.length > 1 ? 's' : ''} approved — select product(s) &amp; send Store QR
                </span>
                <span style={{ flexShrink: 0, fontWeight: 800 }}>Send QR →</span>
              </button>
            )}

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
                  const itemDrafts = getDraftsForItem(item.id);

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
                      {/* Single Product Header Row (No Duplicate Box Underneath) */}
                      <div
                        style={{ display: 'flex', gap: 12, alignItems: 'flex-start', cursor: 'pointer' }}
                        onClick={() => setActiveItemId(isOpen ? null : item.id)}
                      >
                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectItem(item);
                          }}
                          title="Tap to zoom full photo & specs"
                          style={{ position: 'relative', flexShrink: 0, cursor: 'zoom-in' }}
                        >
                          {item.image ? (
                            <LoadingImage
                              src={item.image}
                              alt={item.name}
                              loadingText=""
                              style={{ width: 64, height: 64, borderRadius: 10, objectFit: 'cover', border: '1px solid #CBD5E1', display: 'block' }}
                            />
                          ) : (
                            <div style={{ width: 64, height: 64, borderRadius: 10, background: '#EFF6FF', display: 'grid', placeItems: 'center', fontWeight: 700, color: '#0C4DA2', fontSize: 12 }}>
                              #{idx + 1}
                            </div>
                          )}
                          <span
                            style={{
                              position: 'absolute',
                              bottom: 3,
                              right: 3,
                              background: 'rgba(15, 23, 42, 0.78)',
                              color: '#fff',
                              borderRadius: 5,
                              padding: '2px 4px',
                              fontSize: 9,
                              fontWeight: 700,
                              display: 'inline-flex',
                              alignItems: 'center',
                            }}
                          >
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                              <circle cx="11" cy="11" r="7" />
                              <line x1="21" y1="21" x2="16.65" y2="16.65" />
                            </svg>
                          </span>
                        </div>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                            <div style={{ fontWeight: 700, fontSize: 14.5, color: '#14213D', lineHeight: 1.3 }}>
                              {idx + 1}. {item.name}
                            </div>
                            <span
                              style={{
                                padding: '3px 8px',
                                borderRadius: 999,
                                fontSize: 10.5,
                                fontWeight: 700,
                                background: badge.bg,
                                color: badge.color,
                                flexShrink: 0,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {badge.text}
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: '#5B6578', marginTop: 2 }}>
                            Qty {item.qty} · Budget ₹{item.estMin.toLocaleString('en-IN')}–₹{item.estMax.toLocaleString('en-IN')}
                            {item.category ? ` · ${item.category}` : ''}
                          </div>
                          {item.notes && (
                            <div style={{ fontSize: 12, color: '#1E3A8A', background: '#EFF6FF', padding: '5px 8px', borderRadius: 7, marginTop: 6, lineHeight: 1.35 }}>
                              <b>Customer note:</b> {item.notes}
                            </div>
                          )}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInspectItem(item);
                              }}
                              style={{ border: 'none', background: 'none', padding: 0, color: '#0C4DA2', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                            >
                              Zoom Photo &amp; Specs
                            </button>
                            {item.sourceUrl && (
                              <a
                                href={item.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                style={{ fontSize: 11.5, fontWeight: 700, color: '#047857', textDecoration: 'none' }}
                              >
                                Store Link ↗
                              </a>
                            )}
                            {!isOpen && item.sourceType !== 'online' && !isItemApproved && (
                              <span style={{ fontSize: 11.5, fontWeight: 700, color: '#0C4DA2', marginLeft: 'auto' }}>
                                + Add Option
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Expanded Workspace Inside Card */}
                      {isOpen && (
                        <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid #EDF0F5', display: 'flex', flexDirection: 'column', gap: 12 }}>
                          {/* Bold Customer Change Request Banner */}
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

                              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                {itemDrafts.map((draft, dIdx) => (
                                  <div
                                    key={draft.id}
                                    style={{
                                      background: '#F8FAFC',
                                      borderRadius: 12,
                                      padding: 12,
                                      border: '1px solid #DCE4F0',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: 10,
                                    }}
                                  >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                      <span style={{ fontWeight: 800, fontSize: 13, color: '#14213D' }}>
                                        {item.status === 'needs_options'
                                          ? `Replacement Option ${dIdx + 1}`
                                          : `Shop Option ${dIdx + 1}`}
                                      </span>
                                      {itemDrafts.length > 1 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setDraftsByItem((prev) => ({
                                              ...prev,
                                              [item.id]: itemDrafts.filter((_, x) => x !== dIdx),
                                            }))
                                          }
                                          style={{ border: 'none', background: 'none', color: '#B91C1C', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', padding: 0 }}
                                        >
                                          Remove
                                        </button>
                                      )}
                                    </div>

                                    {/* Visual Camera & Gallery SVG Upload Tiles */}
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                                      <button
                                        type="button"
                                        disabled={Boolean(uploadingDoc)}
                                        onClick={() => {
                                          optionTargetRef.current = { itemId: item.id, draftIdx: dIdx };
                                          optionCameraRef.current?.click();
                                        }}
                                        style={{
                                          padding: '12px 8px',
                                          borderRadius: 12,
                                          border: '1.5px solid #0C4DA2',
                                          background: '#0C4DA2',
                                          color: '#fff',
                                          fontWeight: 700,
                                          fontSize: 12.5,
                                          cursor: 'pointer',
                                          display: 'flex',
                                          flexDirection: 'column',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          gap: 5,
                                        }}
                                      >
                                        {uploadingDoc === `option_${item.id}_${dIdx}` ? (
                                          <LoadingSpinner size={18} color="#fff" />
                                        ) : (
                                          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                                            <circle cx="12" cy="13" r="4" />
                                          </svg>
                                        )}
                                        <span>Take Photo</span>
                                      </button>

                                      <button
                                        type="button"
                                        disabled={Boolean(uploadingDoc)}
                                        onClick={() => {
                                          optionTargetRef.current = { itemId: item.id, draftIdx: dIdx };
                                          optionGalleryRef.current?.click();
                                        }}
                                        style={{
                                          padding: '12px 8px',
                                          borderRadius: 12,
                                          border: '1.5px dashed #94A3B8',
                                          background: '#FFFFFF',
                                          color: '#14213D',
                                          fontWeight: 700,
                                          fontSize: 12.5,
                                          cursor: 'pointer',
                                          display: 'flex',
                                          flexDirection: 'column',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          gap: 5,
                                        }}
                                      >
                                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0C4DA2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                          <rect x="3" y="3" width="18" height="18" rx="3" />
                                          <circle cx="8.5" cy="8.5" r="1.5" />
                                          <path d="M21 15l-5-5L5 21" />
                                          <path d="M12 10v6" />
                                          <path d="M9 13h6" />
                                        </svg>
                                        <span>Upload Photo</span>
                                      </button>
                                    </div>

                                    {draft.photos.length > 0 && (
                                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                        {draft.photos.map((pUrl, pIdx) => (
                                          <div key={`${pUrl}-${pIdx}`} style={{ position: 'relative' }}>
                                            <LoadingImage
                                              src={pUrl}
                                              alt={`Option ${pIdx + 1}`}
                                              loadingText=""
                                              style={{ width: 60, height: 60, borderRadius: 8, objectFit: 'cover', border: '1px solid #CBD5E1' }}
                                            />
                                            <button
                                              type="button"
                                              onClick={() =>
                                                updateItemDraft(item.id, dIdx, (cur) => ({
                                                  ...cur,
                                                  photos: cur.photos.filter((_, x) => x !== pIdx),
                                                }))
                                              }
                                              style={{
                                                position: 'absolute',
                                                top: -6,
                                                right: -6,
                                                width: 19,
                                                height: 19,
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

                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                      {COLOUR_SWATCHES.map((sw) => (
                                        <button
                                          key={sw.name}
                                          type="button"
                                          onClick={() =>
                                            updateItemDraft(item.id, dIdx, (cur) => ({
                                              ...cur,
                                              colour: sw,
                                              customColour: '',
                                            }))
                                          }
                                          style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: 5,
                                            padding: '4px 8px',
                                            borderRadius: 999,
                                            fontSize: 11,
                                            fontWeight: 700,
                                            border: draft.colour?.name === sw.name && !draft.customColour ? '1.5px solid #0C4DA2' : '1px solid #CBD5E1',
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
                                        value={draft.price}
                                        onChange={(e) =>
                                          updateItemDraft(item.id, dIdx, (cur) => ({ ...cur, price: e.target.value }))
                                        }
                                      />
                                      <input
                                        type="text"
                                        className="w2-input"
                                        placeholder="Color / size (optional)"
                                        value={draft.customColour}
                                        onChange={(e) =>
                                          updateItemDraft(item.id, dIdx, (cur) => ({ ...cur, customColour: e.target.value }))
                                        }
                                      />
                                    </div>

                                    <input
                                      type="text"
                                      className="w2-input"
                                      placeholder="Note (store, material, weight)..."
                                      value={draft.note}
                                      onChange={(e) =>
                                        updateItemDraft(item.id, dIdx, (cur) => ({ ...cur, note: e.target.value }))
                                      }
                                    />
                                  </div>
                                ))}

                                <div style={{ display: 'flex', gap: 8 }}>
                                  <button
                                    type="button"
                                    className="w2-btn w2-btn-outline"
                                    style={{ flex: 0.9, fontSize: 12.5, padding: '11px 10px' }}
                                    onClick={() =>
                                      setDraftsByItem((prev) => ({
                                        ...prev,
                                        [item.id]: [...getDraftsForItem(item.id), createEmptyDraft()],
                                      }))
                                    }
                                  >
                                    + Add More Option
                                  </button>
                                  <button
                                    type="button"
                                    className="w2-btn w2-btn-primary"
                                    style={{ flex: 1.4, fontSize: 13, padding: '11px 12px' }}
                                    disabled={busy || Boolean(uploadingDoc) || itemDrafts.every((d) => d.photos.length === 0)}
                                    onClick={() => handleSendOptionsBatch(item)}
                                  >
                                    {busy
                                      ? 'Sending...'
                                      : `Send ${itemDrafts.length > 1 ? `${itemDrafts.length} Options` : 'Option'} to Customer`}
                                  </button>
                                </div>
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

                                  {!isQrSent && !isPaid && (
                                    <button
                                      type="button"
                                      className="w2-btn w2-btn-primary"
                                      onClick={() => {
                                        setSelectedQrItemIds((prev) =>
                                          prev.includes(item.id) ? prev : [...prev, item.id]
                                        );
                                        setWorkspaceTab('payments');
                                      }}
                                    >
                                      Select for Store Counter QR →
                                    </button>
                                  )}

                                  {(isQrSent || isPaid) && (
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 10, borderRadius: 10, background: isPaid ? '#ECFDF5' : '#FFFBEB', border: `1px solid ${isPaid ? '#A7F3D0' : '#FDE68A'}` }}>
                                      <div style={{ fontSize: 12.5, fontWeight: 700, color: isPaid ? '#065F46' : '#92400E' }}>
                                        {isPaid
                                          ? `Paid by Admin (₹${(item.shopPaymentAmount || item.approvedAmount || 0).toLocaleString('en-IN')})`
                                          : 'QR sent — waiting Admin payment'}
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => setWorkspaceTab('payments')}
                                        style={{ border: 'none', background: 'none', color: '#0C4DA2', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
                                      >
                                        View QR →
                                      </button>
                                    </div>
                                  )}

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

            {/* SUB-TAB B: MULTI-PRODUCT STORE COUNTER QR & QR HISTORY */}
            {workspaceTab === 'payments' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {waitingQrItems.length > 0 && (
                  <div className="w2-card" style={{ border: '1.5px solid #0C4DA2', display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: 14.5, color: '#14213D' }}>
                          Send Store Counter QR
                        </div>
                        <div style={{ fontSize: 12, color: '#5B6578', marginTop: 2 }}>
                          Tick 1 product or all products from the same store counter to pay together on 1 QR.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setBatchQrAmountManual(false);
                          setSelectedQrItemIds(
                            selectedQrItemIds.length === waitingQrItems.length
                              ? []
                              : waitingQrItems.map((i) => i.id)
                          );
                        }}
                        style={{ border: '1px solid #CBD5E1', background: '#F8FAFC', borderRadius: 8, padding: '5px 10px', fontSize: 11.5, fontWeight: 700, color: '#0C4DA2', cursor: 'pointer', flexShrink: 0 }}
                      >
                        {selectedQrItemIds.length === waitingQrItems.length ? 'Clear All' : 'Select All'}
                      </button>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {waitingQrItems.map((it) => {
                        const checked = selectedQrItemIds.includes(it.id);
                        const amt = it.approvedAmount || it.estMin || 0;
                        return (
                          <label
                            key={it.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 10,
                              padding: 10,
                              borderRadius: 10,
                              background: checked ? '#EFF6FF' : '#F8FAFC',
                              border: checked ? '1.5px solid #0C4DA2' : '1px solid #E2E8F0',
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                setBatchQrAmountManual(false);
                                setSelectedQrItemIds((prev) =>
                                  prev.includes(it.id) ? prev.filter((x) => x !== it.id) : [...prev, it.id]
                                );
                              }}
                              style={{ width: 18, height: 18, accentColor: '#0C4DA2', flexShrink: 0 }}
                            />
                            {it.image && (
                              <LoadingImage
                                src={it.image}
                                alt={it.name}
                                loadingText=""
                                style={{ width: 38, height: 38, borderRadius: 7, objectFit: 'cover', flexShrink: 0 }}
                              />
                            )}
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 700, fontSize: 13, color: '#14213D' }}>{it.name}</div>
                              <div style={{ fontSize: 11.5, color: '#5B6578' }}>Qty {it.qty} · Approved</div>
                            </div>
                            <div style={{ fontWeight: 800, fontSize: 13.5, color: '#0C4DA2', flexShrink: 0 }}>
                              ₹{amt.toLocaleString('en-IN')}
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <button
                        type="button"
                        disabled={Boolean(uploadingDoc)}
                        onClick={() => qrCameraRef.current?.click()}
                        style={{
                          padding: '12px 8px',
                          borderRadius: 12,
                          border: '1.5px solid #0C4DA2',
                          background: '#0C4DA2',
                          color: '#fff',
                          fontWeight: 700,
                          fontSize: 12.5,
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 5,
                        }}
                      >
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3 7V5a2 2 0 0 1 2-2h2" />
                          <path d="M17 3h2a2 2 0 0 1 2 2v2" />
                          <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
                          <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
                          <rect x="7" y="7" width="4" height="4" />
                          <rect x="13" y="7" width="4" height="4" />
                          <rect x="7" y="13" width="4" height="4" />
                          <path d="M13 13h4v4" />
                        </svg>
                        <span>Scan Store QR</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(uploadingDoc)}
                        onClick={() => qrGalleryRef.current?.click()}
                        style={{
                          padding: '12px 8px',
                          borderRadius: 12,
                          border: '1.5px dashed #94A3B8',
                          background: '#FFFFFF',
                          color: '#14213D',
                          fontWeight: 700,
                          fontSize: 12.5,
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 5,
                        }}
                      >
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0C4DA2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                          <polyline points="17 8 12 3 7 8" />
                          <line x1="12" y1="3" x2="12" y2="15" />
                        </svg>
                        <span>Upload QR Image</span>
                      </button>
                    </div>

                    {batchQrImage && (
                      <LoadingImage
                        src={batchQrImage}
                        alt="Counter QR Preview"
                        loadingText="Loading QR..."
                        style={{ width: '100%', height: 140, objectFit: 'contain', background: '#F8FAFC', borderRadius: 10, border: '1px solid #CBD5E1' }}
                      />
                    )}

                    <div>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: '#5B6578', marginBottom: 4 }}>
                        Combined Shop Counter Bill (₹)
                      </div>
                      <input
                        type="number"
                        className="w2-input"
                        placeholder="Total counter bill (₹)"
                        value={batchQrAmount}
                        onChange={(e) => {
                          setBatchQrAmountManual(true);
                          setBatchQrAmount(e.target.value);
                        }}
                      />
                    </div>

                    <button
                      type="button"
                      className="w2-btn w2-btn-green"
                      disabled={busy || selectedQrItemIds.length === 0 || !batchQrImage}
                      onClick={handleSendBatchShopQr}
                    >
                      {busy
                        ? 'Sending...'
                        : `Send QR to Admin (${selectedQrItemIds.length} item${selectedQrItemIds.length === 1 ? '' : 's'} · ₹${(Number(batchQrAmount) || 0).toLocaleString('en-IN')})`}
                    </button>
                  </div>
                )}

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

                {qrBatches.length === 0 && waitingQrItems.length === 0 ? (
                  <div className="w2-card" style={{ textAlign: 'center', padding: 24, color: '#5B6578', fontSize: 13 }}>
                    Once the customer approves items, select 1 or more products from the same store here to send their Counter QR.
                  </div>
                ) : (
                  qrBatches.map((batch) => (
                    <div
                      key={batch.key}
                      className="w2-card"
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                        border: batch.isPaid ? '1px solid #A7F3D0' : '1px solid #FDE68A',
                        background: batch.isPaid ? '#F0FDF4' : '#FFFBEB',
                      }}
                    >
                      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                        {batch.qrUrl ? (
                          <LoadingImage
                            src={batch.qrUrl}
                            alt="Store QR"
                            loadingText=""
                            style={{ width: 64, height: 64, borderRadius: 8, objectFit: 'contain', background: '#fff', border: '1px solid #CBD5E1', flexShrink: 0 }}
                          />
                        ) : (
                          <div style={{ width: 64, height: 64, borderRadius: 8, background: '#EFF6FF', display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 700, color: '#0C4DA2', flexShrink: 0 }}>
                            QR
                          </div>
                        )}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <strong style={{ fontSize: 14, color: batch.isPaid ? '#065F46' : '#92400E' }}>
                              {batch.isPaid ? 'Paid by Admin' : 'Waiting Admin Payment'} · ₹{batch.totalAmount.toLocaleString('en-IN')}
                            </strong>
                            <span style={{ fontSize: 11, color: '#5B6578' }}>
                              {batch.qrSentAt ? formatClock(batch.qrSentAt) : ''}
                            </span>
                          </div>
                          <div style={{ fontSize: 12.5, color: '#14213D', marginTop: 3, lineHeight: 1.35 }}>
                            {batch.items.map((bi) => `${bi.name} (x${bi.qty})`).join(' + ')}
                          </div>
                          {batch.isPaid && batch.proofUrl && (
                            <a href={batch.proofUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginTop: 4, fontSize: 12, color: '#047857', fontWeight: 700 }}>
                              View Admin Payment Proof ↗
                            </a>
                          )}
                        </div>
                      </div>

                      {!batch.isPaid && (
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            type="button"
                            onClick={async () => {
                              await onExecAction({
                                action: 'nudge_payment',
                                slotKey: session.slotKey,
                                itemId: batch.items[0].id,
                                itemIds: batch.items.map((bi) => bi.id),
                              });
                              showToast('Admin reminded to pay this counter QR');
                            }}
                            style={{ flex: 1, padding: '8px 10px', borderRadius: 8, border: 'none', background: '#D97706', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                          >
                            Remind Admin
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReplaceBatchQrTarget({
                                itemIds: batch.items.map((bi) => bi.id),
                                defaultAmt: batch.totalAmount,
                              });
                              qrReplaceCameraRef.current?.click();
                            }}
                            style={{ flex: 1, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', background: '#fff', color: '#14213D', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                          >
                            Retake QR
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReplaceBatchQrTarget({
                                itemIds: batch.items.map((bi) => bi.id),
                                defaultAmt: batch.totalAmount,
                              });
                              qrReplaceGalleryRef.current?.click();
                            }}
                            style={{ flex: 1, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', background: '#fff', color: '#14213D', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                          >
                            Replace QR
                          </button>
                        </div>
                      )}

                      {batch.isPaid && !batch.allCollected && (
                        <button
                          type="button"
                          className="w2-btn w2-btn-primary"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              const uncollectedIds = batch.items
                                .filter((bi) => bi.status !== 'purchased' && !bi.collectedAt)
                                .map((bi) => bi.id);
                              await onExecAction({
                                action: 'bought',
                                slotKey: session.slotKey,
                                itemId: uncollectedIds[0],
                                itemIds: uncollectedIds,
                              });
                              showToast('Marked items collected from shop!');
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          Mark {batch.items.length > 1 ? `All ${batch.items.length} Items` : 'Item'} Collected from Shop
                        </button>
                      )}
                    </div>
                  ))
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
        <div className="w2-sticky-bar">
          <button
            type="button"
            className={`w2-btn ${allActiveItemsCollected ? 'w2-btn-green' : 'w2-btn-primary'}`}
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
    </div>
  );
}
