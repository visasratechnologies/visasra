'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import type { MapMarker } from '@/components/LeafletMap';
import UpiQrCode from '@/components/UpiQrCode';
import { AdminCustomOrdersTab } from '@/components/admin/CustomOrdersTab';
import { LoadingImage } from '@/components/ui/LoadingImage';
import type { CustomOrder } from '@/types/customer';
import { formatItemBudgetLine, formatRupeeRange, getOrderBudgetRange } from '@/lib/priceFormat';
import { getSlotFeeForDuration, getWorkerPayForDuration } from '@/lib/slotSchedule';
import '@/styles/admin.css';

const LeafletMap = dynamic(() => import('@/components/LeafletMap'), {
  ssr: false,
  loading: () => (
    <div style={{ height: '230px', background: '#F1F5F9', borderRadius: 8, display: 'grid', placeItems: 'center', color: '#64748B', fontSize: 12 }}>
      Loading OpenStreetMap...
    </div>
  ),
});

interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  walletBalance?: number;
}

interface Worker {
  id: string;
  name: string;
  phone: string;
  email?: string;
  rating: number;
  ordersDone: number;
  kycStatus: string; // 'none' | 'pending' | 'verified' | 'rejected'
  kycReason?: string | null;
  walletBalance: number;
  aadhaarNumber?: string | null;
  aadhaarFront?: string | null;
  aadhaarBack?: string | null;
  panNumber?: string | null;
  panDoc?: string | null;
  drivingLicenseNumber?: string | null;
  drivingLicenseDoc?: string | null;
  currentAddress?: string | null;
  permanentAddress?: string | null;
  altPhone?: string | null;
  selfie?: string | null;
  payoutUpi?: string | null;
  bankAccountNumber?: string | null;
  bankIfscCode?: string | null;
  bankName?: string | null;
  bankBranch?: string | null;
  status?: string; // 'active' | 'suspended' | 'offline'
  photo?: string | null;
  currentLat?: number | null;
  currentLng?: number | null;
  createdAt: string;
}

interface ProductOption {
  id: string;
  image: string;
  images?: string[];
  colorName?: string | null;
  colorHex?: string | null;
  price: number;
  description: string;
  status: string;
}

interface OrderItem {
  id: string;
  name: string;
  category?: string;
  qty: number;
  estMin: number;
  estMax: number;
  image?: string;
  notes?: string;
  workerNote?: string | null;
  rejectionReason?: string | null;
  rejectedAt?: string | null;
  replacedItemId?: string | null;
  status: string;
  approvedAmount?: number;
  shopPaymentStatus?: string; // 'none' | 'qr_uploaded' | 'pending_approval' | 'paid'
  shopPaymentQr?: string;
  shopPaymentProof?: string;
  shopPaymentAmount?: number;
  qrSentAt?: string | null;
  paymentNudgeAt?: string | null;
  collectedAt?: string | null;
  billImage?: string | null;
  options: ProductOption[];
}

interface Order {
  id: string;
  orderNumber: string;
  slotKey: string;
  slotDate: string;
  slotWindow: string;
  slotLabel: string;
  slotTier?: string;
  status: string;
  trackingStage: string;
  orderType?: string;
  totalAmount: number;
  customerNotes?: string;
  carrier?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  parcelWeightKg?: number | null;
  parcelDimensions?: string | null;
  parcelPhoto?: string | null;
  shippingFee?: number | null;
  customsFee?: number | null;
  shippingPaymentStatus?: string | null;
  shippingRequestedAt?: string | null;
  shippingPaidAt?: string | null;
  shippingNote?: string | null;
  shippedAt?: string;
  deliveredAt?: string;
  createdAt: string;
  shippingAddress?: {
    name?: string;
    phone?: string;
    line1?: string;
    line2?: string;
    city?: string;
    region?: string;
    zip?: string;
    country?: string;
    deliveryNotes?: string;
  };
  user: User;
  items: OrderItem[];
  liveSession?: {
    id: string;
    slotKey: string;
    status: string;
    stage: string;
    workerId?: string;
    workerLat?: number | null;
    workerLng?: number | null;
    worker?: {
      id: string;
      name: string;
      phone: string;
      rating: number;
      photo?: string | null;
      status?: string;
      currentLat?: number | null;
      currentLng?: number | null;
      payoutUpi?: string | null;
      walletBalance?: number;
      bankName?: string | null;
      bankIfscCode?: string | null;
      bankAccountNumber?: string | null;
    };
    storeName?: string;
    storeAddress?: string;
    storeLat?: number | null;
    storeLng?: number | null;
    slotTier?: string;
    slotDurationHours?: number;
    onlineStartedAt?: string | null;
    windowEndsAt?: string | null;
    lateMinutes?: number;
    locationSharingEnabled?: boolean;
    handoverRequestedAt?: string | null;
    handoverCompletedAt?: string | null;
    handoverOtp?: string | null;
  };
}

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export default function AdminCockpit() {
  // Auth state
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [adminOtp, setAdminOtp] = useState('');
  const [adminOtpSent, setAdminOtpSent] = useState(false);
  const [authMethod, setAuthMethod] = useState<'password' | 'otp'>('password');
  const [adminLoading, setAdminLoading] = useState(false);

  // Core Navigation: Orders, Custom Orders, and Ground Shoppers
  const [activeTab, setActiveTab] = useState<'orders' | 'shoppers' | 'custom_orders'>('orders');

  // Core Data
  const [orders, setOrders] = useState<Order[]>([]);
  const [customOrders, setCustomOrders] = useState<CustomOrder[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Order Hub Filters & Modals
  const [orderFilter, setOrderFilter] = useState<'all' | 'unassigned' | 'in_market' | 'shop_payment_due' | 'shipped' | 'delivered'>('all');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [assignModalOrder, setAssignModalOrder] = useState<Order | null>(null);
  const [selectedShopperIdForAssign, setSelectedShopperIdForAssign] = useState<string>('');

  // Live GPS Tracking Coordinates (Auto-polled when drawer is open)
  const [liveTrackerCoords, setLiveTrackerCoords] = useState<{
    lat: number;
    lng: number;
    updatedAt: number;
    storeLat?: number;
    storeLng?: number;
    storeName?: string;
  } | null>(null);
  const adminFetchInFlightRef = useRef<Promise<void> | null>(null);
  const lastCustomOrdersFetchRef = useRef<number>(0);

  // Live Shopper Movement Polling in Full-Page Order Cockpit
  useEffect(() => {
    if (!selectedOrder?.liveSession?.worker) {
      setLiveTrackerCoords(null);
      return;
    }

    const activeLiveStage = ['heading_to_store', 'shopping', 'purchased', 'packed'].includes(selectedOrder.liveSession.stage || '');
    const initLat = selectedOrder.liveSession.workerLat ?? (activeLiveStage ? selectedOrder.liveSession.worker?.currentLat : null);
    const initLng = selectedOrder.liveSession.workerLng ?? (activeLiveStage ? selectedOrder.liveSession.worker?.currentLng : null);
    if (typeof initLat === 'number' && typeof initLng === 'number' && !isNaN(initLat) && !isNaN(initLng)) {
      setLiveTrackerCoords({
        lat: initLat,
        lng: initLng,
        updatedAt: Date.now(),
        storeLat: selectedOrder.liveSession.storeLat ?? undefined,
        storeLng: selectedOrder.liveSession.storeLng ?? undefined,
        storeName: selectedOrder.liveSession.storeName ?? undefined,
      });
    } else {
      setLiveTrackerCoords(null);
    }

    // Only poll live GPS while this order workspace is open and visible
    const slotKey = selectedOrder.slotKey;
    if (!slotKey) return;

    const interval = setInterval(async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      try {
        const res = await fetch(`/api/live/${encodeURIComponent(slotKey)}`);
        if (res.ok) {
          const data = await res.json();
          if (typeof data.location?.lat === 'number' && typeof data.location?.lng === 'number') {
            setLiveTrackerCoords((prev) => {
              if (prev && prev.lat === data.location.lat && prev.lng === data.location.lng) {
                return prev;
              }
              return {
                lat: data.location.lat,
                lng: data.location.lng,
                updatedAt: data.location.updatedAt || Date.now(),
                storeLat: typeof data.store?.lat === 'number' ? data.store.lat : undefined,
                storeLng: typeof data.store?.lng === 'number' ? data.store.lng : undefined,
                storeName: data.store?.name || undefined,
              };
            });
          } else {
            setLiveTrackerCoords(null);
          }
        }
      } catch { }
    }, 8000);

    return () => clearInterval(interval);
  }, [selectedOrder?.id, selectedOrder?.slotKey, selectedOrder?.liveSession?.worker?.id, selectedOrder?.liveSession?.stage]);

  // Shipping & parcel billing form state inside order cockpit
  const [dispatchCarrier, setDispatchCarrier] = useState('DHL Express');
  const [dispatchAwb, setDispatchAwb] = useState('');
  const [dispatchUrl, setDispatchUrl] = useState('');
  const [parcelWeightInput, setParcelWeightInput] = useState('');
  const [parcelDimsInput, setParcelDimsInput] = useState('');
  const [parcelPhotoUrl, setParcelPhotoUrl] = useState('');
  const [uploadingParcelPhoto, setUploadingParcelPhoto] = useState(false);
  const [shippingFeeInput, setShippingFeeInput] = useState('');
  const [customsFeeInput, setCustomsFeeInput] = useState('');
  const [shippingNoteInput, setShippingNoteInput] = useState('');
  const [savingShipping, setSavingShipping] = useState(false);

  useEffect(() => {
    if (!selectedOrder) return;
    setDispatchCarrier(selectedOrder.carrier || 'DHL Express');
    setDispatchAwb(selectedOrder.trackingNumber || '');
    setDispatchUrl(selectedOrder.trackingUrl || '');
    setParcelWeightInput(selectedOrder.parcelWeightKg != null ? String(selectedOrder.parcelWeightKg) : '');
    setParcelDimsInput(selectedOrder.parcelDimensions || '');
    setParcelPhotoUrl(selectedOrder.parcelPhoto || '');
    setShippingFeeInput(selectedOrder.shippingFee != null ? String(selectedOrder.shippingFee) : '');
    setCustomsFeeInput(selectedOrder.customsFee != null ? String(selectedOrder.customsFee) : '');
    setShippingNoteInput(selectedOrder.shippingNote || '');
  }, [selectedOrder?.id]);

  // Shopper Hub Filters & Modals
  const [shopperFilter, setShopperFilter] = useState<'all' | 'kyc_pending' | 'active' | 'payout_due' | 'suspended'>('all');
  const [kycModalWorker, setKycModalWorker] = useState<Worker | null>(null);
  const [kycRejectReason, setKycRejectReason] = useState('');
  const [kycSubmitting, setKycSubmitting] = useState(false);
  const [kycModalError, setKycModalError] = useState('');
  const [payoutModalWorker, setPayoutModalWorker] = useState<Worker | null>(null);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutUtr, setPayoutUtr] = useState('');
  const [payoutSubmitting, setPayoutSubmitting] = useState(false);
  const [payoutModalError, setPayoutModalError] = useState('');

  const openKycModal = (w: Worker) => {
    setKycModalWorker(w);
    setKycRejectReason(w.kycReason || '');
    setKycModalError('');
  };

  const openPayoutModal = (w: Worker) => {
    setPayoutModalWorker(w);
    setPayoutAmount(w.walletBalance > 0 ? String(w.walletBalance) : '');
    setPayoutUtr('');
    setPayoutModalError('');
  };

  // Privacy Masking toggle
  const [revealedCustomerPiiOrderIds, setRevealedCustomerPiiOrderIds] = useState<Record<string, boolean>>({});

  // Store payment receipt proof uploads (keyed by itemId)
  const [shopProofUploads, setShopProofUploads] = useState<Record<string, string>>({});
  const [uploadingProofItemId, setUploadingProofItemId] = useState<string | null>(null);

  // Image Zoom Lightbox
  const [zoomImg, setZoomImg] = useState<string | null>(null);

  const isShopQrPending = (status?: string | null) =>
    status === 'qr_uploaded' || status === 'pending_approval';

  const handleUploadShopProof = async (itemId: string, file: File) => {
    setUploadingProofItemId(itemId);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (data?.url) {
        setShopProofUploads((prev) => ({ ...prev, [itemId]: data.url }));
        showToast('Payment receipt uploaded. Click Confirm & Pay Store to clear.');
      } else {
        showToast(data?.error || 'Failed to upload payment receipt');
      }
    } catch {
      showToast('Network error uploading receipt');
    } finally {
      setUploadingProofItemId(null);
    }
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3000);
  };

  const toggleRevealPii = (orderId: string) => {
    setRevealedCustomerPiiOrderIds((prev) => ({
      ...prev,
      [orderId]: !prev[orderId],
    }));
  };

  const maskEmail = (email?: string | null) => {
    if (!email) return '—';
    const parts = email.split('@');
    if (parts.length !== 2) return email;
    return `${parts[0].slice(0, 2)}***@${parts[1]}`;
  };

  const maskPhone = (phone?: string | null) => {
    if (!phone) return '—';
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 4) return '••••';
    return `+91 ••••• ••${digits.slice(-4)}`;
  };

  // 1. Initial Auth Check
  useEffect(() => {
    const token = localStorage.getItem('visasra_admin_jwt');
    const savedUser = localStorage.getItem('visasra_admin_user');
    if (token && savedUser) {
      try {
        setAdminUser(JSON.parse(savedUser));
      } catch {
        // fallback
      }
    }
  }, []);

  // 2. Load Core Admin Data (deduplicated & throttled for /api/admin/custom-orders)
  const fetchAdminData = async (silent?: unknown, forceCustom: boolean = false) => {
    const isSilent = silent === true;
    const token = localStorage.getItem('visasra_admin_jwt');
    if (!token) return;
    if (isSilent && adminFetchInFlightRef.current) {
      return adminFetchInFlightRef.current;
    }

    const now = Date.now();
    const shouldFetchCustom =
      forceCustom ||
      !isSilent ||
      now - lastCustomOrdersFetchRef.current >= (activeTab === 'custom_orders' ? 20000 : 60000);

    if (!isSilent) setLoading(true);

    const run = (async () => {
      try {
        const resPromise = fetch('/api/admin/data', {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` },
        });
        const customResPromise = shouldFetchCustom
          ? fetch('/api/admin/custom-orders', {
              cache: 'no-store',
              headers: { Authorization: `Bearer ${token}` },
            })
          : Promise.resolve(null);

        if (shouldFetchCustom) {
          lastCustomOrdersFetchRef.current = now;
        }

        const [res, customRes] = await Promise.all([resPromise, customResPromise]);
        if (res.ok) {
          const data = await res.json();
          const nextOrders: Order[] = data.orders || [];
          setOrders(nextOrders);
          setWorkers(data.workers || []);
          setSelectedOrder((prev) => (prev ? nextOrders.find((o) => o.id === prev.id) || prev : null));
        } else if (res.status === 401) {
          handleLogout();
        }
        if (customRes && customRes.ok) {
          const cData = await customRes.json();
          setCustomOrders(Array.isArray(cData.customOrders) ? cData.customOrders : []);
        }
      } catch {
        if (!isSilent) showToast('Network error loading admin data');
      } finally {
        if (!isSilent) setLoading(false);
        adminFetchInFlightRef.current = null;
      }
    })();

    adminFetchInFlightRef.current = run;
    return run;
  };

  useEffect(() => {
    if (!adminUser) return;
    fetchAdminData(false, true);
    const iv = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      fetchAdminData(true);
    }, 20000);
    return () => clearInterval(iv);
  }, [adminUser]);

  // Auth Handlers
  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminLoading(true);
    try {
      const payload =
        authMethod === 'otp'
          ? { action: 'verify_otp', email: adminEmail.trim(), otp: adminOtp.trim() }
          : { action: 'login', email: adminEmail.trim(), password: adminPassword };

      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.token) {
        localStorage.setItem('visasra_admin_jwt', data.token);
        localStorage.setItem('visasra_admin_user', JSON.stringify(data.admin));
        setAdminUser(data.admin);
        showToast(`Welcome back, ${data.admin.name}`);
      } else {
        showToast(data.error || 'Authentication failed');
      }
    } catch {
      showToast('Sign in connection failed');
    } finally {
      setAdminLoading(false);
    }
  };

  const handleSendAdminOtp = async () => {
    if (!adminEmail.trim()) {
      showToast('Enter your admin email address first');
      return;
    }
    setAdminLoading(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_otp', email: adminEmail.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        setAdminOtpSent(true);
        showToast('OTP code sent to your email.');
      } else {
        showToast(data.error || 'Failed to send OTP code');
      }
    } catch {
      showToast('Network error sending OTP');
    } finally {
      setAdminLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('visasra_admin_jwt');
    localStorage.removeItem('visasra_admin_user');
    setAdminUser(null);
  };

  // Helper for admin POST actions
  const adminActionFetch = async (body: Record<string, unknown>) => {
    const token = localStorage.getItem('visasra_admin_jwt');
    if (!token) return { success: false, error: 'Unauthorized' };

    try {
      const res = await fetch('/api/admin/action', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      return { success: res.ok, data, error: data.error };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : 'Action request failed' };
    }
  };

  // Action: Assign Shopper
  const handleConfirmAssign = async () => {
    if (!assignModalOrder || !selectedShopperIdForAssign) {
      showToast('Please select a shopper first');
      return;
    }

    const res = await adminActionFetch({
      action: 'assign',
      slotKey: assignModalOrder.slotKey,
      workerId: selectedShopperIdForAssign,
    });

    if (res.success) {
      showToast('Shopper assigned successfully!');
      setAssignModalOrder(null);
      setSelectedShopperIdForAssign('');
      fetchAdminData();
      if (selectedOrder?.id === assignModalOrder.id) {
        setSelectedOrder(null);
      }
    } else {
      showToast(res.error || 'Failed to assign shopper');
    }
  };

  // Action: Unassign Shopper
  const handleUnassign = async (slotKey: string) => {
    if (!confirm('Unassign the current shopper from this booking?')) return;
    const res = await adminActionFetch({ action: 'unassign', slotKey });
    if (res.success) {
      showToast('Shopper unassigned');
      fetchAdminData();
      if (selectedOrder?.slotKey === slotKey) {
        setSelectedOrder(null);
      }
    } else {
      showToast(res.error || 'Failed to unassign shopper');
    }
  };

  // Action: Approve In-Store QR Payment (supports single itemId or combined Store QR batch)
  const handleApproveShopPayment = async (target: string | string[], defaultAmount: number, proofKey?: string) => {
    const itemIds = Array.isArray(target) ? target : [target];
    if (!confirm(`Confirm store payment clearance of ₹${defaultAmount.toLocaleString('en-IN')}${itemIds.length > 1 ? ` for ${itemIds.length} items` : ''}?`)) return;
    const resolvedProofKey = proofKey || itemIds[0];
    const proofUrl = shopProofUploads[resolvedProofKey] || itemIds.map((id) => shopProofUploads[id]).find(Boolean);
    const res = await adminActionFetch({
      action: 'approve_shop_payment',
      itemId: itemIds[0],
      itemIds,
      amount: defaultAmount,
      proofUrl,
    });
    if (res.success) {
      showToast(itemIds.length > 1 ? `Store batch payment (${itemIds.length} items) approved!` : 'Shop counter payment approved and recorded!');
      fetchAdminData();
      if (selectedOrder) {
        const idSet = new Set(itemIds);
        setSelectedOrder((prev) =>
          prev
            ? {
              ...prev,
              items: prev.items.map((it) =>
                idSet.has(it.id)
                  ? { ...it, shopPaymentStatus: 'paid', shopPaymentProof: proofUrl || it.shopPaymentProof }
                  : it
              ),
            }
            : null
        );
      }
    } else {
      showToast(res.error || 'Failed to approve store payment');
    }
  };

  // Action: Release / Regenerate 4-Digit Dark Store Handover OTP
  const handleReleaseHandoverCode = async (slotKey: string) => {
    const res = await adminActionFetch({
      action: 'release_handover_code',
      slotKey,
    });
    if (res.success && res.data?.otp) {
      showToast(`4-digit Handover OTP released: ${res.data.otp}`);
      fetchAdminData();
      setSelectedOrder((prev) =>
        prev && prev.liveSession
          ? {
            ...prev,
            liveSession: {
              ...prev.liveSession,
              handoverOtp: String(res.data.otp),
            },
          }
          : prev
      );
    } else {
      showToast(res.error || 'Failed to release handover code');
    }
  };

  const handleUploadParcelPhoto = async (file: File) => {
    setUploadingParcelPhoto(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (data?.url) {
        setParcelPhotoUrl(data.url);
        showToast('Parcel scale photo uploaded.');
      } else {
        showToast(data?.error || 'Failed to upload parcel photo');
      }
    } catch {
      showToast('Network error uploading parcel photo');
    } finally {
      setUploadingParcelPhoto(false);
    }
  };

  // Action: Send Parcel Weight & Shipping Bill to Customer
  const handleRequestShippingBill = async (orderId: string) => {
    const fee = Number(shippingFeeInput);
    const customs = customsFeeInput.trim() ? Number(customsFeeInput) : 0;
    const weight = parcelWeightInput.trim() ? Number(parcelWeightInput) : null;
    if (isNaN(fee) || fee < 0 || !shippingFeeInput.trim()) {
      showToast('Please enter the calculated shipping charge (₹)');
      return;
    }
    if (isNaN(customs) || customs < 0) {
      showToast('Invalid customs / handling fee amount');
      return;
    }
    if (weight !== null && (isNaN(weight) || weight <= 0)) {
      showToast('Please enter a valid parcel weight in kg');
      return;
    }
    setSavingShipping(true);
    const res = await adminActionFetch({
      action: 'request_shipping_payment',
      orderId,
      parcelWeightKg: weight,
      parcelDimensions: parcelDimsInput.trim() || null,
      parcelPhoto: parcelPhotoUrl.trim() || null,
      shippingFee: fee,
      customsFee: customs,
      shippingNote: shippingNoteInput.trim() || null,
      carrier: dispatchCarrier,
    });
    setSavingShipping(false);
    if (res.success) {
      showToast(res.data?.message || 'Shipping bill sent to customer!');
      fetchAdminData(true);
    } else {
      showToast(res.error || 'Failed to send shipping bill');
    }
  };

  // Action: Save Delivery Details / Carrier Note without re-triggering payment
  const handleSaveDeliveryDetails = async (orderId: string) => {
    const weight = parcelWeightInput.trim() ? Number(parcelWeightInput) : null;
    if (weight !== null && (isNaN(weight) || weight <= 0)) {
      showToast('Please enter a valid parcel weight in kg');
      return;
    }
    setSavingShipping(true);
    const res = await adminActionFetch({
      action: 'save_delivery_details',
      orderId,
      parcelWeightKg: weight,
      parcelDimensions: parcelDimsInput.trim() || null,
      parcelPhoto: parcelPhotoUrl.trim() || null,
      shippingNote: shippingNoteInput.trim() || null,
      carrier: dispatchCarrier,
      trackingNumber: dispatchAwb.trim() || undefined,
      trackingUrl: dispatchUrl.trim() || null,
    });
    setSavingShipping(false);
    if (res.success) {
      showToast(res.data?.message || 'Delivery details saved!');
      fetchAdminData(true);
    } else {
      showToast(res.error || 'Failed to save delivery details');
    }
  };

  // Action: Mark Shipped & Enter Courier AWB
  const handleMarkShipped = async (orderId: string) => {
    if (selectedOrder?.id === orderId && selectedOrder.shippingPaymentStatus !== 'paid') {
      showToast('Cannot dispatch: customer has not paid the shipping bill yet.');
      return;
    }
    if (!dispatchAwb.trim()) {
      showToast('Please enter the Airway Bill (AWB) or courier tracking number');
      return;
    }
    const res = await adminActionFetch({
      action: 'mark_shipped',
      orderId,
      carrier: dispatchCarrier,
      trackingNumber: dispatchAwb.trim(),
      trackingUrl: dispatchUrl.trim() || undefined,
      shippingNote: shippingNoteInput.trim() || undefined,
    });

    if (res.success) {
      showToast(`Order marked shipped via ${dispatchCarrier}!`);
      setDispatchAwb('');
      setDispatchUrl('');
      fetchAdminData();
      if (selectedOrder?.id === orderId) {
        setSelectedOrder(null);
      }
    } else {
      showToast(res.error || 'Failed to record shipment');
    }
  };

  // Action: Mark Delivered
  const handleMarkDelivered = async (orderId: string) => {
    if (!confirm('Mark this international order as delivered to the customer?')) return;
    const res = await adminActionFetch({ action: 'mark_delivered', orderId });
    if (res.success) {
      showToast('Order status updated to Delivered!');
      fetchAdminData();
      if (selectedOrder?.id === orderId) {
        setSelectedOrder(null);
      }
    } else {
      showToast(res.error || 'Failed to mark delivered');
    }
  };

  // Action: Purge / Delete Test Order
  const handleDeleteOrder = async (orderId: string) => {
    if (!confirm('Are you sure you want to permanently delete this order and all its live session data? This cannot be undone.')) {
      return;
    }
    const res = await adminActionFetch({ action: 'delete_order', orderId });
    if (res.success) {
      showToast('Order purged successfully from PostgreSQL');
      if (selectedOrder?.id === orderId) {
        setSelectedOrder(null);
      }
      fetchAdminData();
    } else {
      showToast(res.error || 'Failed to delete order');
    }
  };

  // Action: KYC Review Decision
  const handleKycDecision = async (workerId: string, decision: 'approve' | 'reject') => {
    setKycModalError('');
    if (decision === 'reject' && !kycRejectReason.trim()) {
      const msg = 'Please provide a reason for rejecting the KYC documents';
      setKycModalError(msg);
      showToast(msg);
      return;
    }

    setKycSubmitting(true);
    const res = await adminActionFetch({
      action: 'kyc',
      workerId,
      decision,
      reason: decision === 'reject' ? kycRejectReason.trim() : undefined,
    });
    setKycSubmitting(false);

    if (res.success) {
      showToast(decision === 'approve' ? 'Shopper KYC approved & activated!' : 'Shopper KYC rejected');
      setKycModalWorker(null);
      setKycRejectReason('');
      setKycModalError('');
      fetchAdminData();
    } else {
      const errMsg = res.error || 'Failed to update KYC status';
      setKycModalError(errMsg);
      showToast(errMsg);
    }
  };

  // Action: Toggle Shopper Status (Active / Suspended)
  const handleToggleWorkerStatus = async (worker: Worker) => {
    const nextStatus = worker.status === 'active' ? 'suspended' : 'active';
    if (!confirm(`Change ${worker.name}'s status to "${nextStatus}"?`)) return;

    const res = await adminActionFetch({
      action: 'toggle_worker_status',
      workerId: worker.id,
      status: nextStatus,
    });

    if (res.success) {
      showToast(`Shopper status changed to ${nextStatus}`);
      fetchAdminData();
    } else {
      showToast(res.error || 'Failed to toggle shopper status');
    }
  };

  // Action: Settle Shopper Payout
  const handleSettlePayout = async () => {
    if (!payoutModalWorker) return;
    setPayoutModalError('');

    const amt = Number(payoutAmount || payoutModalWorker.walletBalance);
    if (!Number.isFinite(amt) || amt <= 0) {
      const msg = 'Please enter a valid payout amount greater than ₹0';
      setPayoutModalError(msg);
      showToast(msg);
      return;
    }
    if (amt > payoutModalWorker.walletBalance) {
      const msg = `Requested amount (₹${amt.toLocaleString('en-IN')}) exceeds unpaid balance (₹${payoutModalWorker.walletBalance.toLocaleString('en-IN')})`;
      setPayoutModalError(msg);
      showToast(msg);
      return;
    }
    if (!payoutUtr.trim()) {
      const msg = 'Please enter the bank transaction reference or UPI UTR number';
      setPayoutModalError(msg);
      showToast(msg);
      return;
    }

    setPayoutSubmitting(true);
    const res = await adminActionFetch({
      action: 'settle_payout',
      workerId: payoutModalWorker.id,
      amount: amt,
      utr: payoutUtr.trim(),
    });

    setPayoutSubmitting(false);
    if (res.success) {
      showToast(`Payout of ₹${amt.toLocaleString('en-IN')} marked settled!`);
      setPayoutModalWorker(null);
      setPayoutAmount('');
      setPayoutUtr('');
      setPayoutModalError('');
      fetchAdminData();
    } else {
      const errMsg = res.error || 'Failed to settle payout';
      setPayoutModalError(errMsg);
      showToast(errMsg);
    }
  };

  // Computed Metrics & Filtered Data
  const unassignedCount = useMemo(() => orders.filter((o) => !o.liveSession?.workerId).length, [orders]);
  const activeInMarketCount = useMemo(
    () => orders.filter((o) => o.status === 'shopping' || o.trackingStage === 'shopping').length,
    [orders]
  );
  const shopPaymentPendingCount = useMemo(
    () => orders.filter((o) => o.items?.some((it) => isShopQrPending(it.shopPaymentStatus))).length,
    [orders]
  );
  const shippedTransitCount = useMemo(
    () => orders.filter((o) => o.trackingStage === 'shipped' || o.status === 'shipped').length,
    [orders]
  );
  const kycPendingCount = useMemo(() => workers.filter((w) => w.kycStatus === 'pending').length, [workers]);
  const payoutsDueCount = useMemo(() => workers.filter((w) => w.walletBalance > 0).length, [workers]);

  // Filtered Orders
  const filteredOrders = useMemo(() => {
    let result = orders;

    if (orderFilter === 'unassigned') {
      result = result.filter((o) => !o.liveSession?.workerId);
    } else if (orderFilter === 'in_market') {
      result = result.filter((o) => o.status === 'shopping' || o.trackingStage === 'shopping');
    } else if (orderFilter === 'shop_payment_due') {
      result = result.filter((o) => o.items?.some((it) => isShopQrPending(it.shopPaymentStatus)));
    } else if (orderFilter === 'shipped') {
      result = result.filter((o) => o.trackingStage === 'shipped' || o.status === 'shipped');
    } else if (orderFilter === 'delivered') {
      result = result.filter((o) => o.trackingStage === 'delivered' || o.status === 'delivered' || o.status === 'completed');
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(q) ||
          o.user.name.toLowerCase().includes(q) ||
          o.user.email.toLowerCase().includes(q) ||
          o.user.phone?.toLowerCase().includes(q) ||
          o.shippingAddress?.city?.toLowerCase().includes(q)
      );
    }

    return result;
  }, [orders, orderFilter, searchQuery]);

  // Filtered Shoppers
  const filteredShoppers = useMemo(() => {
    let result = workers;

    if (shopperFilter === 'kyc_pending') {
      result = result.filter((w) => w.kycStatus === 'pending');
    } else if (shopperFilter === 'active') {
      result = result.filter((w) => w.status === 'active' && w.kycStatus === 'verified');
    } else if (shopperFilter === 'payout_due') {
      result = result.filter((w) => w.walletBalance > 0);
    } else if (shopperFilter === 'suspended') {
      result = result.filter((w) => w.status === 'suspended');
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (w) =>
          w.name.toLowerCase().includes(q) ||
          w.phone.toLowerCase().includes(q) ||
          w.email?.toLowerCase().includes(q) ||
          w.payoutUpi?.toLowerCase().includes(q)
      );
    }

    return result;
  }, [workers, shopperFilter, searchQuery]);

  // LOGIN SCREEN (Clean & Secure)
  if (!adminUser) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#071F48', padding: 20 }}>
        <div style={{ width: '100%', maxWidth: 420, background: '#fff', borderRadius: 16, padding: '36px 32px', boxShadow: '0 20px 40px rgba(0,0,0,0.3)' }}>
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <img
              src="/admin-logo.png"
              alt="Visasra"
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                if (!target.src.includes('icon.png')) target.src = '/icon.png';
              }}
              style={{ width: 140, height: 'auto', marginBottom: 12, objectFit: 'contain' }}
            />
            <h1 style={{ fontFamily: 'var(--font-bodoni, Georgia, serif)', fontSize: 26, margin: '0 0 6px', color: '#092B55' }}>
              Visasra Cockpit
            </h1>
            <p style={{ margin: 0, fontSize: 13, color: '#4C6180' }}>Authorized Operations &amp; Ground Force Management</p>
          </div>

          <div style={{ display: 'flex', background: '#E3ECF7', padding: 4, borderRadius: 10, marginBottom: 20 }}>
            <button
              type="button"
              onClick={() => setAuthMethod('password')}
              style={{
                flex: 1,
                border: 'none',
                padding: '8px 12px',
                borderRadius: 8,
                fontWeight: 700,
                fontSize: 12.5,
                background: authMethod === 'password' ? '#1B5AA6' : 'none',
                color: authMethod === 'password' ? '#fff' : '#4C6180',
                cursor: 'pointer',
              }}
            >
              Password
            </button>
            <button
              type="button"
              onClick={() => setAuthMethod('otp')}
              style={{
                flex: 1,
                border: 'none',
                padding: '8px 12px',
                borderRadius: 8,
                fontWeight: 700,
                fontSize: 12.5,
                background: authMethod === 'otp' ? '#1B5AA6' : 'none',
                color: authMethod === 'otp' ? '#fff' : '#4C6180',
                cursor: 'pointer',
              }}
            >
              Email OTP
            </button>
          </div>

          <form onSubmit={handleAdminLogin}>
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#092B55', marginBottom: 6 }}>
                Admin Email Address
              </label>
              <input
                type="email"
                required
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="admin@visasra.com"
                style={{ width: '100%', padding: '10px 14px', border: '1px solid #CBDBEE', borderRadius: 8, fontSize: 14 }}
              />
            </div>

            {authMethod === 'password' ? (
              <div style={{ marginBottom: 24 }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#092B55', marginBottom: 6 }}>
                  Master Password
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showAdminPassword ? 'text' : 'password'}
                    required
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="••••••••••••"
                    style={{ width: '100%', padding: '10px 42px 10px 14px', border: '1px solid #CBDBEE', borderRadius: 8, fontSize: 14 }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPassword(!showAdminPassword)}
                    aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                    style={{
                      position: 'absolute',
                      right: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: '#64748B',
                      cursor: 'pointer',
                      padding: 4,
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    {showAdminPassword ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" /><line x1="1" y1="1" x2="23" y2="23" /></svg>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ marginBottom: 24 }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#092B55', marginBottom: 6 }}>
                  One-Time Code (OTP)
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="text"
                    required
                    value={adminOtp}
                    onChange={(e) => setAdminOtp(e.target.value)}
                    placeholder="6-digit code"
                    style={{ flex: 1, padding: '10px 14px', border: '1px solid #CBDBEE', borderRadius: 8, fontSize: 14 }}
                  />
                  <button
                    type="button"
                    onClick={handleSendAdminOtp}
                    disabled={adminLoading}
                    style={{
                      background: '#123A69',
                      color: '#fff',
                      border: 'none',
                      borderRadius: 8,
                      padding: '0 14px',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {adminOtpSent ? 'Resend' : 'Send'}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={adminLoading}
              style={{
                width: '100%',
                padding: '12px',
                background: '#1B5AA6',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                fontWeight: 700,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              {adminLoading ? 'Authenticating...' : 'Sign In to Cockpit'}
            </button>
          </form>

          {toastMsg && (
            <div style={{ marginTop: 16, padding: '8px 12px', background: '#FEE2E2', color: '#B91C1C', borderRadius: 8, fontSize: 12, textAlign: 'center' }}>
              {toastMsg}
            </div>
          )}
        </div>
      </div>
    );
  }

  // MAIN COCKPIT VIEW
  return (
    <div className="shell">
      {/* Toast Notification */}
      {toastMsg && (
        <div
          style={{
            position: 'fixed',
            top: 20,
            right: 20,
            zIndex: 99999,
            background: '#092B55',
            color: '#fff',
            padding: '12px 20px',
            borderRadius: 10,
            boxShadow: '0 10px 30px rgba(0,0,0,0.3)',
            fontWeight: 700,
            fontSize: 13.5,
            border: '1px solid rgba(255,255,255,0.2)',
          }}
        >
          {toastMsg}
        </div>
      )}

      {/* DESKTOP SIDEBAR: LEAN 2-HUB ARCHITECTURE */}
      <aside className="side">
        <div className="brand">
          <img
            src="/icon.png"
            alt="Visasra"
            onError={(e) => {
              const target = e.target as HTMLImageElement;
              if (!target.src.includes('admin-logo.png')) target.src = '/admin-logo.png';
            }}
            style={{ width: 40, height: 40, objectFit: 'contain', flexShrink: 0 }}
          />
          <div>
            Visasra
            <small>OPERATIONS COCKPIT</small>
          </div>
        </div>

        <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {/* HUB 1: ORDERS & FULFILLMENT */}
          <button
            className={`nv ${activeTab === 'orders' ? 'on' : ''}`}
            onClick={() => {
              setActiveTab('orders');
              setSearchQuery('');
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
              <line x1="3" y1="6" x2="21" y2="6" />
              <path d="M16 10a4 4 0 0 1-8 0" />
            </svg>
            <span>Orders &amp; Fulfillment</span>
            {unassignedCount > 0 && (
              <b style={{ background: '#EF4444', color: '#fff', borderRadius: 999, padding: '2px 7px', fontSize: 11, marginLeft: 'auto' }}>
                {unassignedCount}
              </b>
            )}
          </button>

          {/* HUB 2: CUSTOMISATION & GO TO SHOP */}
          <button
            className={`nv ${activeTab === 'custom_orders' ? 'on' : ''}`}
            onClick={() => {
              setActiveTab('custom_orders');
              setSearchQuery('');
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3l1.9 4.5L18.5 9l-4.6 1.5L12 15l-1.9-4.5L5.5 9l4.6-1.5L12 3z" />
              <path d="M5 19l2-2" />
              <path d="M19 19l-2-2" />
            </svg>
            <span>Custom &amp; Go-To-Shop</span>
            {customOrders.filter((c) => c.status === 'quote_requested' || c.status === 'changes_requested').length > 0 && (
              <b style={{ background: '#1B5AA6', color: '#fff', borderRadius: 999, padding: '2px 7px', fontSize: 11, marginLeft: 'auto' }}>
                {customOrders.filter((c) => c.status === 'quote_requested' || c.status === 'changes_requested').length}
              </b>
            )}
          </button>

          {/* HUB 3: GROUND SHOPPERS & PAYOUTS */}
          <button
            className={`nv ${activeTab === 'shoppers' ? 'on' : ''}`}
            onClick={() => {
              setActiveTab('shoppers');
              setSearchQuery('');
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
            <span>Shoppers &amp; Payouts</span>
            {(kycPendingCount > 0 || payoutsDueCount > 0) && (
              <b style={{ background: '#F59E0B', color: '#092B55', borderRadius: 999, padding: '2px 7px', fontSize: 11, marginLeft: 'auto' }}>
                {kycPendingCount + payoutsDueCount}
              </b>
            )}
          </button>
        </div>

        {/* BOTTOM ADMIN CARD */}
        <div style={{ marginTop: 'auto', background: 'rgba(255,255,255,0.06)', borderRadius: 12, padding: '14px', border: '1px solid rgba(255,255,255,0.1)' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {adminUser.name}
          </div>
          <div style={{ fontSize: 11, color: '#8FC0FF', marginBottom: 10 }}>{adminUser.email}</div>
          <button
            onClick={handleLogout}
            style={{
              width: '100%',
              padding: '6px 10px',
              background: 'rgba(239,68,68,0.2)',
              border: '1px solid rgba(239,68,68,0.4)',
              borderRadius: 6,
              color: '#FCA5A5',
              fontSize: 11.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Sign Out
          </button>
        </div>
      </aside>

      {/* MAIN COCKPIT WORKSPACE */}
      <main className="main" style={{ padding: '24px 32px' }}>
        {/* TOP BAR */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginBottom: 20, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#1B5AA6', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Visasra Operations Hub &bull;{' '}
              {activeTab === 'orders'
                ? 'Fulfillment Pipeline'
                : activeTab === 'custom_orders'
                  ? 'Customisation & Go To Shop'
                  : 'Ground Shoppers Fleet'}
            </div>
            <h1 style={{ fontFamily: 'var(--font-bodoni, Georgia, serif)', fontSize: 26, margin: '2px 0 0', color: '#092B55' }}>
              {activeTab === 'orders'
                ? 'Live Orders & International Fulfillment'
                : activeTab === 'custom_orders'
                  ? 'Custom Requests, PDF Quotations & Fulfillment'
                  : 'Ground Shoppers, KYC & Payouts'}
            </h1>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {/* Live Search */}
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === 'orders'
                  ? 'Search by Order #, customer, city...'
                  : activeTab === 'custom_orders'
                    ? 'Search #CO..., product, store, city...'
                    : 'Search by shopper name, phone, UPI...'
              }
              style={{
                width: 280,
                padding: '9px 14px',
                borderRadius: 8,
                border: '1px solid #CBDBEE',
                fontSize: 13,
                background: '#fff',
              }}
            />

            {/* Sync Database Button */}
            <button
              onClick={fetchAdminData}
              disabled={loading}
              className="btn o"
              style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, padding: '9px 14px' }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
              </svg>
              <span>{loading ? 'Syncing...' : 'Sync Database'}</span>
            </button>
          </div>
        </div>

        {/* ========================================================= */}
        {/* TAB 1: ORDERS & FULFILLMENT                                */}
        {/* ========================================================= */}
        {activeTab === 'orders' && (
          <>
            {/* KPI STATS ROW */}
            <div className="grid g4" style={{ marginBottom: 20 }}>
              <div className="kpi" style={{ ['--c' as string]: '#1B5AA6' }}>
                <div className="l">Total Active Bookings</div>
                <div className="v">{orders.length}</div>
                <div className="s">All confirmed customer orders</div>
              </div>

              <div className="kpi" style={{ ['--c' as string]: unassignedCount > 0 ? '#B3261E' : '#2F7D4A' }}>
                <div className="l">Needs Ground Shopper</div>
                <div className="v">{unassignedCount}</div>
                <div className="s">{unassignedCount > 0 ? 'Immediate assignment needed' : 'All slots assigned'}</div>
              </div>

              <div className="kpi" style={{ ['--c' as string]: '#E07B00' }}>
                <div className="l">Active in Market</div>
                <div className="v">{activeInMarketCount}</div>
                <div className="s">{shopPaymentPendingCount > 0 ? `${shopPaymentPendingCount} store payment(s) due` : 'Live shopping ongoing'}</div>
              </div>

              <div className="kpi" style={{ ['--c' as string]: '#123A69' }}>
                <div className="l">International Transit</div>
                <div className="v">{shippedTransitCount}</div>
                <div className="s">Courier AWB active</div>
              </div>
            </div>

            {/* FILTER PILLS */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 16, overflowX: 'auto', paddingBottom: 4 }}>
              {[
                { id: 'all', label: `All Orders (${orders.length})` },
                { id: 'unassigned', label: `Needs Shopper (${unassignedCount})` },
                { id: 'in_market', label: `In Market (${activeInMarketCount})` },
                { id: 'shop_payment_due', label: `Store Payment Due (${shopPaymentPendingCount})` },
                { id: 'shipped', label: `In Transit (${shippedTransitCount})` },
                { id: 'delivered', label: 'Delivered' },
              ].map((pill) => (
                <button
                  key={pill.id}
                  onClick={() => setOrderFilter(pill.id as typeof orderFilter)}
                  style={{
                    border: 'none',
                    padding: '8px 14px',
                    borderRadius: 20,
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: 'pointer',
                    background: orderFilter === pill.id ? '#123A69' : '#fff',
                    color: orderFilter === pill.id ? '#fff' : '#4C6180',
                    boxShadow: orderFilter === pill.id ? '0 4px 12px rgba(18,58,105,0.2)' : 'none',
                    borderWidth: 1,
                    borderStyle: 'solid',
                    borderColor: orderFilter === pill.id ? '#123A69' : '#CBDBEE',
                  }}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {/* ORDERS TABLE */}
            <div className="card" style={{ overflowX: 'auto' }}>
              <table className="t">
                <thead>
                  <tr>
                    <th>Order &amp; Slot</th>
                    <th>Customer &amp; Destination</th>
                    <th>Items &amp; Amount</th>
                    <th>Assigned Shopper</th>
                    <th>Fulfillment Stage</th>
                    <th>Store Clearance</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.map((o) => {
                    const isUnassigned = !o.liveSession?.workerId;
                    const pendingQrItems = (o.items || []).filter((it) => isShopQrPending(it.shopPaymentStatus));
                    const paidQrItems = (o.items || []).filter((it) => it.shopPaymentStatus === 'paid');
                    const hasPendingShopPayment = pendingQrItems.length > 0;
                    const isPiiRevealed = revealedCustomerPiiOrderIds[o.id];

                    return (
                      <tr key={o.id} style={{ background: hasPendingShopPayment ? '#FFFBEB' : isUnassigned ? '#FEF2F2' : 'transparent' }}>
                        {/* Order & Slot */}
                        <td>
                          <div style={{ fontWeight: 800, color: '#092B55', fontSize: 13.5 }}>#{o.orderNumber}</div>
                          <div style={{ fontSize: 12, color: '#4C6180' }}>
                            {o.slotDate} &bull; {o.slotWindow}
                          </div>
                          <div style={{ fontSize: 11, color: '#1B5AA6', fontWeight: 600 }}>{o.shippingAddress?.city || 'Local Hub'}</div>
                        </td>

                        {/* Customer */}
                        <td>
                          <div style={{ fontWeight: 700, color: '#092B55' }}>
                            {o.user.name}{' '}
                            <button
                              onClick={() => toggleRevealPii(o.id)}
                              title={isPiiRevealed ? 'Hide PII' : 'Reveal customer details'}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 10.5, fontWeight: 700, color: '#1B5AA6', padding: '0 4px' }}
                            >
                              {isPiiRevealed ? '[Hide]' : '[Reveal]'}
                            </button>
                          </div>
                          <div style={{ fontSize: 11.5, color: '#4C6180' }}>
                            {isPiiRevealed ? o.user.email : maskEmail(o.user.email)}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#4C6180' }}>
                            {isPiiRevealed ? o.user.phone || '—' : maskPhone(o.user.phone)}
                          </div>
                          <div style={{ fontSize: 11, fontWeight: 700, color: '#2F7D4A', marginTop: 2 }}>
                            To: {o.shippingAddress?.country || 'International'}
                          </div>
                        </td>

                        {/* Items & Basket */}
                        <td>
                          <div style={{ fontWeight: 700, color: '#092B55' }}>
                            {o.items && o.items.length > 0
                              ? getOrderBudgetRange(o.items).formatted
                              : `₹${o.totalAmount.toLocaleString('en-IN')}`}
                          </div>
                          <div style={{ fontSize: 12, color: '#4C6180' }}>{o.items.length} item(s) requested</div>
                          <div style={{ fontSize: 11, color: '#8B9CB5', maxWidth: 180, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {o.items.map((i) => i.name).join(', ')}
                          </div>
                        </td>

                        {/* Assigned Shopper */}
                        <td>
                          {o.liveSession?.worker ? (
                            <div>
                              <div style={{ fontWeight: 700, color: '#092B55' }}>{o.liveSession.worker.name}</div>
                              <div style={{ fontSize: 11.5, color: '#4C6180' }}>{o.liveSession.worker.phone}</div>
                              <button
                                onClick={() => handleUnassign(o.slotKey)}
                                style={{ background: 'none', border: 'none', color: '#B3261E', fontSize: 11, cursor: 'pointer', padding: 0 }}
                              >
                                &times; Unassign
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => {
                                setAssignModalOrder(o);
                                setSelectedShopperIdForAssign('');
                              }}
                              style={{
                                background: '#B3261E',
                                color: '#fff',
                                border: 'none',
                                borderRadius: 6,
                                padding: '5px 10px',
                                fontSize: 11.5,
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              + Assign Shopper
                            </button>
                          )}
                        </td>

                        {/* Fulfillment Stage */}
                        <td>
                          <span
                            className="pill"
                            style={{
                              background:
                                o.trackingStage === 'delivered'
                                  ? '#DCFCE7'
                                  : o.trackingStage === 'shipped'
                                    ? '#DBEAFE'
                                    : o.status === 'shopping'
                                      ? '#FEF3C7'
                                      : '#E0E7FF',
                              color:
                                o.trackingStage === 'delivered'
                                  ? '#166534'
                                  : o.trackingStage === 'shipped'
                                    ? '#1E40AF'
                                    : o.status === 'shopping'
                                      ? '#92400E'
                                      : '#3730A3',
                              fontWeight: 700,
                              fontSize: 11.5,
                            }}
                          >
                            {o.trackingStage === 'delivered'
                              ? 'Delivered'
                              : o.trackingStage === 'shipped'
                                ? 'Dispatched'
                                : o.status === 'shopping'
                                  ? 'In Market'
                                  : 'Slot Confirmed'}
                          </span>
                          {o.trackingNumber && (
                            <div style={{ fontSize: 11, color: '#1B5AA6', fontWeight: 600, marginTop: 4 }}>
                              AWB: {o.trackingNumber}
                            </div>
                          )}
                          {o.shippingPaymentStatus === 'requested' && (
                            <div style={{ fontSize: 11, color: '#B45309', fontWeight: 700, marginTop: 3 }}>
                              Shipping Bill: ₹{((o.shippingFee || 0) + (o.customsFee || 0)).toLocaleString('en-IN')} Due
                            </div>
                          )}
                          {o.shippingPaymentStatus === 'paid' && (
                            <div style={{ fontSize: 11, color: '#15803D', fontWeight: 700, marginTop: 3 }}>
                              ✓ Shipping Paid{o.parcelWeightKg ? ` (${o.parcelWeightKg} kg)` : ''}
                            </div>
                          )}
                        </td>

                        {/* Store Clearance */}
                        <td>
                          {hasPendingShopPayment ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              {pendingQrItems[0]?.shopPaymentQr && (
                                <img
                                  src={pendingQrItems[0].shopPaymentQr}
                                  alt="Store QR"
                                  onClick={() => setZoomImg(pendingQrItems[0].shopPaymentQr || null)}
                                  style={{ width: 34, height: 34, objectFit: 'contain', background: '#fff', border: '1px solid #F59E0B', borderRadius: 6, cursor: 'zoom-in', padding: 2 }}
                                />
                              )}
                              <div>
                                <div style={{ fontSize: 11.5, fontWeight: 800, color: '#92400E', marginBottom: 3 }}>
                                  ₹{pendingQrItems.reduce((s, it) => s + (it.shopPaymentAmount || it.approvedAmount || (it.estMin || 0) * (it.qty || 1)), 0).toLocaleString('en-IN')} Due ({pendingQrItems.length})
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setSelectedOrder(o)}
                                  style={{
                                    background: '#F59E0B',
                                    color: '#092B55',
                                    border: 'none',
                                    borderRadius: 6,
                                    padding: '4px 8px',
                                    fontSize: 11,
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                  }}
                                >
                                  Pay / Approve QR
                                </button>
                              </div>
                            </div>
                          ) : paidQrItems.length > 0 ? (
                            <span style={{ fontSize: 11.5, fontWeight: 700, color: '#15803D', background: '#DCFCE7', padding: '3px 8px', borderRadius: 999 }}>
                              ✓ Paid (₹{paidQrItems.reduce((s, it) => s + (it.shopPaymentAmount || it.approvedAmount || (it.estMin || 0) * (it.qty || 1)), 0).toLocaleString('en-IN')})
                            </span>
                          ) : (
                            <span style={{ fontSize: 11.5, color: '#8B9CB5' }}>Awaiting QR</span>
                          )}
                        </td>

                        {/* Actions */}
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <button
                              type="button"
                              onClick={() => setSelectedOrder(o)}
                              className="btn"
                              style={{ padding: '7px 14px', fontSize: 12, fontWeight: 700, borderRadius: 8 }}
                            >
                              Open Order →
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteOrder(o.id)}
                              title="Delete order"
                              aria-label="Delete order"
                              style={{
                                background: '#FFFFFF',
                                border: '1px solid #E2E8F0',
                                borderRadius: 8,
                                padding: '7px 9px',
                                color: '#94A3B8',
                                cursor: 'pointer',
                                fontSize: 12,
                                fontWeight: 700,
                              }}
                            >
                              ✕
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                  {filteredOrders.length === 0 && (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: '#8B9CB5' }}>
                        No orders match the selected criteria.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* ========================================================= */}
        {/* TAB 2: CUSTOMISATION & GO-TO-SHOP QUOTATIONS              */}
        {/* ========================================================= */}
        {activeTab === 'custom_orders' && (
          <AdminCustomOrdersTab
            customOrders={customOrders}
            searchQuery={searchQuery}
            onRefresh={() => fetchAdminData(true, true)}
            onShowToast={showToast}
            onZoomImage={(url) => setZoomImg(url)}
          />
        )}

        {/* ========================================================= */}
        {/* TAB 3: GROUND SHOPPERS & PAYOUTS                           */}
        {/* ========================================================= */}
        {activeTab === 'shoppers' && (
          <>
            {/* KPI STATS ROW */}
            <div className="grid g4" style={{ marginBottom: 20 }}>
              <div className="kpi" style={{ ['--c' as string]: '#1B5AA6' }}>
                <div className="l">Total Registered Shoppers</div>
                <div className="v">{workers.length}</div>
                <div className="s">Ground personal shoppers</div>
              </div>

              <div className="kpi" style={{ ['--c' as string]: kycPendingCount > 0 ? '#B3261E' : '#2F7D4A' }}>
                <div className="l">KYC Pending Review</div>
                <div className="v">{kycPendingCount}</div>
                <div className="s">{kycPendingCount > 0 ? 'Identity documents awaiting approval' : 'All documents verified'}</div>
              </div>

              <div className="kpi" style={{ ['--c' as string]: '#2F7D4A' }}>
                <div className="l">Active Verified Fleet</div>
                <div className="v">{workers.filter((w) => w.status === 'active' && w.kycStatus === 'verified').length}</div>
                <div className="s">Ready to accept shopping slots</div>
              </div>

              <div className="kpi" style={{ ['--c' as string]: '#E07B00' }}>
                <div className="l">Shopper Payouts Due</div>
                <div className="v">
                  ₹{workers.reduce((acc, w) => acc + w.walletBalance, 0).toLocaleString('en-IN')}
                </div>
                <div className="s">{payoutsDueCount} shopper(s) with unpaid balance</div>
              </div>
            </div>

            {/* FILTER PILLS */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 16, overflowX: 'auto', paddingBottom: 4 }}>
              {[
                { id: 'all', label: `All Shoppers (${workers.length})` },
                { id: 'kyc_pending', label: `KYC Pending (${kycPendingCount})` },
                { id: 'active', label: 'Active Fleet' },
                { id: 'payout_due', label: `Payouts Due (${payoutsDueCount})` },
                { id: 'suspended', label: 'Suspended' },
              ].map((pill) => (
                <button
                  key={pill.id}
                  onClick={() => setShopperFilter(pill.id as typeof shopperFilter)}
                  style={{
                    border: 'none',
                    padding: '8px 14px',
                    borderRadius: 20,
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: 'pointer',
                    background: shopperFilter === pill.id ? '#123A69' : '#fff',
                    color: shopperFilter === pill.id ? '#fff' : '#4C6180',
                    boxShadow: shopperFilter === pill.id ? '0 4px 12px rgba(18,58,105,0.2)' : 'none',
                    borderWidth: 1,
                    borderStyle: 'solid',
                    borderColor: shopperFilter === pill.id ? '#123A69' : '#CBDBEE',
                  }}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {/* SHOPPERS TABLE */}
            <div className="card" style={{ overflowX: 'auto' }}>
              <table className="t">
                <thead>
                  <tr>
                    <th>Shopper Profile</th>
                    <th>KYC Verification</th>
                    <th>Performance</th>
                    <th>Account Status</th>
                    <th>Unpaid Earnings</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredShoppers.map((w) => {
                    const isKycPending = w.kycStatus === 'pending';
                    const isKycVerified = w.kycStatus === 'verified';
                    const hasEarnings = w.walletBalance > 0;

                    return (
                      <tr key={w.id} style={{ background: isKycPending ? '#FFFBEB' : 'transparent' }}>
                        {/* Profile */}
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <div
                              style={{
                                width: 38,
                                height: 38,
                                borderRadius: '50%',
                                background: '#E3ECF7',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: 800,
                                color: '#1B5AA6',
                                overflow: 'hidden',
                              }}
                            >
                              {w.photo ? <img src={w.photo} alt={w.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : w.name.slice(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <div style={{ fontWeight: 700, color: '#092B55' }}>{w.name}</div>
                              <div style={{ fontSize: 11.5, color: '#4C6180' }}>{w.phone}</div>
                              {w.email && <div style={{ fontSize: 11, color: '#8B9CB5' }}>{w.email}</div>}
                              {typeof w.currentLat === 'number' && typeof w.currentLng === 'number' ? (
                                <a
                                  href={`https://maps.google.com/?q=${w.currentLat},${w.currentLng}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    fontSize: 11,
                                    fontWeight: 700,
                                    color: '#0284C7',
                                    textDecoration: 'none',
                                    marginTop: 4,
                                  }}
                                >
                                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#16A34A', display: 'inline-block' }} />
                                  GPS: {w.currentLat.toFixed(4)}, {w.currentLng.toFixed(4)} &rarr;
                                </a>
                              ) : null}
                            </div>
                          </div>
                        </td>

                        {/* KYC Status */}
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span
                              className="pill"
                              style={{
                                background: isKycVerified
                                  ? '#DCFCE7'
                                  : isKycPending
                                    ? '#FEF3C7'
                                    : w.kycStatus === 'rejected'
                                      ? '#FEE2E2'
                                      : '#F1F5F9',
                                color: isKycVerified
                                  ? '#166534'
                                  : isKycPending
                                    ? '#92400E'
                                    : w.kycStatus === 'rejected'
                                      ? '#B91C1C'
                                      : '#475569',
                                fontWeight: 700,
                                fontSize: 11.5,
                              }}
                            >
                              {isKycVerified
                                ? 'Verified'
                                : isKycPending
                                  ? 'Review Pending'
                                  : w.kycStatus === 'rejected'
                                    ? 'Rejected'
                                    : 'Incomplete'}
                            </span>
                          </div>
                          {w.kycStatus === 'rejected' && w.kycReason && (
                            <div style={{ fontSize: 11, color: '#B91C1C', fontWeight: 600, marginTop: 4, maxWidth: 220, lineHeight: 1.35 }}>
                              Note: {w.kycReason}
                            </div>
                          )}
                          {w.aadhaarNumber && <div style={{ fontSize: 11, color: '#4C6180', marginTop: 3 }}>Aadhaar: {w.aadhaarNumber}</div>}
                          {w.panNumber && <div style={{ fontSize: 11, color: '#4C6180' }}>PAN: {w.panNumber}</div>}
                        </td>

                        {/* Performance */}
                        <td>
                          <div style={{ fontWeight: 700, color: '#092B55' }}>
                            {w.ordersDone > 0 && w.rating > 0 ? `Rating: ${w.rating.toFixed(1)} / 5.0` : 'New Shopper (Unrated)'}
                          </div>
                          <div style={{ fontSize: 12, color: '#4C6180' }}>{w.ordersDone} completed trip(s)</div>
                        </td>

                        {/* Account Status */}
                        <td>
                          <button
                            onClick={() => handleToggleWorkerStatus(w)}
                            style={{
                              border: 'none',
                              borderRadius: 20,
                              padding: '4px 10px',
                              fontSize: 11.5,
                              fontWeight: 700,
                              cursor: 'pointer',
                              background: w.status === 'active' ? '#DCFCE7' : '#FEE2E2',
                              color: w.status === 'active' ? '#166534' : '#B91C1C',
                            }}
                          >
                            {w.status === 'active' ? 'Active' : 'Suspended'} &bull; Toggle
                          </button>
                        </td>

                        {/* Unpaid Earnings & Payout */}
                        <td>
                          <div style={{ fontWeight: 800, color: hasEarnings ? '#B45309' : '#092B55', fontSize: 13.5 }}>
                            ₹{w.walletBalance.toLocaleString('en-IN')}
                          </div>
                          {w.payoutUpi && <div style={{ fontSize: 11, color: '#1B5AA6', fontWeight: 600 }}>UPI: {w.payoutUpi}</div>}
                          {w.bankAccountNumber && (
                            <div style={{ fontSize: 11, color: '#4C6180' }}>
                              A/C: {w.bankAccountNumber} ({w.bankIfscCode || 'IFSC'})
                            </div>
                          )}
                        </td>

                        {/* Actions */}
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <button
                              type="button"
                              onClick={() => openKycModal(w)}
                              className="btn o"
                              style={{ padding: '6px 10px', fontSize: 11.5 }}
                            >
                              {w.kycStatus === 'rejected' ? 'Review / Edit Note' : 'Verify KYC'}
                            </button>

                            {hasEarnings && (
                              <button
                                type="button"
                                onClick={() => openPayoutModal(w)}
                                className="btn"
                                style={{ background: '#2F7D4A', borderColor: '#2F7D4A', padding: '6px 10px', fontSize: 11.5 }}
                              >
                                Settle Payout
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                  {filteredShoppers.length === 0 && (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '36px', color: '#8B9CB5' }}>
                        No shoppers match the selected criteria.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>

      {/* ========================================================= */}
      {/* FULL-PAGE ORDER INSPECTION & FULFILLMENT WORKSPACE        */}
      {/* ========================================================= */}
      {selectedOrder && (() => {
        const fullWorkerRecord = selectedOrder.liveSession?.worker?.id
          ? workers.find((w) => w.id === selectedOrder.liveSession?.worker?.id)
          : undefined;
        const assignedShopperName = fullWorkerRecord?.name || selectedOrder.liveSession?.worker?.name || 'Personal Shopper';
        const assignedShopperPhone = fullWorkerRecord?.phone || selectedOrder.liveSession?.worker?.phone || '';
        const assignedShopperRating = fullWorkerRecord?.rating ?? selectedOrder.liveSession?.worker?.rating ?? 0;
        const assignedShopperUpi = fullWorkerRecord?.payoutUpi || selectedOrder.liveSession?.worker?.payoutUpi || '';
        const assignedShopperWallet = fullWorkerRecord?.walletBalance ?? selectedOrder.liveSession?.worker?.walletBalance ?? 0;
        const assignedShopperBankName = fullWorkerRecord?.bankName || selectedOrder.liveSession?.worker?.bankName;
        const assignedShopperBankAc = fullWorkerRecord?.bankAccountNumber || selectedOrder.liveSession?.worker?.bankAccountNumber;
        const assignedShopperIfsc = fullWorkerRecord?.bankIfscCode || selectedOrder.liveSession?.worker?.bankIfscCode;

        const isLiveStage = ['heading_to_store', 'shopping', 'purchased', 'packed'].includes(selectedOrder.liveSession?.stage || '');
        const lat = liveTrackerCoords?.lat ?? selectedOrder.liveSession?.workerLat ?? (isLiveStage ? selectedOrder.liveSession?.worker?.currentLat : null);
        const lng = liveTrackerCoords?.lng ?? selectedOrder.liveSession?.workerLng ?? (isLiveStage ? selectedOrder.liveSession?.worker?.currentLng : null);
        const hasGps = typeof lat === 'number' && typeof lng === 'number' && !isNaN(lat) && !isNaN(lng);
        const storeName = liveTrackerCoords?.storeName || selectedOrder.liveSession?.storeName;
        const storeLat = liveTrackerCoords?.storeLat ?? selectedOrder.liveSession?.storeLat;
        const storeLng = liveTrackerCoords?.storeLng ?? selectedOrder.liveSession?.storeLng;

        const markers: MapMarker[] = [];
        if (hasGps) {
          markers.push({
            id: 'worker',
            lat,
            lng,
            title: `${assignedShopperName} (Shopper)`,
            description: 'Live location moving on road (>20m updates)',
            color: 'blue',
            openPopup: true,
          });
        }
        if (typeof storeLat === 'number' && typeof storeLng === 'number' && !isNaN(storeLat) && !isNaN(storeLng)) {
          markers.push({
            id: 'store',
            lat: storeLat,
            lng: storeLng,
            title: storeName || 'Target Store',
            description: selectedOrder.liveSession?.storeAddress || 'Sourcing destination',
            color: 'green',
          });
        }

        return (
          <div className="admin-order-fullpage">
            {/* Full-Page Top Sticky Bar */}
            <div className="admin-order-topbar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="btn o"
                  style={{ padding: '8px 14px', fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  &larr; Back to Orders
                </button>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <h2 style={{ fontFamily: 'var(--font-bodoni, Georgia, serif)', fontSize: 23, margin: 0, color: '#092B55' }}>
                      Order #{selectedOrder.orderNumber}
                    </h2>
                    <span className="pill" style={{ fontSize: 11.5, textTransform: 'capitalize' }}>
                      {(selectedOrder.liveSession?.stage || selectedOrder.trackingStage || selectedOrder.status).replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: '#4C6180', marginTop: 2 }}>
                    Slot: {selectedOrder.slotDate} ({selectedOrder.slotWindow}) &bull; Destination: {selectedOrder.shippingAddress?.city || 'Not specified'} &bull; Est. Total: ₹{selectedOrder.totalAmount.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => handleDeleteOrder(selectedOrder.id)}
                  style={{
                    background: '#FEE2E2',
                    border: '1px solid #FCA5A5',
                    color: '#B91C1C',
                    borderRadius: 8,
                    padding: '8px 12px',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Delete Order
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  aria-label="Close Order Workspace"
                  style={{ background: '#E3ECF7', border: 'none', borderRadius: '50%', width: 34, height: 34, cursor: 'pointer', fontSize: 18, fontWeight: 700, color: '#092B55' }}
                >
                  &times;
                </button>
              </div>
            </div>

            {/* Full-Page 2-Column Workspace */}
            <div className="admin-order-body">
              <div className="admin-order-grid">
                {/* LEFT COLUMN: CUSTOMER + ASSIGNED SHOPPER & WORKER UPI QR + LIVE GPS */}
                <div className="admin-order-col">
                  {/* Customer & Delivery Destination */}
                  <div className="admin-order-card">
                    <div style={{ fontSize: 12, fontWeight: 800, color: '#123A69', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Customer &amp; Delivery Destination
                    </div>
                    <div style={{ fontWeight: 800, fontSize: 15, color: '#092B55' }}>{selectedOrder.user.name}</div>
                    <div style={{ fontSize: 12.5, color: '#4C6180', marginTop: 2 }}>
                      Email: {selectedOrder.user.email} &bull; Phone: {selectedOrder.user.phone || '—'}
                    </div>
                    {selectedOrder.shippingAddress && (
                      <div style={{ fontSize: 12.5, color: '#1E293B', marginTop: 10, padding: '10px 12px', background: '#F8FAFC', borderRadius: 10, border: '1px solid #E2E8F0', lineHeight: 1.5 }}>
                        {selectedOrder.shippingAddress.line1}
                        {selectedOrder.shippingAddress.line2 && `, ${selectedOrder.shippingAddress.line2}`}
                        <br />
                        {selectedOrder.shippingAddress.city}, {selectedOrder.shippingAddress.region} {selectedOrder.shippingAddress.zip}
                        <br />
                        <b>Country: {selectedOrder.shippingAddress.country}</b>
                      </div>
                    )}
                    {selectedOrder.customerNotes && (
                      <div style={{ fontSize: 12, color: '#92400E', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 8, padding: '8px 12px', marginTop: 10 }}>
                        <b>Customer Note:</b> {selectedOrder.customerNotes}
                      </div>
                    )}
                  </div>

                  {/* Assigned Ground Shopper & Worker Payout UPI QR */}
                  <div className="admin-order-card" style={{ background: '#F8FBFF', borderColor: '#BAE6FD' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                      <span style={{ fontSize: 12, fontWeight: 800, color: '#0369A1', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        Assigned Ground Shopper &amp; Payout UPI QR
                      </span>
                      {selectedOrder.liveSession?.stage && (
                        <span
                          style={{
                            background: '#E0F2FE',
                            color: '#0369A1',
                            padding: '4px 10px',
                            borderRadius: 999,
                            fontSize: 11,
                            fontWeight: 700,
                            textTransform: 'capitalize',
                          }}
                        >
                          {selectedOrder.liveSession.stage.replace(/_/g, ' ')}
                        </span>
                      )}
                    </div>

                    {selectedOrder.liveSession?.worker ? (
                      <>
                        {(() => {
                          const dateStr = selectedOrder.slotDate && /^\d{4}-\d{2}-\d{2}$/.test(selectedOrder.slotDate)
                            ? selectedOrder.slotDate
                            : selectedOrder.slotKey?.split('|')[0];
                          const m = (selectedOrder.slotLabel || '').match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
                          let lateCheckInMins = 0;
                          if (dateStr && m && !selectedOrder.liveSession?.onlineStartedAt) {
                            let hr = parseInt(m[1], 10);
                            const min = parseInt(m[2] || '0', 10);
                            if (m[3].toUpperCase() === 'PM' && hr < 12) hr += 12;
                            if (m[3].toUpperCase() === 'AM' && hr === 12) hr = 0;
                            const pad = (n: number) => String(n).padStart(2, '0');
                            const startDt = new Date(`${dateStr}T${pad(hr)}:${pad(min)}:00+05:30`);
                            if (!Number.isNaN(startDt.getTime())) {
                              const diff = Date.now() - startDt.getTime();
                              if (diff >= 60 * 60000) {
                                lateCheckInMins = Math.floor(diff / 60000);
                              }
                            }
                          }
                          if (lateCheckInMins < 60) return null;
                          const isExpired = lateCheckInMins > 120;
                          return (
                            <div
                              style={{
                                marginBottom: 12,
                                background: isExpired ? '#FEF2F2' : '#FFFBEB',
                                border: `1px solid ${isExpired ? '#FECACA' : '#FDE68A'}`,
                                color: isExpired ? '#B91C1C' : '#92400E',
                                borderRadius: 10,
                                padding: '10px 12px',
                                fontSize: 12,
                                fontWeight: 700,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 10,
                                flexWrap: 'wrap',
                              }}
                            >
                              <span>
                                {isExpired
                                  ? `🚫 Shopper missed the 2-hour check-in cutoff (+${lateCheckInMins} min late). Reassign another shopper now.`
                                  : `⚠️ Shopper is +${lateCheckInMins} min late (>= 1 hr) and has not gone live yet.`}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setAssignModalOrder(selectedOrder);
                                  setSelectedShopperIdForAssign('');
                                }}
                                style={{
                                  background: isExpired ? '#B91C1C' : '#D97706',
                                  color: '#FFFFFF',
                                  border: 'none',
                                  borderRadius: 7,
                                  padding: '5px 10px',
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                Change Shopper
                              </button>
                            </div>
                          );
                        })()}

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                          <div>
                            <div style={{ fontWeight: 800, color: '#0C4A6E', fontSize: 16 }}>
                              {assignedShopperName}
                            </div>
                            <div style={{ fontSize: 12.5, color: '#0369A1', marginTop: 2 }}>
                              Phone: {assignedShopperPhone} &bull; {assignedShopperRating > 0 ? `Rating: ${assignedShopperRating.toFixed(1)} / 5.0` : 'New Shopper (Unrated)'}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            {fullWorkerRecord && (
                              <button
                                type="button"
                                onClick={() => openKycModal(fullWorkerRecord)}
                                style={{
                                  background: '#ECFDF5',
                                  border: '1px solid #86EFAC',
                                  color: '#166534',
                                  borderRadius: 8,
                                  padding: '6px 10px',
                                  fontSize: 12,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                Verify KYC
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setAssignModalOrder(selectedOrder);
                                setSelectedShopperIdForAssign('');
                              }}
                              style={{
                                background: '#EFF6FF',
                                border: '1px solid #93C5FD',
                                color: '#1D4ED8',
                                borderRadius: 8,
                                padding: '6px 12px',
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              Change Shopper
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUnassign(selectedOrder.slotKey)}
                              style={{
                                background: '#FEE2E2',
                                border: '1px solid #FCA5A5',
                                color: '#B91C1C',
                                borderRadius: 8,
                                padding: '6px 12px',
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              Unassign
                            </button>
                          </div>
                        </div>

                        {/* Worker UPI Payment QR & Bank Payout Details */}
                        <div className="admin-upi-qr-box">
                          {assignedShopperUpi ? (
                            <UpiQrCode
                              upiId={assignedShopperUpi}
                              payeeName={assignedShopperName}
                              amount={assignedShopperWallet > 0 ? assignedShopperWallet : undefined}
                              note={`Visasra Order ${selectedOrder.orderNumber}`}
                              size={136}
                              onZoom={setZoomImg}
                            />
                          ) : (
                            <div
                              style={{
                                width: 136,
                                height: 136,
                                borderRadius: 12,
                                border: '1.5px dashed #94A3B8',
                                background: '#FFFFFF',
                                display: 'grid',
                                placeItems: 'center',
                                textAlign: 'center',
                                padding: 12,
                                fontSize: 11,
                                color: '#64748B',
                                fontWeight: 600,
                              }}
                            >
                              No Worker UPI ID Configured
                            </div>
                          )}

                          <div style={{ flex: 1, minWidth: 200 }}>
                            <div style={{ fontSize: 11, fontWeight: 800, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                              Shopper Payout Details
                            </div>
                            <div style={{ fontSize: 13.5, fontWeight: 800, color: '#0F172A', marginTop: 4, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span>UPI ID: {assignedShopperUpi || 'Not set by worker yet'}</span>
                              {assignedShopperUpi && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(assignedShopperUpi);
                                    showToast(`Copied UPI ID: ${assignedShopperUpi}`);
                                  }}
                                  style={{
                                    background: '#FFFFFF',
                                    border: '1px solid #86EFAC',
                                    color: '#15803D',
                                    borderRadius: 6,
                                    padding: '2px 8px',
                                    fontSize: 11,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                  }}
                                >
                                  Copy UPI
                                </button>
                              )}
                            </div>

                            <div style={{ fontSize: 12.5, color: '#166534', marginTop: 6 }}>
                              Wallet Balance Due: <b>₹{assignedShopperWallet.toLocaleString('en-IN')}</b>
                            </div>

                            {assignedShopperBankAc && (
                              <div style={{ fontSize: 12, color: '#334155', marginTop: 4 }}>
                                Bank: {assignedShopperBankName || 'Bank'} &bull; A/C {assignedShopperBankAc} ({assignedShopperIfsc || 'IFSC'})
                              </div>
                            )}

                            {fullWorkerRecord && (
                              <div style={{ marginTop: 10 }}>
                                <button
                                  type="button"
                                  onClick={() => openPayoutModal(fullWorkerRecord)}
                                  className="btn"
                                  style={{ background: '#15803D', borderColor: '#15803D', padding: '7px 14px', fontSize: 12 }}
                                >
                                  Settle / Record Payout
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Live Shopper GPS (Real Coordinates Only — Zero Mock Defaults) */}
                        <div
                          style={{
                            background: '#FFFFFF',
                            border: `1.5px solid ${hasGps ? '#BAE6FD' : '#E2E8F0'}`,
                            borderRadius: 12,
                            padding: '14px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 10,
                            marginTop: 14,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span
                                style={{
                                  width: 9,
                                  height: 9,
                                  borderRadius: '50%',
                                  background: hasGps ? '#16A34A' : '#94A3B8',
                                  boxShadow: hasGps ? '0 0 0 3px rgba(22, 163, 74, 0.25)' : 'none',
                                  display: 'inline-block',
                                }}
                              />
                              <div>
                                <div style={{ fontSize: 13, fontWeight: 800, color: '#0F172A' }}>
                                  {hasGps ? 'Live Shopper GPS (OpenStreetMap)' : 'Live Shopper GPS (Standby)'}
                                </div>
                                <div style={{ fontSize: 11.5, color: '#64748B' }}>
                                  {hasGps
                                    ? `Live coordinates: ${lat.toFixed(5)}, ${lng.toFixed(5)}`
                                    : 'No GPS broadcast yet — updates live once shopper starts trip'}
                                </div>
                              </div>
                            </div>

                            {hasGps && (
                              <a
                                href={`https://maps.google.com/?q=${lat},${lng}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  background: '#F0F9FF',
                                  color: '#0369A1',
                                  border: '1px solid #BAE6FD',
                                  padding: '5px 10px',
                                  borderRadius: 6,
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  textDecoration: 'none',
                                }}
                              >
                                Google Maps &rarr;
                              </a>
                            )}
                          </div>

                          {hasGps ? (
                            <div style={{ borderRadius: 10, overflow: 'hidden', border: '1px solid #CBD5E1', height: 290, position: 'relative' }}>
                              <LeafletMap
                                center={[lat, lng]}
                                zoom={15}
                                markers={markers}
                                height="290px"
                              />
                            </div>
                          ) : (
                            <div
                              style={{
                                height: 92,
                                background: '#F8FAFC',
                                borderRadius: 10,
                                display: 'grid',
                                placeItems: 'center',
                                textAlign: 'center',
                                padding: '0 16px',
                                color: '#64748B',
                                fontSize: 12.5,
                                border: '1px dashed #CBD5E1',
                              }}
                            >
                              Shopper has not started live GPS broadcasting yet. Real coordinates will appear automatically during active shopping.
                            </div>
                          )}

                          {storeName && (
                            <div style={{ fontSize: 12, color: '#475569' }}>
                              Target Store: <b>{storeName}</b>{selectedOrder.liveSession?.storeAddress ? ` · ${selectedOrder.liveSession.storeAddress}` : ''}
                            </div>
                          )}
                        </div>

                        {/* QC Hub Handover Verification OTP Card */}
                        {selectedOrder.liveSession && (
                          <>
                            {/* Explicit Worker Shift Start / End Time & Handover Telemetry */}
                            <div
                              style={{
                                marginTop: 14,
                                background: '#FFFFFF',
                                border: '1px solid #CBD5E1',
                                borderRadius: 12,
                                padding: '12px 14px',
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 6 }}>
                                <div style={{ fontSize: 11.5, fontWeight: 800, color: '#092B55', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                  Worker Shift Timing &amp; Slot Schedule ({(selectedOrder.liveSession.slotTier || selectedOrder.slotTier || 'local').toUpperCase()})
                                </div>
                                <div style={{ fontSize: 11.5, fontWeight: 700, color: selectedOrder.liveSession.stage === 'purchased' || selectedOrder.liveSession.locationSharingEnabled === false ? '#64748B' : '#15803D' }}>
                                  GPS: {selectedOrder.liveSession.stage === 'purchased' ? 'Paused for Drop-off' : selectedOrder.liveSession.locationSharingEnabled === false ? 'Paused by Shopper' : 'Active'}
                                </div>
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                                <div style={{ background: '#F8FAFC', padding: '8px 10px', borderRadius: 8, border: '1px solid #E2E8F0' }}>
                                  <div style={{ fontSize: 10.5, fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Scheduled Slot</div>
                                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#092B55', marginTop: 2 }}>
                                    {selectedOrder.slotDate}
                                  </div>
                                  <div style={{ fontSize: 11.5, color: '#475569' }}>
                                    {selectedOrder.slotWindow} ({selectedOrder.liveSession.slotDurationHours || 3}h)
                                  </div>
                                </div>

                                <div style={{ background: '#F8FAFC', padding: '8px 10px', borderRadius: 8, border: '1px solid #E2E8F0' }}>
                                  <div style={{ fontSize: 10.5, fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Worker Start Time</div>
                                  <div style={{ fontSize: 12.5, fontWeight: 700, color: selectedOrder.liveSession.onlineStartedAt ? '#15803D' : '#64748B', marginTop: 2 }}>
                                    {selectedOrder.liveSession.onlineStartedAt
                                      ? new Date(selectedOrder.liveSession.onlineStartedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })
                                      : 'Not started yet'}
                                  </div>
                                  {(selectedOrder.liveSession.lateMinutes || 0) > 0 && (
                                    <span style={{ display: 'inline-block', marginTop: 2, background: '#FEF3C7', color: '#92400E', padding: '1px 6px', borderRadius: 999, fontWeight: 700, fontSize: 10.5 }}>
                                      +{selectedOrder.liveSession.lateMinutes}m late start
                                    </span>
                                  )}
                                </div>

                                <div style={{ background: '#F8FAFC', padding: '8px 10px', borderRadius: 8, border: '1px solid #E2E8F0' }}>
                                  <div style={{ fontSize: 10.5, fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Worker End Time</div>
                                  <div style={{ fontSize: 12.5, fontWeight: 700, color: selectedOrder.liveSession.windowEndsAt ? '#092B55' : '#64748B', marginTop: 2 }}>
                                    {selectedOrder.liveSession.windowEndsAt
                                      ? new Date(selectedOrder.liveSession.windowEndsAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })
                                      : 'Starts when live'}
                                  </div>
                                  <div style={{ fontSize: 11, color: '#64748B' }}>
                                    {selectedOrder.liveSession.windowEndsAt ? 'Window closes (IST)' : `${selectedOrder.liveSession.slotDurationHours || 3}h window`}
                                  </div>
                                </div>

                                <div style={{ background: '#F8FAFC', padding: '8px 10px', borderRadius: 8, border: '1px solid #E2E8F0' }}>
                                  <div style={{ fontSize: 10.5, fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Hub Handover</div>
                                  <div style={{ fontSize: 12.5, fontWeight: 700, color: selectedOrder.liveSession.handoverCompletedAt ? '#15803D' : '#475569', marginTop: 2 }}>
                                    {selectedOrder.liveSession.handoverCompletedAt
                                      ? new Date(selectedOrder.liveSession.handoverCompletedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })
                                      : selectedOrder.liveSession.handoverRequestedAt
                                        ? 'PIN Requested'
                                        : 'Pending'}
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div
                              style={{
                                marginTop: 10,
                                background: selectedOrder.liveSession.handoverRequestedAt ? '#FEF3C7' : '#EFF6FF',
                                border: `1.5px solid ${selectedOrder.liveSession.handoverRequestedAt ? '#F59E0B' : '#93C5FD'}`,
                                borderRadius: 12,
                                padding: '12px 14px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 12,
                                flexWrap: 'wrap',
                              }}
                            >
                              <div>
                                <div style={{ fontSize: 11, fontWeight: 800, color: '#1E40AF', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                  Visasra Dark Store Handover OTP
                                  {selectedOrder.liveSession.handoverRequestedAt && ' · 🔔 CODE REQUESTED BY SHOPPER'}
                                </div>
                                <div style={{ fontSize: 11.5, color: '#334155', marginTop: 2 }}>
                                  Share this 4-digit PIN only after verifying bags at 423 Lakdikapool DownTown Mall (4th Floor).
                                </div>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                {selectedOrder.liveSession.handoverOtp && (
                                  <>
                                    <span
                                      style={{
                                        fontFamily: 'monospace',
                                        fontSize: 20,
                                        fontWeight: 800,
                                        letterSpacing: 4,
                                        color: '#092B55',
                                        background: '#FFFFFF',
                                        border: '1.5px solid #60A5FA',
                                        borderRadius: 8,
                                        padding: '4px 12px',
                                      }}
                                    >
                                      {selectedOrder.liveSession.handoverOtp}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard?.writeText(selectedOrder.liveSession?.handoverOtp || '');
                                        showToast(`Copied Handover OTP: ${selectedOrder.liveSession?.handoverOtp}`);
                                      }}
                                      style={{
                                        background: '#1E40AF',
                                        color: '#FFFFFF',
                                        border: 'none',
                                        borderRadius: 8,
                                        padding: '7px 10px',
                                        fontSize: 11,
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      Copy
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleReleaseHandoverCode(selectedOrder.slotKey)}
                                  style={{
                                    background: '#0F172A',
                                    color: '#FFFFFF',
                                    border: 'none',
                                    borderRadius: 8,
                                    padding: '7px 10px',
                                    fontSize: 11,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                  }}
                                >
                                  {selectedOrder.liveSession.handoverOtp ? 'Release New PIN' : 'Generate 4-Digit PIN'}
                                </button>
                              </div>
                            </div>
                          </>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setAssignModalOrder(selectedOrder);
                          setSelectedShopperIdForAssign('');
                        }}
                        style={{
                          background: '#0284C7',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 8,
                          padding: '10px 16px',
                          fontSize: 13,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        + Assign Ground Shopper Now
                      </button>
                    )}
                  </div>
                </div>

                {/* RIGHT COLUMN: ITEMS + WORKER OPTIONS + ACCEPTED PRODUCTS + PRICING & PAYMENT */}
                <div className="admin-order-col">
                  <div className="admin-order-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                      <div style={{ fontSize: 12, fontWeight: 800, color: '#123A69', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        Products, Customer Approvals &amp; Pricing ({selectedOrder.items.length})
                      </div>
                    </div>

                    {(() => {
                      const { minSum: totalEstMin, maxSum: totalEstMax } = getOrderBudgetRange(selectedOrder.items);
                      const totalAccepted = selectedOrder.items.reduce((sum, it) => {
                        const accOpt = (it.options || []).find((op) => op.status === 'approved');
                        const itemPrice = it.approvedAmount || (accOpt ? accOpt.price * (it.qty || 1) : 0);
                        return sum + itemPrice;
                      }, 0);
                      const totalPaid = selectedOrder.items.reduce((sum, it) => {
                        if (it.shopPaymentStatus !== 'paid') return sum;
                        const accOpt = (it.options || []).find((op) => op.status === 'approved');
                        return sum + (it.shopPaymentAmount || it.approvedAmount || (accOpt ? accOpt.price * (it.qty || 1) : 0));
                      }, 0);
                      const pendingPayCount = selectedOrder.items.filter((it) => it.shopPaymentStatus !== 'paid').length;

                      const slotHrs = selectedOrder.liveSession?.slotDurationHours || 3;
                      const slotFeeDisplay = getSlotFeeForDuration(slotHrs);
                      const workerPayDue = selectedOrder.liveSession?.worker ? getWorkerPayForDuration(slotHrs) : 0;

                      return (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 8, marginBottom: 14, padding: '12px', background: '#F8FAFC', borderRadius: 10, border: '1px solid #E2E8F0' }}>
                          <div>
                            <div style={{ fontSize: 10.5, fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Slot Fee (Platform)</div>
                            <div style={{ fontSize: 13.5, fontWeight: 800, color: '#092B55', marginTop: 2 }}>
                              ₹{slotFeeDisplay} ({slotHrs}h)
                            </div>
                          </div>
                          <div>
                            <div style={{ fontSize: 10.5, fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Customer Budget</div>
                            <div style={{ fontSize: 13.5, fontWeight: 800, color: '#092B55', marginTop: 2 }}>
                              {formatRupeeRange(totalEstMin, totalEstMax)}
                            </div>
                          </div>
                          <div>
                            <div style={{ fontSize: 10.5, fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Accepted Product(s)</div>
                            <div style={{ fontSize: 13.5, fontWeight: 800, color: totalAccepted > 0 ? '#1D4ED8' : '#64748B', marginTop: 2 }}>
                              {totalAccepted > 0 ? `₹${totalAccepted.toLocaleString('en-IN')}` : 'Pending approval'}
                            </div>
                          </div>
                          <div>
                            <div style={{ fontSize: 10.5, fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Paid to Shop QR</div>
                            <div style={{ fontSize: 13.5, fontWeight: 800, color: totalPaid > 0 ? '#15803D' : '#64748B', marginTop: 2 }}>
                              ₹{totalPaid.toLocaleString('en-IN')} {pendingPayCount > 0 ? `(${pendingPayCount} due)` : '✓'}
                            </div>
                          </div>
                          <div>
                            <div style={{ fontSize: 10.5, fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Worker Slot Pay</div>
                            <div style={{ fontSize: 13, fontWeight: 800, color: selectedOrder.liveSession?.handoverCompletedAt ? '#15803D' : '#475569', marginTop: 2 }}>
                              {selectedOrder.liveSession?.handoverCompletedAt ? `Credited ₹${workerPayDue}` : `₹${workerPayDue} on handover`}
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {(() => {
                      const pendingQrMap = new Map<string, typeof selectedOrder.items>();
                      selectedOrder.items.forEach((it) => {
                        if (isShopQrPending(it.shopPaymentStatus) && it.shopPaymentQr) {
                          const list = pendingQrMap.get(it.shopPaymentQr) || [];
                          list.push(it);
                          pendingQrMap.set(it.shopPaymentQr, list);
                        }
                      });
                      const multiBatches = Array.from(pendingQrMap.entries()).filter(([, list]) => list.length > 1);
                      if (multiBatches.length === 0) return null;
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
                          {multiBatches.map(([qrUrl, batchItems], bIdx) => {
                            const batchTotal = batchItems.reduce(
                              (s, it) => s + (it.shopPaymentAmount || it.approvedAmount || (it.estMin || 0) * (it.qty || 1)),
                              0
                            );
                            const batchProofKey = batchItems[0].id;
                            const proofPreview = shopProofUploads[batchProofKey];
                            return (
                              <div
                                key={`${qrUrl}-${bIdx}`}
                                style={{
                                  border: '2px solid #F59E0B',
                                  borderRadius: 12,
                                  padding: 14,
                                  background: '#FFFBEB',
                                  display: 'flex',
                                  gap: 14,
                                  alignItems: 'center',
                                  flexWrap: 'wrap',
                                }}
                              >
                                <LoadingImage
                                  src={qrUrl}
                                  alt="Combined Store QR"
                                  loadingText="QR..."
                                  onClick={() => setZoomImg(qrUrl)}
                                  style={{ width: 120, height: 120, objectFit: 'contain', background: '#fff', padding: 4, borderRadius: 10, border: '1px solid #F59E0B', cursor: 'zoom-in' }}
                                />
                                <div style={{ flex: 1, minWidth: 220 }}>
                                  <div style={{ fontSize: 11, fontWeight: 800, color: '#92400E', textTransform: 'uppercase' }}>
                                    Combined Same-Store Counter QR · {batchItems.length} Products
                                  </div>
                                  <div style={{ fontSize: 16, fontWeight: 800, color: '#092B55', marginTop: 2 }}>
                                    Total Bill: ₹{batchTotal.toLocaleString('en-IN')}
                                  </div>
                                  <div style={{ fontSize: 12, color: '#334155', marginTop: 4, lineHeight: 1.45 }}>
                                    Covers: {batchItems.map((bi) => `${bi.name} (x${bi.qty})`).join(', ')}
                                  </div>
                                  <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                                    <label
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 6,
                                        background: '#FFFFFF',
                                        border: '1px solid #CBD5E1',
                                        borderRadius: 8,
                                        padding: '7px 11px',
                                        fontSize: 11.5,
                                        fontWeight: 700,
                                        color: '#334155',
                                        cursor: 'pointer',
                                      }}
                                    >
                                      <span>
                                        {uploadingProofItemId === batchProofKey
                                          ? 'Uploading receipt...'
                                          : proofPreview
                                            ? '✓ Receipt Attached'
                                            : '+ Attach 1 UPI Proof'}
                                      </span>
                                      <input
                                        type="file"
                                        accept="image/*"
                                        hidden
                                        disabled={uploadingProofItemId === batchProofKey}
                                        onChange={(e) => {
                                          const f = e.target.files?.[0];
                                          if (f) handleUploadShopProof(batchProofKey, f);
                                        }}
                                      />
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() => handleApproveShopPayment(batchItems.map((bi) => bi.id), batchTotal, batchProofKey)}
                                      style={{
                                        background: '#2F7D4A',
                                        color: '#fff',
                                        border: 'none',
                                        borderRadius: 8,
                                        padding: '8px 14px',
                                        fontSize: 12.5,
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      Pay Store Batch (₹{batchTotal.toLocaleString('en-IN')})
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {selectedOrder.items.map((item) => {
                        const qrDue = isShopQrPending(item.shopPaymentStatus);
                        const isPaid = item.shopPaymentStatus === 'paid';
                        const isCustApproved = item.status === 'approved' || item.status === 'purchased';
                        const acceptedOption = (item.options || []).find((op) => op.status === 'approved');
                        const resolvedItemPrice = item.approvedAmount || (acceptedOption ? acceptedOption.price * (item.qty || 1) : 0);

                        return (
                          <div key={item.id} style={{ border: `1px solid ${qrDue ? '#F59E0B' : isPaid ? '#86EFAC' : '#E2E8F0'}`, borderRadius: 12, padding: '14px', background: '#FAFCFF' }}>
                            {/* 1. Original Customer Product Header */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                              <div style={{ display: 'flex', gap: 12, flex: 1, minWidth: 220 }}>
                                {item.image ? (
                                  <img
                                    src={item.image}
                                    alt={item.name}
                                    onClick={() => setZoomImg(item.image || null)}
                                    style={{ width: 58, height: 58, objectFit: 'cover', borderRadius: 10, border: '1px solid #CBD5E1', cursor: 'zoom-in', flexShrink: 0, background: '#fff' }}
                                  />
                                ) : (
                                  <div style={{ width: 58, height: 58, borderRadius: 10, border: '1px dashed #CBD5E1', background: '#F1F5F9', display: 'grid', placeItems: 'center', fontSize: 10, fontWeight: 700, color: '#64748B', textAlign: 'center', padding: 4, flexShrink: 0 }}>
                                    Original Item
                                  </div>
                                )}
                                <div>
                                  <div style={{ fontSize: 10.5, fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                                    Customer Requested Product
                                  </div>
                                  <div style={{ fontWeight: 800, color: '#092B55', fontSize: 14.5 }}>{item.name}</div>
                                  <div style={{ fontSize: 12, color: '#4C6180', marginTop: 2 }}>
                                    Qty: {item.qty} &bull; Customer Est: {formatItemBudgetLine(item)}
                                    {resolvedItemPrice > 0 ? ` · Accepted Price: ₹${resolvedItemPrice.toLocaleString('en-IN')}` : ''}
                                  </div>
                                  {item.notes && (
                                    <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 4 }}>
                                      Customer Note: {item.notes}
                                    </div>
                                  )}
                                  {item.workerNote && (
                                    <div style={{ fontSize: 11.5, color: '#0C4DA2', marginTop: 3 }}>
                                      Shopper Note: {item.workerNote}
                                    </div>
                                  )}
                                  {item.rejectionReason && (
                                    <div style={{ fontSize: 11.5, color: '#B91C1C', fontWeight: 700, marginTop: 4, background: '#FEF2F2', padding: '4px 8px', borderRadius: 6 }}>
                                      Rejected Reason: &ldquo;{item.rejectionReason}&rdquo;
                                      {item.rejectedAt && ` (${new Date(item.rejectedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })})`}
                                    </div>
                                  )}
                                  {item.paymentNudgeAt && !isPaid && (
                                    <div style={{ fontSize: 11.5, color: '#9A3412', fontWeight: 800, marginTop: 4, background: '#FFEDD5', padding: '4px 8px', borderRadius: 6 }}>
                                      🔔 URGENT: Shopper asked admin to check payment at {new Date(item.paymentNudgeAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })}
                                    </div>
                                  )}
                                  {item.billImage && (
                                    <div style={{ marginTop: 6 }}>
                                      <a
                                        href={item.billImage}
                                        target="_blank"
                                        rel="noreferrer"
                                        style={{ fontSize: 11.5, fontWeight: 700, color: '#15803D', textDecoration: 'underline' }}
                                      >
                                        📄 View Attached Store Bill ↗
                                      </a>
                                    </div>
                                  )}
                                </div>
                              </div>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                <span
                                  className="pill"
                                  style={{
                                    background: item.status === 'purchased' ? '#DCFCE7' : isCustApproved ? '#DBEAFE' : item.status === 'options_ready' ? '#FEF3C7' : item.status === 'needs_options' ? '#FEE2E2' : '#F1F5F9',
                                    color: item.status === 'purchased' ? '#166534' : isCustApproved ? '#1E40AF' : item.status === 'options_ready' ? '#92400E' : item.status === 'needs_options' ? '#B91C1C' : '#475569',
                                    fontSize: 11,
                                    fontWeight: 700,
                                  }}
                                >
                                  {item.status === 'purchased'
                                    ? 'Item Purchased'
                                    : isCustApproved
                                      ? 'Customer Approved'
                                      : item.status === 'options_ready'
                                        ? 'Options Sent'
                                        : item.status === 'needs_options'
                                          ? 'Rejected · Resourcing'
                                          : 'Sourcing'}
                                </span>
                                <span
                                  className="pill"
                                  style={{
                                    background: isPaid ? '#DCFCE7' : qrDue ? '#FEF3C7' : '#F1F5F9',
                                    color: isPaid ? '#166534' : qrDue ? '#92400E' : '#475569',
                                    fontSize: 11,
                                    fontWeight: 700,
                                  }}
                                >
                                  {isPaid
                                    ? `Paid · ₹${(item.shopPaymentAmount || resolvedItemPrice || item.estMin || 0).toLocaleString('en-IN')}`
                                    : qrDue
                                      ? 'Unpaid · QR Ready'
                                      : 'Not Paid Yet'}
                                </span>
                              </div>
                            </div>

                            {/* 2. Worker Options Sent vs Customer Accepted Option */}
                            <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed #DCE7F5' }}>
                              <div style={{ fontSize: 11, fontWeight: 800, color: '#0F172A', textTransform: 'uppercase', letterSpacing: '0.03em', marginBottom: 8 }}>
                                Options Sent by Shopper &amp; Customer Selection ({(item.options || []).length})
                              </div>

                              {(item.options || []).length > 0 ? (
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 8 }}>
                                  {(item.options || []).map((opt) => {
                                    const isAcc = opt.status === 'approved';
                                    const isRej = opt.status === 'rejected';
                                    const thumb = opt.image || (Array.isArray(opt.images) ? opt.images[0] : '');
                                    return (
                                      <div
                                        key={opt.id}
                                        style={{
                                          display: 'flex',
                                          gap: 10,
                                          padding: '8px',
                                          borderRadius: 10,
                                          background: isAcc ? '#F0FDF4' : isRej ? '#FEF2F2' : '#FFFFFF',
                                          border: `1.5px solid ${isAcc ? '#16A34A' : isRej ? '#FCA5A5' : '#E2E8F0'}`,
                                        }}
                                      >
                                        {thumb && (
                                          <LoadingImage
                                            src={thumb}
                                            alt={opt.description || 'Shopper option'}
                                            loadingText=""
                                            onClick={() => setZoomImg(thumb)}
                                            style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 8, cursor: 'zoom-in', flexShrink: 0, border: '1px solid #CBD5E1' }}
                                          />
                                        )}
                                        <div style={{ minWidth: 0, flex: 1 }}>
                                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                                            <span style={{ fontSize: 13, fontWeight: 800, color: '#092B55' }}>
                                              ₹{(opt.price || 0).toLocaleString('en-IN')}
                                            </span>
                                            <span
                                              style={{
                                                fontSize: 10,
                                                fontWeight: 800,
                                                padding: '2px 6px',
                                                borderRadius: 999,
                                                background: isAcc ? '#DCFCE7' : isRej ? '#FEE2E2' : '#EFF6FF',
                                                color: isAcc ? '#166534' : isRej ? '#B91C1C' : '#1D4ED8',
                                              }}
                                            >
                                              {isAcc ? '✓ Accepted' : isRej ? '✕ Rejected' : opt.status === 'not_chosen' ? 'Not Chosen' : 'Pending'}
                                            </span>
                                          </div>
                                          <div style={{ fontSize: 11.5, color: '#334155', marginTop: 2, lineHeight: 1.35, wordBreak: 'break-word' }}>
                                            {opt.colorName ? `${opt.colorName} · ` : ''}{opt.description}
                                          </div>
                                          {item.qty > 1 && (
                                            <div style={{ fontSize: 10.5, color: '#64748B', marginTop: 2 }}>
                                              Total (x{item.qty}): ₹{((opt.price || 0) * item.qty).toLocaleString('en-IN')}
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : (
                                <div style={{ fontSize: 11.5, color: '#64748B' }}>
                                  Shopper has not uploaded in-store options to the customer yet.
                                </div>
                              )}
                            </div>

                            {/* Store Merchant Counter QR (shown when uploaded, pending, or paid) */}
                            {(item.shopPaymentQr || qrDue || item.shopPaymentProof || shopProofUploads[item.id]) ? (
                              <div
                                style={{
                                  marginTop: 12,
                                  padding: '12px',
                                  background: isPaid ? '#F0FDF4' : '#FFFBEB',
                                  borderRadius: 10,
                                  border: `1px solid ${isPaid ? '#BBF7D0' : '#FDE68A'}`,
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 14,
                                  flexWrap: 'wrap',
                                }}
                              >
                                {item.shopPaymentQr && (
                                  <div>
                                    <LoadingImage
                                      src={item.shopPaymentQr}
                                      alt="Store Counter UPI QR"
                                      loadingText="QR..."
                                      onClick={() => setZoomImg(item.shopPaymentQr || null)}
                                      style={{ width: 140, height: 140, objectFit: 'contain', background: '#fff', padding: 4, cursor: 'zoom-in', borderRadius: 10, border: '1px solid #CBD5E1' }}
                                    />
                                    <div style={{ fontSize: 10.5, color: '#64748B', textAlign: 'center', marginTop: 4 }}>Store UPI QR (Zoom &amp; Scan)</div>
                                  </div>
                                )}

                                {(shopProofUploads[item.id] || item.shopPaymentProof) && (
                                  <div>
                                    <LoadingImage
                                      src={shopProofUploads[item.id] || item.shopPaymentProof || ''}
                                      alt="Store Payment Proof"
                                      loadingText="Proof..."
                                      onClick={() => setZoomImg(shopProofUploads[item.id] || item.shopPaymentProof || null)}
                                      style={{ width: 120, height: 140, objectFit: 'cover', cursor: 'zoom-in', borderRadius: 10, border: '1px solid #CBD5E1' }}
                                    />
                                    <div style={{ fontSize: 10.5, color: '#64748B', textAlign: 'center', marginTop: 4 }}>UPI Receipt Proof</div>
                                  </div>
                                )}

                                <div style={{ flex: 1, minWidth: 200 }}>
                                  <div style={{ fontSize: 12.5, fontWeight: 700, color: isPaid ? '#166534' : '#92400E', marginBottom: 8 }}>
                                    {isPaid
                                      ? `Store counter paid (₹${(item.shopPaymentAmount || item.approvedAmount || (item.estMin || 0) * (item.qty || 1)).toLocaleString('en-IN')})`
                                      : 'Shopper uploaded store counter UPI QR — scan & pay merchant'}
                                  </div>
                                  {qrDue && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                      <label
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: 6,
                                          background: '#FFFFFF',
                                          border: '1px solid #CBD5E1',
                                          borderRadius: 8,
                                          padding: '6px 10px',
                                          fontSize: 11.5,
                                          fontWeight: 700,
                                          color: '#334155',
                                          cursor: 'pointer',
                                          alignSelf: 'flex-start',
                                        }}
                                      >
                                        <span>
                                          {uploadingProofItemId === item.id
                                            ? 'Uploading receipt...'
                                            : shopProofUploads[item.id]
                                              ? '✓ Receipt Attached (Replace)'
                                              : '+ Attach UPI Payment Screenshot (Optional)'}
                                        </span>
                                        <input
                                          type="file"
                                          accept="image/*"
                                          hidden
                                          disabled={uploadingProofItemId === item.id}
                                          onChange={(e) => {
                                            const f = e.target.files?.[0];
                                            if (f) handleUploadShopProof(item.id, f);
                                          }}
                                        />
                                      </label>
                                      <button
                                        type="button"
                                        onClick={() => handleApproveShopPayment(item.id, item.shopPaymentAmount || item.approvedAmount || (item.estMin || 0) * (item.qty || 1))}
                                        style={{
                                          background: '#2F7D4A',
                                          color: '#fff',
                                          border: 'none',
                                          borderRadius: 8,
                                          padding: '9px 14px',
                                          fontSize: 12.5,
                                          fontWeight: 700,
                                          cursor: 'pointer',
                                          alignSelf: 'flex-start',
                                        }}
                                      >
                                        Confirm &amp; Pay Store (₹{(item.shopPaymentAmount || item.approvedAmount || (item.estMin || 0) * (item.qty || 1)).toLocaleString('en-IN')})
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <div style={{ marginTop: 8, fontSize: 11.5, color: '#64748B' }}>
                                {isCustApproved
                                  ? 'Customer wallet debited — waiting for shopper to upload store counter UPI QR.'
                                  : 'Store counter UPI QR will appear here once customer approves and shopper reaches billing.'}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Parcel Weighing, Shipping Bill & Delivery Details */}
                  <div className="admin-order-card" style={{ marginBottom: 14 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
                      <div style={{ fontSize: 12, fontWeight: 800, color: '#123A69', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        Parcel Weight, Shipping Bill &amp; Delivery Details
                      </div>
                      <span
                        className="pill"
                        style={{
                          background:
                            selectedOrder.shippingPaymentStatus === 'paid'
                              ? '#DCFCE7'
                              : selectedOrder.shippingPaymentStatus === 'requested'
                                ? '#FEF3C7'
                                : '#F1F5F9',
                          color:
                            selectedOrder.shippingPaymentStatus === 'paid'
                              ? '#166534'
                              : selectedOrder.shippingPaymentStatus === 'requested'
                                ? '#92400E'
                                : '#475569',
                          fontSize: 11,
                          fontWeight: 800,
                        }}
                      >
                        {selectedOrder.shippingPaymentStatus === 'paid'
                          ? `✓ Shipping Paid · ₹${((selectedOrder.shippingFee || 0) + (selectedOrder.customsFee || 0)).toLocaleString('en-IN')}`
                          : selectedOrder.shippingPaymentStatus === 'requested'
                            ? `⏳ Bill Sent · ₹${((selectedOrder.shippingFee || 0) + (selectedOrder.customsFee || 0)).toLocaleString('en-IN')} Due`
                            : 'Not Billed Yet'}
                      </span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 10 }}>
                      <div>
                        <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                          Parcel Weight (kg)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={parcelWeightInput}
                          onChange={(e) => setParcelWeightInput(e.target.value)}
                          placeholder="e.g. 2.45"
                          style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                          Box Dimensions (cm)
                        </label>
                        <input
                          type="text"
                          value={parcelDimsInput}
                          onChange={(e) => setParcelDimsInput(e.target.value)}
                          placeholder="e.g. 32 × 24 × 15 cm"
                          style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                          Shipping Charge (₹) *
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={shippingFeeInput}
                          onChange={(e) => setShippingFeeInput(e.target.value)}
                          placeholder="e.g. 1850"
                          disabled={selectedOrder.shippingPaymentStatus === 'paid'}
                          style={{
                            width: '100%',
                            padding: '8px 10px',
                            borderRadius: 8,
                            border: '1px solid #CBD5E1',
                            fontSize: 13,
                            background: selectedOrder.shippingPaymentStatus === 'paid' ? '#F8FAFC' : '#fff',
                          }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                          Customs / Packing Fee (₹)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={customsFeeInput}
                          onChange={(e) => setCustomsFeeInput(e.target.value)}
                          placeholder="0 (Optional)"
                          disabled={selectedOrder.shippingPaymentStatus === 'paid'}
                          style={{
                            width: '100%',
                            padding: '8px 10px',
                            borderRadius: 8,
                            border: '1px solid #CBD5E1',
                            fontSize: 13,
                            background: selectedOrder.shippingPaymentStatus === 'paid' ? '#F8FAFC' : '#fff',
                          }}
                        />
                      </div>
                    </div>

                    <div style={{ marginBottom: 10 }}>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                        Delivery Details &amp; Note to Customer (Courier ETA, Customs, Box Info)
                      </label>
                      <textarea
                        rows={2}
                        value={shippingNoteInput}
                        onChange={(e) => setShippingNoteInput(e.target.value)}
                        placeholder="e.g. Packed in 2-layer export box, weighed on scale (2.4 kg). Ships via DHL Express (4-6 business days)."
                        style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5, resize: 'vertical' }}
                      />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        {parcelPhotoUrl && (
                          <img
                            src={parcelPhotoUrl}
                            alt="Packed Parcel"
                            onClick={() => setZoomImg(parcelPhotoUrl)}
                            style={{ width: 46, height: 46, objectFit: 'cover', borderRadius: 8, border: '1px solid #CBD5E1', cursor: 'zoom-in' }}
                          />
                        )}
                        <label style={{ cursor: 'pointer', display: 'inline-block' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              background: '#F1F5F9',
                              border: '1px solid #CBD5E1',
                              color: '#0F172A',
                              borderRadius: 8,
                              padding: '7px 11px',
                              fontSize: 12,
                              fontWeight: 700,
                            }}
                          >
                            {uploadingParcelPhoto
                              ? 'Uploading photo...'
                              : parcelPhotoUrl
                                ? '✓ Parcel / Scale Photo Attached (Replace)'
                                : '+ Attach Scale / Parcel Photo (Optional)'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            hidden
                            disabled={uploadingParcelPhoto}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleUploadParcelPhoto(f);
                            }}
                          />
                        </label>
                      </div>

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {selectedOrder.shippingPaymentStatus !== 'paid' && (
                          <button
                            type="button"
                            disabled={savingShipping}
                            onClick={() => handleRequestShippingBill(selectedOrder.id)}
                            style={{
                              background: '#0B4F9C',
                              color: '#fff',
                              border: 'none',
                              borderRadius: 8,
                              padding: '9px 14px',
                              fontSize: 12.5,
                              fontWeight: 700,
                              cursor: savingShipping ? 'not-allowed' : 'pointer',
                              opacity: savingShipping ? 0.65 : 1,
                            }}
                          >
                            {savingShipping
                              ? 'Sending...'
                              : selectedOrder.shippingPaymentStatus === 'requested'
                                ? 'Update & Resend Shipping Bill'
                                : 'Send Shipping Bill to Customer'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={savingShipping}
                          onClick={() => handleSaveDeliveryDetails(selectedOrder.id)}
                          style={{
                            background: '#FFFFFF',
                            color: '#092B55',
                            border: '1px solid #CBD5E1',
                            borderRadius: 8,
                            padding: '9px 14px',
                            fontSize: 12.5,
                            fontWeight: 700,
                            cursor: savingShipping ? 'not-allowed' : 'pointer',
                          }}
                        >
                          Save Delivery Details
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Courier Dispatch Form (Strictly Gated Behind Paid Shipping) */}
                  <div className="admin-order-card">
                    <div style={{ fontSize: 12, fontWeight: 800, color: '#123A69', marginBottom: 10, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Courier Dispatch &amp; Tracking
                    </div>

                    {selectedOrder.shippingPaymentStatus !== 'paid' && (
                      <div
                        style={{
                          background: '#FFFBEB',
                          border: '1px solid #FDE68A',
                          color: '#92400E',
                          borderRadius: 8,
                          padding: '9px 12px',
                          fontSize: 12,
                          fontWeight: 700,
                          marginBottom: 12,
                        }}
                      >
                        Dispatch locked until the shipping bill is sent above and paid by the customer.
                      </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, marginBottom: 12 }}>
                      <div>
                        <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 4 }}>Carrier</label>
                        <select
                          value={dispatchCarrier}
                          onChange={(e) => setDispatchCarrier(e.target.value)}
                          style={{ width: '100%', padding: '9px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
                        >
                          <option value="DHL Express">DHL Express</option>
                          <option value="FedEx International">FedEx International</option>
                          <option value="BlueDart">BlueDart</option>
                          <option value="Delhivery">Delhivery</option>
                          <option value="India Post EMS">India Post EMS</option>
                          <option value="Aramex">Aramex</option>
                        </select>
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 4 }}>Airway Bill (AWB) #</label>
                        <input
                          type="text"
                          value={dispatchAwb}
                          onChange={(e) => setDispatchAwb(e.target.value)}
                          placeholder="e.g. 984521034"
                          style={{ width: '100%', padding: '9px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 4 }}>Tracking Link (Optional)</label>
                        <input
                          type="text"
                          value={dispatchUrl}
                          onChange={(e) => setDispatchUrl(e.target.value)}
                          placeholder="https://..."
                          style={{ width: '100%', padding: '9px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        disabled={selectedOrder.shippingPaymentStatus !== 'paid'}
                        onClick={() => handleMarkShipped(selectedOrder.id)}
                        style={{
                          flex: 1,
                          minWidth: 200,
                          background: selectedOrder.shippingPaymentStatus === 'paid' ? '#1B5AA6' : '#94A3B8',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 8,
                          padding: '10px 14px',
                          fontSize: 12.5,
                          fontWeight: 700,
                          cursor: selectedOrder.shippingPaymentStatus === 'paid' ? 'pointer' : 'not-allowed',
                        }}
                      >
                        Record Shipment &amp; Notify Customer
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMarkDelivered(selectedOrder.id)}
                        style={{
                          background: '#2F7D4A',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 8,
                          padding: '10px 16px',
                          fontSize: 12.5,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Mark Delivered
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ========================================================= */}
      {/* MODAL: ASSIGN SHOPPER                                     */}
      {/* ========================================================= */}
      {assignModalOrder && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            backdropFilter: 'blur(3px)',
            zIndex: 10050,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div style={{ width: '100%', maxWidth: 440, background: '#fff', borderRadius: 14, padding: '24px', boxShadow: '0 20px 40px rgba(0,0,0,0.3)' }}>
            <h3 style={{ fontSize: 18, color: '#092B55', margin: '0 0 6px' }}>Assign Ground Shopper</h3>
            <p style={{ fontSize: 12.5, color: '#4C6180', margin: '0 0 16px' }}>
              Assign an active, verified shopper to Order #{assignModalOrder.orderNumber} ({assignModalOrder.slotDate} &bull; {assignModalOrder.slotWindow})
            </p>

            <div style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#092B55', marginBottom: 6 }}>
                Select Active Shopper
              </label>
              <select
                value={selectedShopperIdForAssign}
                onChange={(e) => setSelectedShopperIdForAssign(e.target.value)}
                style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid #CBDBEE', fontSize: 13 }}
              >
                <option value="">-- Choose verified shopper --</option>
                {workers
                  .filter((w) => w.status === 'active' || w.kycStatus === 'verified')
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.phone}) - {w.ordersDone > 0 && w.rating > 0 ? `Rating: ${w.rating.toFixed(1)}` : 'New Shopper (Unrated)'}
                    </option>
                  ))}
              </select>
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button onClick={() => setAssignModalOrder(null)} className="btn o" style={{ fontSize: 12.5 }}>
                Cancel
              </button>
              <button onClick={handleConfirmAssign} className="btn" style={{ fontSize: 12.5 }}>
                Confirm Assignment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: KYC VERIFICATION                                   */}
      {/* ========================================================= */}
      {kycModalWorker && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.6)',
            backdropFilter: 'blur(3px)',
            zIndex: 10050,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 660,
              maxHeight: '90vh',
              overflowY: 'auto',
              background: '#fff',
              borderRadius: 14,
              padding: '24px',
              boxShadow: '0 20px 40px rgba(0,0,0,0.3)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <h3 style={{ fontSize: 19, color: '#092B55', margin: 0 }}>KYC Document Inspection</h3>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: 999,
                      textTransform: 'uppercase',
                      background: kycModalWorker.kycStatus === 'verified' ? '#DCFCE7' : kycModalWorker.kycStatus === 'rejected' ? '#FEE2E2' : '#FEF3C7',
                      color: kycModalWorker.kycStatus === 'verified' ? '#166534' : kycModalWorker.kycStatus === 'rejected' ? '#B91C1C' : '#92400E',
                    }}
                  >
                    {kycModalWorker.kycStatus}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: '#4C6180', marginTop: 2 }}>
                  {kycModalWorker.name} &bull; {kycModalWorker.phone} {kycModalWorker.altPhone ? `· Alt: ${kycModalWorker.altPhone}` : ''}
                </div>
              </div>
              <button type="button" onClick={() => setKycModalWorker(null)} style={{ background: '#E3ECF7', border: 'none', borderRadius: '50%', width: 30, height: 30, cursor: 'pointer' }}>
                &times;
              </button>
            </div>

            {kycModalError && (
              <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: '#B91C1C', padding: '10px 12px', borderRadius: 8, fontSize: 12.5, fontWeight: 700, marginBottom: 14 }}>
                {kycModalError}
              </div>
            )}

            {/* Document Details Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
              <div style={{ background: '#F8FAFC', padding: 12, borderRadius: 8, border: '1px solid #E2E8F0' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>Aadhaar Card</div>
                <div style={{ fontWeight: 700, color: '#092B55', fontSize: 13, marginBottom: 6 }}>
                  {kycModalWorker.aadhaarNumber || 'Not entered'}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {kycModalWorker.aadhaarFront ? (
                    <LoadingImage
                      src={kycModalWorker.aadhaarFront}
                      alt="Aadhaar Front"
                      loadingText="Loading..."
                      onClick={() => setZoomImg(kycModalWorker.aadhaarFront || null)}
                      style={{ width: '48%', height: 78, objectFit: 'cover', borderRadius: 6, cursor: 'pointer', border: '1px solid #CBD5E1' }}
                    />
                  ) : (
                    <div style={{ fontSize: 11, color: '#94A3B8' }}>No Front Photo</div>
                  )}
                  {kycModalWorker.aadhaarBack && (
                    <LoadingImage
                      src={kycModalWorker.aadhaarBack}
                      alt="Aadhaar Back"
                      loadingText="Loading..."
                      onClick={() => setZoomImg(kycModalWorker.aadhaarBack || null)}
                      style={{ width: '48%', height: 78, objectFit: 'cover', borderRadius: 6, cursor: 'pointer', border: '1px solid #CBD5E1' }}
                    />
                  )}
                </div>
              </div>

              <div style={{ background: '#F8FAFC', padding: 12, borderRadius: 8, border: '1px solid #E2E8F0' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>PAN Card</div>
                <div style={{ fontWeight: 700, color: '#092B55', fontSize: 13, marginBottom: 6 }}>
                  {kycModalWorker.panNumber || 'Not entered'}
                </div>
                {kycModalWorker.panDoc ? (
                  <LoadingImage
                    src={kycModalWorker.panDoc}
                    alt="PAN Card"
                    loadingText="Loading..."
                    onClick={() => setZoomImg(kycModalWorker.panDoc || null)}
                    style={{ width: '100%', height: 78, objectFit: 'cover', borderRadius: 6, cursor: 'pointer', border: '1px solid #CBD5E1' }}
                  />
                ) : (
                  <div style={{ fontSize: 11, color: '#94A3B8' }}>No PAN Photo</div>
                )}
              </div>

              <div style={{ background: '#F8FAFC', padding: 12, borderRadius: 8, border: '1px solid #E2E8F0' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>Driving License</div>
                <div style={{ fontWeight: 700, color: '#092B55', fontSize: 13, marginBottom: 6 }}>
                  {kycModalWorker.drivingLicenseNumber || 'Not entered'}
                </div>
                {kycModalWorker.drivingLicenseDoc ? (
                  <LoadingImage
                    src={kycModalWorker.drivingLicenseDoc}
                    alt="Driving License"
                    loadingText="Loading..."
                    onClick={() => setZoomImg(kycModalWorker.drivingLicenseDoc || null)}
                    style={{ width: '100%', height: 78, objectFit: 'cover', borderRadius: 6, cursor: 'pointer', border: '1px solid #CBD5E1' }}
                  />
                ) : (
                  <div style={{ fontSize: 11, color: '#94A3B8' }}>No DL Photo</div>
                )}
              </div>

              <div style={{ background: '#F8FAFC', padding: 12, borderRadius: 8, border: '1px solid #E2E8F0' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>Live Selfie</div>
                <div style={{ fontSize: 11.5, color: '#64748B', marginBottom: 6 }}>Face Verification</div>
                {kycModalWorker.selfie ? (
                  <LoadingImage
                    src={kycModalWorker.selfie}
                    alt="Shopper Selfie"
                    loadingText="Loading..."
                    onClick={() => setZoomImg(kycModalWorker.selfie || null)}
                    style={{ width: '100%', height: 78, objectFit: 'cover', borderRadius: 6, cursor: 'pointer', border: '1px solid #CBD5E1' }}
                  />
                ) : (
                  <div style={{ fontSize: 11, color: '#94A3B8' }}>No Selfie Photo</div>
                )}
              </div>
            </div>

            {(kycModalWorker.currentAddress || kycModalWorker.permanentAddress) && (
              <div style={{ background: '#F8FAFC', padding: 12, borderRadius: 8, border: '1px solid #E2E8F0', marginBottom: 14, fontSize: 12, color: '#334155', lineHeight: 1.5 }}>
                {kycModalWorker.currentAddress && <div><b>Current Address:</b> {kycModalWorker.currentAddress}</div>}
                {kycModalWorker.permanentAddress && <div><b>Permanent Address:</b> {kycModalWorker.permanentAddress}</div>}
              </div>
            )}

            {/* Payout UPI QR & Bank Summary inside KYC Modal */}
            {(kycModalWorker.payoutUpi || kycModalWorker.bankAccountNumber) && (
              <div style={{ background: '#F0FDF4', padding: 14, borderRadius: 10, border: '1px solid #BBF7D0', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                {kycModalWorker.payoutUpi && (
                  <UpiQrCode
                    upiId={kycModalWorker.payoutUpi}
                    payeeName={kycModalWorker.name}
                    size={112}
                    onZoom={setZoomImg}
                  />
                )}
                <div style={{ flex: 1, minWidth: 180 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: '#166534', textTransform: 'uppercase' }}>Payout UPI &amp; Bank Details</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#0F172A', marginTop: 4 }}>
                    UPI ID: {kycModalWorker.payoutUpi || 'Not set'}
                  </div>
                  {kycModalWorker.bankAccountNumber && (
                    <div style={{ fontSize: 12, color: '#334155', marginTop: 4 }}>
                      {kycModalWorker.bankName || 'Bank'} &bull; A/C {kycModalWorker.bankAccountNumber} ({kycModalWorker.bankIfscCode || 'IFSC'})
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Rejection Reason Input */}
            <div style={{ marginBottom: 18 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#092B55', marginBottom: 4 }}>
                Reason for Rejection (shown directly to the partner):
              </label>
              <input
                type="text"
                value={kycRejectReason}
                onChange={(e) => setKycRejectReason(e.target.value)}
                placeholder="e.g. Minimum age requirement not met / Aadhaar unclear"
                style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #CBDBEE', fontSize: 13 }}
              />
            </div>

            {/* Decision Buttons */}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                type="button"
                disabled={kycSubmitting}
                onClick={() => handleKycDecision(kycModalWorker.id, 'reject')}
                style={{
                  background: '#FEE2E2',
                  border: '1px solid #FCA5A5',
                  color: '#B91C1C',
                  padding: '9px 16px',
                  borderRadius: 8,
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: kycSubmitting ? 'not-allowed' : 'pointer',
                  opacity: kycSubmitting ? 0.65 : 1,
                }}
              >
                {kycSubmitting
                  ? 'Updating...'
                  : kycModalWorker.kycStatus === 'rejected'
                    ? 'Save Rejection Note'
                    : 'Reject Documents'}
              </button>
              <button
                type="button"
                disabled={kycSubmitting}
                onClick={() => handleKycDecision(kycModalWorker.id, 'approve')}
                style={{
                  background: '#2F7D4A',
                  color: '#fff',
                  border: 'none',
                  padding: '9px 18px',
                  borderRadius: 8,
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: kycSubmitting ? 'not-allowed' : 'pointer',
                  opacity: kycSubmitting ? 0.65 : 1,
                }}
              >
                {kycSubmitting ? 'Activating...' : 'Approve KYC & Activate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: PAYOUT SETTLEMENT                                  */}
      {/* ========================================================= */}
      {payoutModalWorker && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.6)',
            backdropFilter: 'blur(3px)',
            zIndex: 10050,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div style={{ width: '100%', maxWidth: 460, background: '#fff', borderRadius: 14, padding: '24px', boxShadow: '0 20px 40px rgba(0,0,0,0.3)' }}>
            <h3 style={{ fontSize: 19, color: '#092B55', margin: '0 0 4px' }}>Settle Shopper Payout</h3>
            <p style={{ fontSize: 12.5, color: '#4C6180', margin: '0 0 16px' }}>
              Transfer wages to {payoutModalWorker.name} ({payoutModalWorker.phone})
            </p>

            {payoutModalError && (
              <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: '#B91C1C', padding: '10px 12px', borderRadius: 8, fontSize: 12.5, fontWeight: 700, marginBottom: 14 }}>
                {payoutModalError}
              </div>
            )}

            <div style={{ background: '#F0FDF4', padding: '16px', borderRadius: 12, border: '1px solid #BBF7D0', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
              {payoutModalWorker.payoutUpi && (
                <UpiQrCode
                  upiId={payoutModalWorker.payoutUpi}
                  payeeName={payoutModalWorker.name}
                  amount={Number(payoutAmount) || payoutModalWorker.walletBalance}
                  note="Visasra Shopper Payout"
                  size={132}
                  onZoom={setZoomImg}
                />
              )}
              <div style={{ flex: 1, minWidth: 180 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#166534', textTransform: 'uppercase' }}>Wallet Balance Due</div>
                <div style={{ fontSize: 24, fontWeight: 800, color: '#15803D' }}>
                  ₹{payoutModalWorker.walletBalance.toLocaleString('en-IN')}
                </div>
                <div style={{ fontSize: 12, color: '#166534', marginTop: 4 }}>
                  UPI: <b>{payoutModalWorker.payoutUpi || 'Not set'}</b>
                  {payoutModalWorker.bankAccountNumber && (
                    <div>
                      Bank: {payoutModalWorker.bankName || 'Bank'} A/C {payoutModalWorker.bankAccountNumber} ({payoutModalWorker.bankIfscCode})
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#092B55', marginBottom: 4 }}>
                Payout Amount (₹)
              </label>
              <input
                type="number"
                min={1}
                max={payoutModalWorker.walletBalance}
                value={payoutAmount}
                onChange={(e) => setPayoutAmount(e.target.value)}
                placeholder={String(payoutModalWorker.walletBalance)}
                style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #CBDBEE', fontSize: 13, fontWeight: 700 }}
              />
            </div>

            <div style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#092B55', marginBottom: 4 }}>
                Bank UTR / Transaction Reference #
              </label>
              <input
                type="text"
                required
                value={payoutUtr}
                onChange={(e) => setPayoutUtr(e.target.value)}
                placeholder="e.g. UTR-20261124-98432"
                style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #CBDBEE', fontSize: 13 }}
              />
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setPayoutModalWorker(null)} className="btn o" style={{ fontSize: 12.5 }}>
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSettlePayout}
                disabled={payoutSubmitting}
                className="btn"
                style={{ background: '#2F7D4A', borderColor: '#2F7D4A', fontSize: 12.5 }}
              >
                {payoutSubmitting ? 'Recording...' : 'Confirm & Mark Paid'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* IMAGE ZOOM LIGHTBOX                                       */}
      {/* ========================================================= */}
      {zoomImg && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.85)',
            zIndex: 100200,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            cursor: 'zoom-out',
          }}
          onClick={() => setZoomImg(null)}
        >
          <LoadingImage
            src={zoomImg}
            alt="Enlarged inspection"
            loadingText="Loading full photo..."
            containerStyle={{ maxWidth: '90vw', maxHeight: '90vh', width: 'min(720px, 90vw)', height: 'min(540px, 85vh)', background: 'rgba(15, 23, 42, 0.9)', borderRadius: 10 }}
            style={{ objectFit: 'contain' }}
          />
        </div>
      )}
      {/* MOBILE BOTTOM NAVIGATION (ONLY VISIBLE ON MOBILE) */}
      <nav className="admin-bottom-nav">
        <button
          className={`admin-bnav-btn ${activeTab === 'orders' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('orders');
            setSearchQuery('');
          }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
            <line x1="3" y1="6" x2="21" y2="6" />
            <path d="M16 10a4 4 0 0 1-8 0" />
          </svg>
          <span>Orders</span>
          {unassignedCount > 0 && <span className="bnav-badge">{unassignedCount}</span>}
        </button>

        <button
          className={`admin-bnav-btn ${activeTab === 'custom_orders' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('custom_orders');
            setSearchQuery('');
          }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3l1.9 4.5L18.5 9l-4.6 1.5L12 15l-1.9-4.5L5.5 9l4.6-1.5L12 3z" />
          </svg>
          <span>Custom</span>
          {customOrders.filter((c) => c.status === 'quote_requested' || c.status === 'changes_requested').length > 0 && (
            <span className="bnav-badge">
              {customOrders.filter((c) => c.status === 'quote_requested' || c.status === 'changes_requested').length}
            </span>
          )}
        </button>

        <button
          className={`admin-bnav-btn ${activeTab === 'shoppers' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('shoppers');
            setSearchQuery('');
          }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          </svg>
          <span>Shoppers</span>
          {(kycPendingCount > 0 || payoutsDueCount > 0) && (
            <span className="bnav-badge">{kycPendingCount + payoutsDueCount}</span>
          )}
        </button>

        <button
          className="admin-bnav-btn"
          onClick={handleLogout}
          style={{ color: '#F87171' }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
          <span>Logout</span>
        </button>
      </nav>
    </div>
  );
}
