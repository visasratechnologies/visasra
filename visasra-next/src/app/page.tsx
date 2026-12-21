'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { loadRazorpayScript, openRazorpayPayment } from '@/lib/razorpay';
import '@/styles/styles.css';
import '@/styles/live.css';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { HomeTab } from '@/components/tabs/HomeTab';
import { CartTab } from '@/components/tabs/CartTab';
import { SlotReviewSummary } from '@/components/tabs/SlotReviewSummary';
import { WalletTab } from '@/components/tabs/WalletTab';
import { ProfileTab } from '@/components/tabs/ProfileTab';
import { OrdersTab } from '@/components/tabs/OrdersTab';
import { AddressesTab } from '@/components/tabs/AddressesTab';
import { ReferralsTab } from '@/components/tabs/ReferralsTab';
import { StoreLinkTab } from '@/components/tabs/StoreLinkTab';
import { CustomisationTab } from '@/components/tabs/CustomisationTab';
import { LoadingSpinner } from '@/components/ui/LoadingImage';
import type { CustomOrder, ReferralSummary } from '@/types/customer';
import { LiveShoppingTab } from '@/components/tabs/LiveShoppingTab';
import { isOrderLiveEligible, isOrderShoppingDone } from '@/lib/orderStatus';
import { OrderPlacedModal } from '@/components/modals/OrderPlacedModal';
import { InsufficientBalanceModal } from '@/components/modals/InsufficientBalanceModal';
import { ReferralPromptScreen } from '@/components/modals/ReferralPromptScreen';
import OrderTrackingModal from '@/components/modals/OrderTrackingModal';
import { compressImageClient } from '@/lib/imageCompression';
import { chime } from '@/lib/chime';
import { resolveItemImage } from '@/lib/placeholders';
import { formatItemBudgetLine, formatRupeeRange, getOrderBudgetRange } from '@/lib/priceFormat';
import {
  PREMIUM_FULL_DAY_DURATION,
  SLOT_DURATIONS,
  SLOT_START_HOURS,
  SLOT_FEES,
  MAX_ITEMS_FOR_1H_SLOT,
  buildSlotDateStrip,
  getAvailableStartHours,
  getMinStartHourForDate,
  getNowInIST,
  getSlotFeeForDuration,
  isDurationAllowedForDate,
  isStartHourValid,
  type SlotDuration,
} from '@/lib/slotSchedule';
import {
  readCatalogCache,
  writeCatalogCache,
  fetchServerCatalogVersion,
  preloadCatalogImages,
} from '@/lib/catalogCache';

// Code-split heavy modals to reduce initial JavaScript payload by ~40%
const CustomizeProductModal = dynamic(() => import('@/components/modals/CustomizeProductModal'), { ssr: false });
const EditBasketItemModal = dynamic(() => import('@/components/modals/EditBasketItemModal'), { ssr: false });
const TripDetailsModal = dynamic(() => import('@/components/modals/TripDetailsModal').then(m => m.TripDetailsModal), { ssr: false });
const RateShopperModal = dynamic(() => import('@/components/modals/RateShopperModal').then(m => m.RateShopperModal), { ssr: false });

interface LiveOption {
  id: string;
  image: string;
  price: number;
  description: string;
  status: string;
}

interface LiveProductItem {
  itemId: string;
  name: string;
  qty: number;
  estMin: number;
  estMax: number;
  status: string;
  approvedAmount?: number;
  rejectionReason?: string | null;
  shopPaymentStatus?: string;
  shopPaymentProof?: string;
  shopPaymentAmount?: number;
  options: LiveOption[];
}

interface LiveSessionDetails {
  slotKey: string;
  status: string;
  stage: string;
  shopper: {
    id: string;
    name: string;
    rating: number;
    ordersDone: number;
    phone: string;
    photo?: string;
  } | null;
  store: {
    name?: string | null;
    address?: string | null;
    lat?: number | null;
    lng?: number | null;
  };
  location: {
    lat: number;
    lng: number;
    updatedAt: number;
    etaMin: number;
  } | null;
  products: LiveProductItem[];
}

interface TrackingStageItem {
  key: string;
  title: string;
  status: string;
  expected?: string;
  note?: string;
  updatedAt?: string;
}

interface TrackingDetails {
  slotKey: string;
  orderNumber?: string;
  orderStatus?: string;
  trackingStage?: string;
  orderType?: string;
  items?: OrderItem[];
  slotDate?: string;
  slotLabel?: string;
  totalAmount?: number;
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
  shippingRequestedAt?: string | Date | null;
  shippingPaidAt?: string | Date | null;
  shippingNote?: string | null;
  shippedAt?: string | Date;
  deliveredAt?: string | Date;
  stages: TrackingStageItem[];
  shopper: {
    name: string;
    rating: number;
    ordersDone: number;
    phone: string;
    photo?: string;
  } | null;
  store: {
    name?: string | null;
    address?: string | null;
    lat?: number | null;
    lng?: number | null;
  };
  workerLocation?: {
    lat: number;
    lng: number;
    stage: string;
    etaMin: number;
  } | null;
}

interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  location?: string;
  avatar?: string;
  walletBalance: number;
  referralCode?: string | null;
  referredByUserId?: string | null;
  referralCodeUsed?: string | null;
  referralPromptCompleted?: boolean;
  ordersCount?: number;
  lastLoginAt?: string | Date;
}

interface ProductType {
  name: string;
  mid?: number;
  high?: number;
  image?: string;
}

interface Product {
  id: string;
  name: string;
  price: number;
  estMin: number;
  estMax: number;
  image: string;
  images?: string[];
  description?: string;
  tag?: string;
  categoryName?: string;
  types?: ProductType[];
}

interface Category {
  id: string;
  slug: string;
  name: string;
  image: string;
  bannerImage?: string | null;
  bannerMobileImage?: string | null;
  group?: string | null;
  desc?: string;
  products: Product[];
}

interface SpecialCategory {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  buttonText: string;
  linkUrl?: string | null;
  image: string;
  mobileImage?: string | null;
  bannerImage?: string | null;
  bannerMobileImage?: string | null;
  bgGradient?: string | null;
  sort: number;
  isActive: boolean;
}

interface CartItem {
  id: string;
  productId?: string;
  name: string;
  qty: number;
  priceMin: number;
  priceMax: number;
  image?: string;
  images?: string[];
  notes?: string;
  sourceType?: 'catalog' | 'mind' | 'online';
  sourceUrl?: string;
  categoryName?: string;
}

interface OrderItem {
  id: string;
  name: string;
  qty: number;
  estMin: number;
  estMax: number;
  image?: string;
  notes?: string;
  sourceType?: string;
  sourceUrl?: string;
  onlinePlatform?: string;
  onlineOrderStatus?: string;
  onlineOrderNumber?: string;
  onlineTrackingNumber?: string;
  status: string;
  approvedAmount?: number;
  rejectionReason?: string | null;
  shopPaymentStatus?: string;
  options: Array<{
    id: string;
    image: string;
    price: number;
    description: string;
    status: string;
  }>;
}

interface Address {
  id: string;
  name: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  region: string;
  zip: string;
  country: string;
  label: 'Home' | 'Office' | 'Other';
}

interface Order {
  id: string;
  orderNumber: string;
  slotKey: string;
  slotDate: string;
  slotWindow: string;
  slotLabel: string;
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
  shippingRequestedAt?: string | Date | null;
  shippingPaidAt?: string | Date | null;
  shippingNote?: string | null;
  shippedAt?: string | Date;
  deliveredAt?: string | Date;
  items: OrderItem[];
  stageHistory?: Array<{
    stageKey: string;
    title?: string;
    status: string;
    expected?: string;
    note?: string;
    updatedAt?: string;
  }>;
  liveSession?: {
    id: string;
    status: string;
    stage: string;
    slotDurationHours?: number;
    onlineStartedAt?: string | null;
    windowEndsAt?: string | null;
    storeName?: string;
    storeAddress?: string;
    storeLat?: number;
    storeLng?: number;
    workerLat?: number;
    workerLng?: number;
    workerEtaMin?: number;
    worker?: {
      id?: string;
      name: string;
      phone: string;
      rating?: number;
      ordersDone?: number;
      photo?: string;
    };
  };
}




export default function CustomerApp() {
  const [mounted, setMounted] = useState<boolean>(false);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
  const [authChecking, setAuthChecking] = useState(false);
  const [pendingReferralCode, setPendingReferralCode] = useState<string>('');
  const [pendingReferrerName, setPendingReferrerName] = useState<string>('');
  const [referralCheckReady, setReferralCheckReady] = useState<boolean>(false);
  const [manualReferralPromptOpen, setManualReferralPromptOpen] = useState<boolean>(false);
  const [referralSummary, setReferralSummary] = useState<ReferralSummary | null>(null);

  const getCustomerToken = () => {
    try {
      return typeof window !== 'undefined' ? localStorage.getItem('visasra_token') : null;
    } catch {
      return null;
    }
  };

  const getAuthHeaders = (targetUser?: Partial<User> | null): Record<string, string> => {
    const t = getCustomerToken();
    const u = targetUser ?? user;
    const headers: Record<string, string> = {};
    if (t) headers['Authorization'] = `Bearer ${t}`;
    if (u?.id) headers['x-user-id'] = u.id;
    if (u?.email) headers['x-user-email'] = u.email;
    return headers;
  };


  const [activeTab, setActiveTab] = useState<'home' | 'categories' | 'webpick' | 'bookslot' | 'customisation' | 'orders' | 'cart' | 'profile' | 'wallet' | 'addresses' | 'referrals' | 'live-shopping'>('home');
  const [user, setUser] = useState<User>({ id: '', name: '', email: '', phone: '', walletBalance: 0 });
  const [cart, setCart] = useState<CartItem[]>([]);

  const cartRef = useRef<CartItem[]>([]);
  const cartRevisionRef = useRef<number>(0);
  const cartSyncChainRef = useRef<Promise<void>>(Promise.resolve());
  const isCartInitializedRef = useRef(false);
  const lastOrdersFetchRef = useRef<number>(0);
  const lastCustomOrdersFetchRef = useRef<number>(0);
  const lastWalletFetchRef = useRef<number>(0);
  const ordersInFlightRef = useRef<Promise<void> | null>(null);
  const customOrdersInFlightRef = useRef<Promise<void> | null>(null);
  const manualLiveSlotSelectedRef = useRef(false);
  const justAuthenticatedUserIdRef = useRef<string | null>(null);

  const createClientCartId = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `cart-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  };

  // Helper to determine storage key scoped to user or guest (v2 purges stale pre-fix caches)
  const getCartStorageKey = (targetUserId?: string | null) => {
    const uid = targetUserId || (user?.id ? user.id : null);
    return uid ? `visasra_cart_v2_${uid}` : 'visasra_cart_v2_guest';
  };

  const getCartDirtyKey = (targetUserId?: string | null) => {
    const uid = targetUserId || (user?.id ? user.id : null);
    return uid ? `visasra_cart_dirty_v2_${uid}` : 'visasra_cart_dirty_v2_guest';
  };

  const purgeLegacyCartStorage = (targetUserId?: string | null) => {
    try {
      localStorage.removeItem('visasra_customer_cart_v1');
      localStorage.removeItem('visasra_customer_cart_guest');
      localStorage.removeItem('visasra_customer_cart_dirty_guest');
      localStorage.removeItem('visasra_customer_active_tab');
      if (targetUserId) {
        localStorage.removeItem(`visasra_customer_cart_${targetUserId}`);
        localStorage.removeItem(`visasra_customer_cart_dirty_${targetUserId}`);
      }
      for (let idx = localStorage.length - 1; idx >= 0; idx--) {
        const k = localStorage.key(idx);
        if (k && (k.startsWith('visasra_customer_cart_') || k.startsWith('visasra_customer_cart_dirty_'))) {
          localStorage.removeItem(k);
        }
      }
    } catch { }
  };

  const broadcastCartToTabs = (items: CartItem[], targetUserId?: string | null) => {
    try {
      if (typeof BroadcastChannel === 'undefined') return;
      const ch = new BroadcastChannel('visasra_cart_sync');
      ch.postMessage({ userId: targetUserId || null, items });
      ch.close();
    } catch { }
  };

  const markCartDirty = (targetUserId?: string | null) => {
    try {
      localStorage.setItem(getCartDirtyKey(targetUserId), String(Date.now()));
    } catch { }
  };

  const clearCartDirty = (targetUserId?: string | null) => {
    try {
      localStorage.removeItem(getCartDirtyKey(targetUserId));
    } catch { }
  };

  // Helper to synchronously persist cart to localStorage scoped to the user
  const persistCartLocally = (newCart: CartItem[], targetUserId?: string | null) => {
    try {
      const key = getCartStorageKey(targetUserId);
      localStorage.setItem(key, JSON.stringify(newCart));
    } catch { }
  };

  // Apply an atomic cart mutation (add | update | remove | replace) and sync cleanly with PostgreSQL
  const commitCartMutation = (
    updater: (current: CartItem[]) => CartItem[],
    op:
      | { kind: 'add'; item: CartItem }
      | { kind: 'update'; item: CartItem }
      | { kind: 'remove'; id: string }
      | { kind: 'replace' },
    targetUser?: Partial<User> | null
  ) => {
    const u = targetUser ?? user;
    const nextCart = updater(cartRef.current);
    const rev = ++cartRevisionRef.current;

    cartRef.current = nextCart;
    setCart(nextCart);
    markCartDirty(u?.id);
    persistCartLocally(nextCart, u?.id);
    broadcastCartToTabs(nextCart, u?.id);

    if (!isLoggedIn || !(u?.id || u?.email)) return;

    const snapshot = nextCart;
    cartSyncChainRef.current = cartSyncChainRef.current.then(async () => {
      try {
        let res: Response;
        if (op.kind === 'add') {
          res = await fetch('/api/cart', {
            method: 'POST',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json', ...getAuthHeaders(u) },
            body: JSON.stringify({ item: op.item }),
          });
        } else if (op.kind === 'update') {
          res = await fetch('/api/cart', {
            method: 'PUT',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json', ...getAuthHeaders(u) },
            body: JSON.stringify({
              id: op.item.id,
              productId: op.item.productId || undefined,
              name: op.item.name,
              qty: op.item.qty,
              priceMin: op.item.priceMin,
              priceMax: op.item.priceMax,
              notes: op.item.notes || '',
              image: op.item.image || '',
              images: op.item.images || [],
              sourceType: op.item.sourceType || 'catalog',
              sourceUrl: op.item.sourceType === 'catalog' ? '' : (op.item.sourceUrl || ''),
              categoryName: op.item.categoryName || '',
            }),
          });
        } else if (op.kind === 'remove') {
          res = await fetch(`/api/cart?id=${encodeURIComponent(op.id)}`, {
            method: 'DELETE',
            cache: 'no-store',
            headers: { ...getAuthHeaders(u) },
          });
        } else {
          res = await fetch('/api/cart', {
            method: 'POST',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json', ...getAuthHeaders(u) },
            body: JSON.stringify({
              action: 'replace',
              items: snapshot,
              userId: u.id,
              email: u.email,
            }),
          });
        }
        if (!res.ok) return;
        const data = await res.json();
        if (data.success && Array.isArray(data.items) && cartRevisionRef.current === rev) {
          cartRef.current = data.items;
          setCart(data.items);
          persistCartLocally(data.items, u.id);
          clearCartDirty(u.id);
          broadcastCartToTabs(data.items, u.id);
        }
      } catch { }
    });
  };

  // Load saved session, active tab & cart on mount (runs strictly client-side post-hydration)
  useEffect(() => {
    try {
      // Purge obsolete v1 cart keys so stale items can never resurface
      purgeLegacyCartStorage();

      // 1. Restore user session only when both saved profile and an auth token exist
      const saved = localStorage.getItem('visasra_customer_session_v1');
      const savedToken = getCustomerToken();
      let restoredUser: User | null = null;
      if (saved && savedToken && savedToken.trim()) {
        const u = JSON.parse(saved);
        if (u && (u.id || u.email)) {
          purgeLegacyCartStorage(u.id);
          if (u.email === 'customer@visasra.com') {
            u.walletBalance = 0;
          } else {
            u.walletBalance = Number(u.walletBalance) || 0;
          }
          restoredUser = u;
          setUser(u);
          if (u.phone) {
            setCustomerPhone(prev => prev || u.phone);
          }
          setIsLoggedIn(true);
          if (
            u.referralPromptCompleted === false &&
            !u.referredByUserId &&
            typeof u.ordersCount === 'number' &&
            u.ordersCount === 0
          ) {
            setReferralCheckReady(true);
          }

          // Fetch authoritative wallet balance from DB
          fetch('/api/wallet', { cache: 'no-store', headers: getAuthHeaders(u) })
            .then((r) => r.json())
            .then((d) => {
              const parsedBalance = Number(d?.balance);
              if (d && d.balance !== undefined && d.balance !== null && Number.isFinite(parsedBalance)) {
                setUser((prev) => {
                  const updated = { ...prev, walletBalance: parsedBalance };
                  try {
                    localStorage.setItem('visasra_customer_session_v1', JSON.stringify(updated));
                  } catch { }
                  return updated;
                });
              }
            })
            .catch(() => { });
        }
      }

      // 2. Restore local cart scoped to the active user (or guest)
      const cartKey = restoredUser?.id ? `visasra_cart_v2_${restoredUser.id}` : 'visasra_cart_v2_guest';
      const savedCart = localStorage.getItem(cartKey);
      if (savedCart) {
        const parsedCart = JSON.parse(savedCart);
        if (Array.isArray(parsedCart) && parsedCart.length > 0) {
          cartRef.current = parsedCart;
          setCart(parsedCart);
        }
      }

      // 3. Restore active tab & referral invite code from URL path, query params, cookie, or localStorage
      const path = typeof window !== 'undefined' ? window.location.pathname.replace(/^\//, '').toLowerCase() : '';
      const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const tabParam = urlParams?.get('tab');

      // Capture referral invite code from ?ref=, cookie, or saved localStorage
      try {
        const refParam = urlParams?.get('ref');
        const cookieMatch = typeof document !== 'undefined' ? document.cookie.match(/visasra_ref=([^;]+)/) : null;
        const rawRef = refParam || (cookieMatch ? decodeURIComponent(cookieMatch[1]) : '') || localStorage.getItem('visasra_pending_ref') || '';
        const cleanRef = rawRef.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
        if (cleanRef) {
          localStorage.setItem('visasra_pending_ref', cleanRef);
          setPendingReferralCode(cleanRef);
          const metaRaw = localStorage.getItem('visasra_pending_ref_meta');
          if (metaRaw) {
            try {
              const meta = JSON.parse(metaRaw);
              if (meta && meta.code === cleanRef && typeof meta.referrerName === 'string' && meta.referrerName.trim()) {
                setPendingReferrerName(meta.referrerName.trim());
              }
            } catch { }
          }
        }
        if (refParam && typeof window !== 'undefined') {
          urlParams?.delete('ref');
          const nextSearch = urlParams?.toString();
          const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`;
          window.history.replaceState({}, '', cleanUrl);
        }
      } catch { }

      // Clear old persistent tab key so closing & reopening browser tab always starts on Home
      try {
        localStorage.removeItem('visasra_customer_active_tab');
      } catch { }

      const pathToTab: Record<string, string> = {
        'uploads': 'bookslot',
        'book-slot': 'bookslot',
        'bookslot': 'bookslot',
        'orders': 'orders',
        'cart': 'cart',
        'wallet': 'wallet',
        'profile': 'profile',
        'referrals': 'referrals',
        'addresses': 'addresses',
        'categories': 'categories',
        'store-link': 'webpick',
        'webpick': 'webpick',
        'customisation': 'customisation',
        'customization': 'customisation',
        'live-shopping': 'live-shopping',
      };

      const stepParam = urlParams?.get('step');
      const savedTab = typeof window !== 'undefined' ? sessionStorage.getItem('visasra_customer_active_tab') : null;
      let resolvedTab = (tabParam && pathToTab[tabParam]) || pathToTab[path] || savedTab;
      if ((path === 'book-slot' || path === 'bookslot') && (stepParam === '2' || stepParam === '3')) {
        resolvedTab = 'cart';
      }
      if (resolvedTab && ['home', 'categories', 'webpick', 'bookslot', 'customisation', 'orders', 'cart', 'profile', 'wallet', 'addresses', 'referrals', 'live-shopping'].includes(resolvedTab)) {
        setActiveTab(resolvedTab as any);
        if (resolvedTab === 'cart' && (stepParam === '2' || stepParam === '3')) {
          setBookingStep(stepParam === '3' ? 3 : 2);
        }
      }

      // 4. Hydrate catalog instantaneously from localStorage cache (0ms on refresh/return)
      const cachedCatalog = readCatalogCache<Category, SpecialCategory>();
      if (cachedCatalog && (cachedCatalog.categories.length > 0 || cachedCatalog.specialCategories.length > 0)) {
        setCategories(cachedCatalog.categories);
        setPopularProducts(computePopularProducts(cachedCatalog.categories));
        setSpecialCategories(cachedCatalog.specialCategories);
        restoreSelectionFromUrl(cachedCatalog.categories, cachedCatalog.specialCategories);
        preloadCatalogImages(collectCatalogImageUrls(cachedCatalog.categories, cachedCatalog.specialCategories));
      }
    } catch (e) {
      console.error('Session/Cart load error', e);
    } finally {
      setAuthChecking(false);
      setMounted(true);
    }
  }, []);

  // Live Auto-Save cart to localStorage + cross-tab sync (protected against initial mount wipe)
  useEffect(() => {
    cartRef.current = cart;
    if (!mounted) return;
    if (!isCartInitializedRef.current) {
      isCartInitializedRef.current = true;
      return;
    }
    persistCartLocally(cart, user?.id);
  }, [cart, mounted, user?.id]);

  // Listen for cart updates from other tabs in the same browser
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel('visasra_cart_sync');
      ch.onmessage = (ev) => {
        const payload = ev.data as { userId?: string | null; items?: CartItem[] } | null;
        if (!payload || !Array.isArray(payload.items)) return;
        const activeUid = user?.id || null;
        if ((payload.userId || null) !== activeUid) return;
        cartRevisionRef.current++;
        cartRef.current = payload.items;
        setCart(payload.items);
        persistCartLocally(payload.items, activeUid);
      };
    } catch { }
    return () => {
      try { ch?.close(); } catch { }
    };
  }, [user?.id]);

  // Keep active tab only for the current open browser tab (resets cleanly to Home when tab is closed & reopened)
  useEffect(() => {
    try {
      sessionStorage.setItem('visasra_customer_active_tab', activeTab);
    } catch { }
  }, [activeTab]);

  // Live Auto-Sync Wallet Balance from PostgreSQL (only on login, throttled focus, or 60s when visible)
  useEffect(() => {
    const syncWallet = (force = false) => {
      if (!isLoggedIn) return;
      const now = Date.now();
      if (!force && now - lastWalletFetchRef.current < 25000) return;
      lastWalletFetchRef.current = now;
      fetch('/api/wallet', { cache: 'no-store', headers: getAuthHeaders() })
        .then((r) => r.json())
        .then((d) => {
          const parsedBalance = Number(d?.balance);
          if (d && d.balance !== undefined && d.balance !== null && Number.isFinite(parsedBalance)) {
            setUser((prev) => {
              if (Number(prev.walletBalance) !== parsedBalance) {
                const updated = { ...prev, walletBalance: parsedBalance };
                try {
                  localStorage.setItem('visasra_customer_session_v1', JSON.stringify(updated));
                } catch { }
                return updated;
              }
              return prev;
            });
          }
          if (d && Array.isArray(d.transactions)) {
            setWalletTransactions(d.transactions);
          }
        })
        .catch(() => { });
    };

    if (!isLoggedIn || !user.email) return;

    syncWallet(true);
    const onFocusSync = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      syncWallet(false);
    };
    window.addEventListener('focus', onFocusSync);
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      syncWallet(true);
    }, 60000);
    return () => {
      window.removeEventListener('focus', onFocusSync);
      clearInterval(interval);
    };
  }, [isLoggedIn, user.email]);

  const handleAuthSuccess = (
    authUser: User,
    token?: string,
    fullPhone?: string,
    appliedReferral?: { referrerName?: string; referralCodeUsed?: string } | null
  ) => {
    const normalizedUser = { ...authUser, walletBalance: Number(authUser.walletBalance) || 0 };
    justAuthenticatedUserIdRef.current = normalizedUser.id || null;
    setUser(normalizedUser);
    if (fullPhone) {
      setCustomerPhone(fullPhone);
    }
    setIsLoggedIn(true);
    setActiveTab(prev => (prev === 'cart' || prev === 'bookslot' || prev === 'customisation' ? prev : 'home'));
    try {
      localStorage.setItem('visasra_customer_session_v1', JSON.stringify(normalizedUser));
      if (token) localStorage.setItem('visasra_token', token);
      if (appliedReferral?.referralCodeUsed || normalizedUser.referredByUserId) {
        localStorage.removeItem('visasra_pending_ref');
        localStorage.removeItem('visasra_pending_ref_meta');
        document.cookie = 'visasra_ref=; Path=/; Max-Age=0; SameSite=Lax';
        setPendingReferralCode('');
        setPendingReferrerName('');
      }
    } catch { }
    if (appliedReferral?.referrerName) {
      showToast(`Welcome, ${normalizedUser.name || 'Customer'}! Invited by ${appliedReferral.referrerName}`);
    } else {
      showToast(`Welcome back, ${normalizedUser.name || 'Customer'}!`);
    }
    setReferralCheckReady(true);
    setManualReferralPromptOpen(false);
    loadData(normalizedUser, true);
    fetchReferralSummary(normalizedUser);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleLogout = () => {
    if (user?.id) {
      localStorage.removeItem(`visasra_cart_v2_${user.id}`);
      clearCartDirty(user.id);
    }
    purgeLegacyCartStorage(user?.id);
    localStorage.removeItem('visasra_customer_session_v1');
    localStorage.removeItem('visasra_token');
    localStorage.removeItem('visasra_cart_v2_guest');
    localStorage.removeItem('visasra_cart_dirty_v2_guest');
    broadcastCartToTabs([], user?.id);
    setIsLoggedIn(false);
    setUser({
      id: '',
      name: '',
      email: '',
      phone: '',
      walletBalance: 0,
    });
    setOrders([]);
    setCustomOrders([]);
    cartRevisionRef.current++;
    cartRef.current = [];
    setCart([]);
    setReferralCheckReady(false);
    setManualReferralPromptOpen(false);
    setReferralSummary(null);
    setActiveTab('home');
    showToast('Signed out of Visasra');
  };

  const [categories, setCategories] = useState<Category[]>([]);
  const [specialCategories, setSpecialCategories] = useState<SpecialCategory[]>([]);
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<string>('all');
  const [popularProducts, setPopularProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customOrders, setCustomOrders] = useState<CustomOrder[]>([]);
  const [customOrdersLoading, setCustomOrdersLoading] = useState<boolean>(false);
  const [customSubView, setCustomSubView] = useState<'form' | 'requests'>('form');
  const [customOrderFocusId, setCustomOrderFocusId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  // Saved Delivery Addresses & Customer Mobile Number
  const [savedAddresses, setSavedAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [isAddingAddress, setIsAddingAddress] = useState(false);
  const [addressForm, setAddressForm] = useState<Omit<Address, 'id'>>({
    name: '',
    phone: '',
    line1: '',
    line2: '',
    city: '',
    region: '',
    zip: '',
    country: 'India',
    label: 'Home',
  });

  // Checkout Step State inside Cart (1: Review Cart -> 2: Delivery & Contact -> 3: Slot & Pay)
  const [bookingStep, setBookingStep] = useState<1 | 2 | 3>(1);

  const goToBookingStep = (step: 1 | 2 | 3, pushToHistory = true) => {
    scrollContentToTop();
    if (step === 2 && savedAddresses.length === 0) {
      setIsAddingAddress(true);
    }
    setBookingStep(step);
    if (step > 1 && activeTab !== 'cart') {
      setActiveTab('cart');
    }
    if (pushToHistory && typeof window !== 'undefined') {
      window.history.pushState(
        { tab: 'cart', bookingStep: step, catId: null, prodId: null },
        '',
        step === 1 ? '/cart' : `/cart?step=${step}`
      );
    }
  };
  const [isPremiumSlotMode, setIsPremiumSlotMode] = useState<boolean>(false);
  const [slotDuration, setSlotDuration] = useState<SlotDuration>(3);
  const [slotClockMs, setSlotClockMs] = useState<number>(() => Date.now());
  const istNow = getNowInIST(new Date(slotClockMs));
  const availableDates = buildSlotDateStrip(cart.length, new Date(slotClockMs), 5, isPremiumSlotMode);
  const [selectedDate, setSelectedDate] = useState<string>(() => buildSlotDateStrip(0)[0]?.date || getNowInIST().dateIso);
  const [selectedStartHour, setSelectedStartHour] = useState<number>(11);
  const [selectedSlotWindow, setSelectedSlotWindow] = useState('11:00 AM – 2:00 PM (IST)');
  const [itemRequirement, setItemRequirement] = useState('');
  const [showTripDetailsModal, setShowTripDetailsModal] = useState(false);

  // Restore Premium Full-Day Slot state within current browser tab if customer stepped away to add items
  useEffect(() => {
    try {
      if (sessionStorage.getItem('visasra_premium_slot_mode') === '1') {
        setIsPremiumSlotMode(true);
        setSlotDuration(PREMIUM_FULL_DAY_DURATION);
        setSelectedStartHour(11);
        setSelectedSlotWindow('11:00 AM – 9:00 PM (IST)');
      }
    } catch { }
  }, []);

  // Operating Hours Window: 11:00 AM to 9:00 PM (IST)
  const formatHour12 = (h: number): string => {
    const period = h >= 12 ? 'PM' : 'AM';
    const hour = h % 12 === 0 ? 12 : h % 12;
    return `${hour}:00 ${period}`;
  };

  const formatHourShort = (h: number): string => {
    const period = h >= 12 ? 'PM' : 'AM';
    const hour = h % 12 === 0 ? 12 : h % 12;
    return `${hour} ${period}`;
  };

  const calculateSlotWindow = (startHour: number, duration: SlotDuration): string => {
    const endHour = startHour + duration;
    return `${formatHour12(startHour)} – ${formatHour12(endHour)} (IST)`;
  };

  // Refresh IST clock on Step 3 & auto-adjust invalid Today durations/start times
  useEffect(() => {
    if (activeTab !== 'cart' || bookingStep !== 3) return;
    setSlotClockMs(Date.now());
    const timer = setInterval(() => setSlotClockMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [activeTab, bookingStep]);

  useEffect(() => {
    const nowDt = new Date(slotClockMs);
    const strip = buildSlotDateStrip(cart.length, nowDt, 5, isPremiumSlotMode);
    const minValidDate = strip[0]?.date || getNowInIST(nowDt).dateIso;

    let effDate = selectedDate;
    if (!effDate || effDate < minValidDate) {
      effDate = minValidDate;
      setSelectedDate(effDate);
    } else if (
      effDate === getNowInIST(nowDt).dateIso &&
      !(isPremiumSlotMode
        ? isDurationAllowedForDate(effDate, PREMIUM_FULL_DAY_DURATION, cart.length, nowDt).allowed
        : SLOT_DURATIONS.some((d) => isDurationAllowedForDate(effDate, d, cart.length, nowDt).allowed))
    ) {
      effDate = minValidDate;
      setSelectedDate(effDate);
    }

    if (isPremiumSlotMode) {
      if (slotDuration !== PREMIUM_FULL_DAY_DURATION) {
        setSlotDuration(PREMIUM_FULL_DAY_DURATION);
      }
      if (selectedStartHour !== 11) {
        setSelectedStartHour(11);
      }
      const premiumWin = calculateSlotWindow(11, PREMIUM_FULL_DAY_DURATION);
      if (premiumWin !== selectedSlotWindow) {
        setSelectedSlotWindow(premiumWin);
      }
      return;
    }

    let effDuration = slotDuration === PREMIUM_FULL_DAY_DURATION ? 3 : slotDuration;
    if (effDuration !== slotDuration) {
      setSlotDuration(effDuration);
    }
    if (!isDurationAllowedForDate(effDate, effDuration, cart.length, nowDt).allowed) {
      const fallbackDur =
        ([2, 3, 1, 5] as SlotDuration[]).find((d) =>
          isDurationAllowedForDate(effDate, d, cart.length, nowDt).allowed
        ) || 3;
      effDuration = fallbackDur;
      setSlotDuration(fallbackDur);
    }

    const validHours = getAvailableStartHours(effDate, effDuration, nowDt);
    if (validHours.length > 0) {
      const effStart = validHours.includes(selectedStartHour) ? selectedStartHour : validHours[0];
      if (effStart !== selectedStartHour) {
        setSelectedStartHour(effStart);
      }
      const nextWin = calculateSlotWindow(effStart, effDuration);
      if (nextWin !== selectedSlotWindow) {
        setSelectedSlotWindow(nextWin);
      }
    }
  }, [slotClockMs, selectedDate, slotDuration, selectedStartHour, cart.length, isPremiumSlotMode]);

  // Source Type 2: Customize Product (What's on your mind)
  const [customTitle, setCustomTitle] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [customStoreLocation, setCustomStoreLocation] = useState('');
  const [customMin, setCustomMin] = useState<string>('1500');
  const [customMax, setCustomMax] = useState<string>('4500');
  const [customQty, setCustomQty] = useState<string>('1');
  const [customImg, setCustomImg] = useState<string>('');
  const [customImgs, setCustomImgs] = useState<string[]>([]);

  // Source Type 3: Online Platform Item
  const [onlineUrl, setOnlineUrl] = useState('');
  const [onlinePlatform, setOnlinePlatform] = useState('Amazon.in');
  const [onlineTitle, setOnlineTitle] = useState('');
  const [onlinePrice, setOnlinePrice] = useState<string>('2499');
  const [onlineImg, setOnlineImg] = useState('');
  const [onlineImgs, setOnlineImgs] = useState<string[]>([]);
  const [onlineNotes, setOnlineNotes] = useState('');

  // Editing Cart / Sourcing Item State
  const [editingCartItem, setEditingCartItem] = useState<CartItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editMin, setEditMin] = useState('');
  const [editMax, setEditMax] = useState('');
  const [editQty, setEditQty] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editImgs, setEditImgs] = useState<string[]>([]);

  // Category & Product Customization UX (4-tier: Special Category -> Category -> Subcategory/Product -> Types)
  const [selectedSpecialForView, setSelectedSpecialForView] = useState<SpecialCategory | null>(null);
  const [specialOpenedFromHome, setSpecialOpenedFromHome] = useState(false);
  const [specialSearchQuery, setSpecialSearchQuery] = useState('');
  const [selectedCategoryForView, setSelectedCategoryForView] = useState<Category | null>(null);
  const [selectedProductForTypes, setSelectedProductForTypes] = useState<Product | null>(null);
  const [catSearchQuery, setCatSearchQuery] = useState('');
  const [typeSearchQuery, setTypeSearchQuery] = useState('');
  const [customizingProduct, setCustomizingProduct] = useState<Product | null>(null);
  const [customizingQty, setCustomizingQty] = useState(1);
  const [customizingNotes, setCustomizingNotes] = useState('');
  const [customizingImg, setCustomizingImg] = useState('');
  const [customizingImgs, setCustomizingImgs] = useState<string[]>([]);
  const [activeProductPhotoIdx, setActiveProductPhotoIdx] = useState(0);

  // Wallet Top-Up State
  const [customTopupAmt, setCustomTopupAmt] = useState('2500');
  const [selectedQuickAmt, setSelectedQuickAmt] = useState<number | null>(2500);

  // Central Navigation & History Handler
  const scrollContentToTop = () => {
    if (typeof window === 'undefined') return;
    const reset = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      document.querySelectorAll<HTMLElement>('.screen, .screens, #app').forEach((el) => {
        if (el.scrollTop !== 0) el.scrollTop = 0;
      });
    };
    reset();
    window.requestAnimationFrame(() => {
      reset();
    });
  };

  const lastNavViewKeyRef = useRef<string>('');
  useEffect(() => {
    const viewKey = [
      activeTab,
      activeTab === 'cart' ? String(bookingStep) : '',
      selectedSpecialForView?.slug || selectedSpecialForView?.id || '',
      selectedCategoryForView?.id || '',
      selectedProductForTypes?.id || '',
    ].join('|');
    if (lastNavViewKeyRef.current === viewKey) return;
    lastNavViewKeyRef.current = viewKey;
    scrollContentToTop();
  }, [
    activeTab,
    bookingStep,
    selectedSpecialForView?.slug,
    selectedSpecialForView?.id,
    selectedCategoryForView?.id,
    selectedProductForTypes?.id,
  ]);

  const navigateToTab = (tab: typeof activeTab, pushToHistory = true) => {
    scrollContentToTop();
    setOrderPlacedSuccess(null);
    setActiveTab(tab);
    if (tab === 'cart') {
      setBookingStep(1);
    }
    setSelectedSpecialForView(null);
    setSpecialOpenedFromHome(false);
    setSpecialSearchQuery('');
    setSelectedCategoryForView(null);
    setSelectedProductForTypes(null);
    if (pushToHistory && typeof window !== 'undefined') {
      const tabToPath: Record<string, string> = {
        home: '/',
        categories: '/categories',
        webpick: '/store-link',
        bookslot: '/uploads',
        customisation: '/customisation',
        orders: '/orders',
        cart: '/cart',
        wallet: '/wallet',
        profile: '/profile',
        referrals: '/referrals',
        addresses: '/addresses',
        'live-shopping': '/live-shopping',
      };
      const targetPath = tabToPath[tab] || '/';
      window.history.pushState(
        { tab, bookingStep: tab === 'cart' ? 1 : undefined, specialSlug: null, fromHome: false, catId: null, prodId: null },
        '',
        targetPath
      );
    }
  };

  const isWebpickSpecial = (slug?: string | null, title?: string | null) =>
    /web[\s_-]?pick|store[\s_-]?link/i.test(`${slug || ''} ${title || ''}`);

  const isCustomizationSpecial = (slug?: string | null, title?: string | null) =>
    /customi[sz]ation|custom.?order|go.?to.?shop/i.test(`${slug || ''} ${title || ''}`);

  const isPremiumSlotSpecial = (slug?: string | null, title?: string | null) =>
    /premium[\s_-]?slot|full[\s_-]?day.?slot/i.test(`${slug || ''} ${title || ''}`);

  const activatePremiumSlotMode = (pushToHistory = true) => {
    const nowDt = new Date();
    setSlotClockMs(nowDt.getTime());
    setIsPremiumSlotMode(true);
    setSlotDuration(PREMIUM_FULL_DAY_DURATION);
    setSelectedStartHour(11);
    setSelectedSlotWindow(calculateSlotWindow(11, PREMIUM_FULL_DAY_DURATION));
    const premiumDates = buildSlotDateStrip(cart.length, nowDt, 5, true);
    if (premiumDates[0]?.date) {
      setSelectedDate(premiumDates[0].date);
    }
    try {
      sessionStorage.setItem('visasra_premium_slot_mode', '1');
    } catch { }

    if (cart.length === 0) {
      goToBookingStep(1, pushToHistory);
      showToast('Premium Full-Day Slot (11 AM – 9 PM · ₹1,100) selected — add your items to book');
      return;
    }

    const activeAddress = savedAddresses.find(a => a.id === selectedAddressId) || savedAddresses[0];
    const contactPhone = customerPhone.trim() || activeAddress?.phone || user.phone || '';
    if (activeAddress && contactPhone) {
      goToBookingStep(3, pushToHistory);
    } else {
      goToBookingStep(2, pushToHistory);
    }
  };

  const exitPremiumSlotMode = () => {
    const nowDt = new Date();
    setSlotClockMs(nowDt.getTime());
    setIsPremiumSlotMode(false);
    setSlotDuration(3);
    const stdDates = buildSlotDateStrip(cart.length, nowDt, 5, false);
    const targetDate = stdDates[0]?.date || getNowInIST(nowDt).dateIso;
    setSelectedDate(targetDate);
    const validHours = getAvailableStartHours(targetDate, 3, nowDt);
    const startH = validHours[0] ?? 11;
    setSelectedStartHour(startH);
    setSelectedSlotWindow(calculateSlotWindow(startH, 3));
    try {
      sessionStorage.removeItem('visasra_premium_slot_mode');
    } catch { }
  };

  const handleSelectSpecialCategory = (sc: SpecialCategory, fromHome = false, pushToHistory = true) => {
    if (isWebpickSpecial(sc.slug, sc.title)) {
      navigateToTab('webpick', pushToHistory);
      return;
    }
    if (isCustomizationSpecial(sc.slug, sc.title)) {
      setCustomSubView('form');
      setCustomOrderFocusId(null);
      navigateToTab('customisation', pushToHistory);
      return;
    }
    if (isPremiumSlotSpecial(sc.slug, sc.title)) {
      activatePremiumSlotMode(pushToHistory);
      return;
    }
    scrollContentToTop();
    setSelectedSpecialForView(sc);
    setSpecialOpenedFromHome(fromHome);
    setSpecialSearchQuery('');
    setSelectedCategoryForView(null);
    setSelectedProductForTypes(null);
    setActiveTab('categories');
    if (pushToHistory && typeof window !== 'undefined') {
      window.history.pushState(
        { tab: 'categories', specialSlug: sc.slug, fromHome, catId: null, prodId: null },
        '',
        fromHome ? `/?special=${encodeURIComponent(sc.slug)}` : `/categories?special=${encodeURIComponent(sc.slug)}`
      );
    }
  };

  const handleSelectCategory = (c: Category, pushToHistory = true, clearSpecial = true) => {
    if (isPremiumSlotSpecial(c.slug, c.name)) {
      activatePremiumSlotMode(pushToHistory);
      return;
    }
    scrollContentToTop();
    if (clearSpecial) {
      setSelectedSpecialForView(null);
      setSpecialOpenedFromHome(false);
      setSpecialSearchQuery('');
    }
    setSelectedCategoryForView(c);
    setSelectedProductForTypes(null);
    setCatSearchQuery('');
    setActiveTab('categories');
    if (pushToHistory && typeof window !== 'undefined') {
      const activeSpecialSlug = clearSpecial ? null : (selectedSpecialForView?.slug || null);
      const activeFromHome = clearSpecial ? false : specialOpenedFromHome;
      window.history.pushState(
        { tab: 'categories', specialSlug: activeSpecialSlug, fromHome: activeFromHome, catId: c.id, catSlug: c.slug, prodId: null },
        '',
        `/categories?cat=${encodeURIComponent(c.slug || c.id)}`
      );
    }
  };

  const handleSelectProductForTypes = (p: Product, pushToHistory = true) => {
    scrollContentToTop();
    setSelectedProductForTypes(p);
    setTypeSearchQuery('');
    if (pushToHistory && typeof window !== 'undefined' && selectedCategoryForView) {
      window.history.pushState(
        {
          tab: 'categories',
          specialSlug: selectedSpecialForView?.slug || null,
          fromHome: specialOpenedFromHome,
          catId: selectedCategoryForView.id,
          catSlug: selectedCategoryForView.slug,
          prodId: p.id,
        },
        '',
        `/categories?cat=${encodeURIComponent(selectedCategoryForView.slug || selectedCategoryForView.id)}&item=${encodeURIComponent(p.id)}`
      );
    }
  };

  const handleGoBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      window.history.back();
    } else {
      // Fallback if opened without browser history
      if (selectedProductForTypes) {
        setSelectedProductForTypes(null);
        setTypeSearchQuery('');
      } else if (selectedCategoryForView) {
        setSelectedCategoryForView(null);
        setCatSearchQuery('');
      } else if (selectedSpecialForView) {
        const wasFromHome = specialOpenedFromHome;
        setSelectedSpecialForView(null);
        setSpecialOpenedFromHome(false);
        setSpecialSearchQuery('');
        if (wasFromHome) {
          navigateToTab('home', false);
        }
      } else if (activeTab !== 'home') {
        navigateToTab('home', false);
      }
    }
  };

  // Synchronize browser history and handle mobile/browser back button
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Anchor initial state on load if not set
    if (!window.history.state) {
      window.history.replaceState({ tab: activeTab, specialSlug: null, fromHome: false, catId: null, prodId: null }, '', window.location.pathname);
    }

    const handlePopState = (e: PopStateEvent) => {
      const state = e.state;
      if (state && state.tab) {
        setActiveTab(state.tab);
        if (state.tab === 'categories') {
          if (state.specialSlug) {
            const sc = specialCategories.find((s) => s.slug === state.specialSlug);
            setSelectedSpecialForView(sc || null);
            setSpecialOpenedFromHome(Boolean(state.fromHome));
          } else {
            setSelectedSpecialForView(null);
            setSpecialOpenedFromHome(false);
          }

          if (state.prodId && state.catId) {
            const cat = categories.find((c) => c.id === state.catId || c.slug === state.catSlug);
            if (cat) {
              setSelectedCategoryForView(cat);
              const prod = (cat.products || []).find((p) => p.id === state.prodId);
              setSelectedProductForTypes(prod || null);
            }
          } else if (state.catId) {
            const cat = categories.find((c) => c.id === state.catId || c.slug === state.catSlug);
            setSelectedCategoryForView(cat || null);
            setSelectedProductForTypes(null);
          } else {
            setSelectedCategoryForView(null);
            setSelectedProductForTypes(null);
          }
        } else if (state.tab === 'cart') {
          setSelectedSpecialForView(null);
          setSpecialOpenedFromHome(false);
          setSelectedCategoryForView(null);
          setSelectedProductForTypes(null);
          setBookingStep((state.bookingStep as 1 | 2 | 3) || 1);
        } else if (state.tab === 'bookslot') {
          setSelectedSpecialForView(null);
          setSpecialOpenedFromHome(false);
          setSelectedCategoryForView(null);
          setSelectedProductForTypes(null);
        } else {
          setSelectedSpecialForView(null);
          setSpecialOpenedFromHome(false);
          setSelectedCategoryForView(null);
          setSelectedProductForTypes(null);
        }
      } else {
        // Pushed back to the beginning of the site
        if (selectedProductForTypes) {
          setSelectedProductForTypes(null);
          setTypeSearchQuery('');
        } else if (selectedCategoryForView) {
          setSelectedCategoryForView(null);
          setCatSearchQuery('');
        } else if (selectedSpecialForView) {
          const wasFromHome = specialOpenedFromHome;
          setSelectedSpecialForView(null);
          setSpecialOpenedFromHome(false);
          setSpecialSearchQuery('');
          if (wasFromHome) setActiveTab('home');
        } else if (activeTab === 'cart' && bookingStep > 1) {
          setBookingStep(prev => (prev === 3 ? 2 : 1));
        } else if (activeTab !== 'home') {
          setActiveTab('home');
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [categories, specialCategories, activeTab, selectedSpecialForView, specialOpenedFromHome, selectedCategoryForView, selectedProductForTypes]);

  // Product & Sub-type Image Resolution Helpers
  const productSlug = (name: string) => {
    return name.toLowerCase().replace(/['\u2019]/g, '').replace(/&/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  };

  const getProductImg = (catSlug: string, prodName?: string, fallbackImg?: string) => {
    if (fallbackImg) return fallbackImg;
    const cleanCat = productSlug(catSlug);
    if (prodName) {
      const cleanProd = productSlug(prodName);
      return `/images/products/${cleanCat}/${cleanProd}.jpg`;
    }
    return `/images/categories/${cleanCat}.jpg`;
  };

  const getTypeImg = (catSlug: string, prodName: string, typeName: string) => {
    const cleanCat = productSlug(catSlug);
    const cleanProd = productSlug(prodName);
    const cleanType = productSlug(typeName);
    return `/images/products/${cleanCat}/${cleanProd}/${cleanType}.jpg`;
  };

  // Search Bar Interaction
  const [searchFocused, setSearchFocused] = useState(false);

  // Modals
  const [liveSessionSlot, setLiveSessionSlot] = useState<string | null>(null);
  const [liveSessionData, setLiveSessionData] = useState<LiveSessionDetails | null>(null);
  const [liveSessionLoading, setLiveSessionLoading] = useState(false);

  const [trackOrderSlot, setTrackOrderSlot] = useState<string | null>(null);
  const [trackingData, setTrackingData] = useState<TrackingDetails | null>(null);
  const [trackingLoading, setTrackingLoading] = useState(false);

  const [toastMsg, setToastMsg] = useState('');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const customDateInputRef = useRef<HTMLInputElement>(null);
  const [insufficientBalanceModal, setInsufficientBalanceModal] = useState<{
    itemId: string;
    optionId: string;
    itemName: string;
    itemImage?: string;
    price: number;
    qty: number;
    requiredAmount: number;
    currentBalance: number;
    shortfall: number;
  } | null>(null);

  const [walletTransactions, setWalletTransactions] = useState<Array<{
    id: string;
    type: string;
    amount: number;
    note: string;
    date: string;
  }>>([]);

  // Booking Confirmation, Loading & Celebration States
  const [isBooking, setIsBooking] = useState(false);
  const [orderPlacedSuccess, setOrderPlacedSuccess] = useState<Order | null>(null);

  // Button expression & instant feedback states
  const [addedFeedbackId, setAddedFeedbackId] = useState<string | null>(null);
  const [isAddingBasket, setIsAddingBasket] = useState(false);
  const [customAddedFeedback, setCustomAddedFeedback] = useState(false);
  const [onlineAddedFeedback, setOnlineAddedFeedback] = useState(false);

  // Worker Review & Rating Modal
  const [ratingModalOrder, setRatingModalOrder] = useState<Order | null>(null);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState<string>('');
  const [submittingReview, setSubmittingReview] = useState<boolean>(false);

  const handleSubmitReview = async () => {
    if (!ratingModalOrder || !ratingModalOrder.liveSession?.worker?.id) return;
    setSubmittingReview(true);
    try {
      const res = await fetch('/api/worker/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          email: user.email,
          workerId: ratingModalOrder.liveSession.worker.id,
          orderId: ratingModalOrder.id,
          rating: reviewRating,
          comment: reviewComment,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('Thank you! Your rating and review have been saved.');
        setRatingModalOrder(null);
        setReviewComment('');
        setReviewRating(5);
      } else {
        showToast(data.error || 'Failed to submit review');
      }
    } catch {
      showToast('Failed to submit review');
    } finally {
      setSubmittingReview(false);
    }
  };

  // Image Upload State & Handlers (Direct Cloudflare Sync / Local Fallback)
  const [uploadingImage, setUploadingImage] = useState(false);
  const handleFileUpload = async (file: File): Promise<string | null> => {
    try {
      setUploadingImage(true);
      // Client-side off-screen canvas downscaling to 1280px WebP (reduces 6MB camera raw to ~140KB)
      const compressedFile = await compressImageClient(file, { maxDimension: 1280, quality: 0.82 });
      const fd = new FormData();
      fd.append('file', compressedFile);
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (data.success && data.url) {
        showToast('Photo uploaded successfully!');
        return data.url;
      } else {
        showToast(data.error || 'Upload failed');
        return null;
      }
    } catch {
      showToast('Image upload failed');
      return null;
    } finally {
      setUploadingImage(false);
    }
  };

  // Reusable Image Upload Dropzone Component Function
  const renderImageUploadBox = (
    currentUrl: string,
    onUrlChange: (url: string) => void,
    label: string = 'Reference Photo / Image'
  ) => (
    <div style={{ marginBottom: 14 }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: '#0B192E', display: 'block', marginBottom: 5 }}>
        {label}
      </span>
      {currentUrl ? (
        <div className="image-upload-dropzone has-file">
          <div className="image-upload-preview">
            <img src={currentUrl} alt="Preview" className="iup-thumb" onError={() => onUrlChange('')} />
            <div className="iup-meta">
              <div className="iup-name">{currentUrl.split('/').pop() || 'Uploaded Photo'}</div>
              <div className="iup-status">✓ Photo Ready (Stored Securely)</div>
            </div>
            <button
              type="button"
              className="iup-remove-btn"
              onClick={() => onUrlChange('')}
            >
              ✕ Remove
            </button>
          </div>
        </div>
      ) : (
        <label className="image-upload-dropzone" style={{ display: 'block' }}>
          <input
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            disabled={uploadingImage}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) {
                const uploadedUrl = await handleFileUpload(file);
                if (uploadedUrl) onUrlChange(uploadedUrl);
              }
            }}
          />
          <div className="iud-content">
            {uploadingImage ? (
              <LoadingSpinner size={24} color="#0A3A6B" />
            ) : (
              <svg className="iud-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
            )}
            <div className="iud-title">
              {uploadingImage ? 'Uploading photo...' : 'Click to Upload Photo or Drag & Drop'}
            </div>
            <div className="iud-sub">Take photo from camera or pick JPG, PNG, WEBP from device</div>
          </div>
        </label>
      )}
    </div>
  );

  // Reusable Multi-Image Upload Dropzone Component Function (Supports up to 4 Photos)
  const renderMultiImageUploadBox = (
    images: string[],
    onImagesChange: (urls: string[]) => void,
    label: string = 'Reference Photos (Up to 4 Photos)',
    sublabel: string = 'Add up to 4 photos to help your personal shopper find the exact product'
  ) => (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: '#0B192E' }}>
          {label}
        </span>
        <span style={{ fontSize: 11, fontWeight: 800, color: images.length >= 4 ? '#16A34A' : '#2563EB', background: images.length >= 4 ? '#DCFCE7' : '#EFF6FF', padding: '2px 8px', borderRadius: 6 }}>
          {images.length}/4 Photos
        </span>
      </div>
      <div style={{ fontSize: 11.5, color: '#64748B', marginBottom: 10 }}>
        {sublabel}
      </div>

      <div className="multi-photo-grid">
        {images.map((imgUrl, idx) => (
          <div key={idx} className="multi-photo-card">
            <img src={imgUrl} alt={`Photo ${idx + 1}`} className="mpc-img" />
            <span className="mpc-badge">{idx === 0 ? 'Main Photo' : `Pic #${idx + 1}`}</span>
            <button
              type="button"
              className="mpc-remove-btn"
              title="Remove photo"
              onClick={() => {
                onImagesChange(images.filter((_, i) => i !== idx));
              }}
            >
              ✕
            </button>
          </div>
        ))}

        {images.length < 4 && (
          <label className="multi-photo-add-slot">
            <input
              type="file"
              accept="image/*"
              multiple
              style={{ display: 'none' }}
              disabled={uploadingImage}
              onChange={async (e) => {
                const files = Array.from(e.target.files || []);
                if (!files.length) return;
                const remainingSlots = 4 - images.length;
                const toUpload = files.slice(0, remainingSlots);
                let currentList = [...images];
                for (const f of toUpload) {
                  const uploadedUrl = await handleFileUpload(f);
                  if (uploadedUrl) {
                    currentList = [...currentList, uploadedUrl];
                  }
                }
                onImagesChange(currentList.slice(0, 4));
                e.target.value = '';
              }}
            />
            <div className="mpas-content">
              {uploadingImage ? (
                <LoadingSpinner size={22} color="#2563EB" />
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ width: 22, height: 22, color: '#2563EB' }}>
                  <path d="M12 5v14M5 12h14" />
                </svg>
              )}
              <div style={{ fontSize: 12, fontWeight: 800, marginTop: 4, color: '#0F172A' }}>
                {uploadingImage ? 'Uploading photo...' : `+ Add Photo (${images.length}/4)`}
              </div>
              <div style={{ fontSize: 10, color: '#94A3B8' }}>Select image or take photo</div>
            </div>
          </label>
        )}
      </div>
    </div>
  );

  // Live Chat Messenger State
  const [liveChatMessages, setLiveChatMessages] = useState<Array<{ id: string; sender: 'shopper' | 'customer'; text: string; time: string }>>([]);
  const [liveChatInput, setLiveChatInput] = useState('');
  const handleSendLiveMessage = () => {
    if (!liveChatInput.trim()) return;
    setLiveChatMessages(prev => [
      ...prev,
      {
        id: `m_${Date.now()}`,
        sender: 'customer',
        text: liveChatInput.trim(),
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    setLiveChatInput('');
    showToast('Message sent to ground shopper');
  };

  const pickBestLiveSlot = (orderList: Order[]): string | null => {
    const candidates = orderList.filter((o) => isOrderLiveEligible(o));
    if (candidates.length === 0) return null;

    const scoreOrder = (o: Order): number => {
      let score = 0;
      const stage = o.liveSession?.stage || '';
      const hasOptions = Boolean(
        o.items?.some(
          (it) =>
            (it.options && it.options.length > 0) ||
            ['options_ready', 'approved', 'needs_options', 'purchased'].includes(it.status)
        )
      );
      if (hasOptions) score += 100;
      if (
        o.liveSession?.status === 'live' ||
        Boolean(o.liveSession?.onlineStartedAt) ||
        o.status === 'shopping' ||
        o.trackingStage === 'shopping' ||
        ['shopping', 'heading_to_store'].includes(stage)
      ) {
        score += 50;
      }
      if (o.trackingStage === 'worker_assigned' || Boolean(o.liveSession?.worker)) score += 10;
      return score;
    };

    const sorted = [...candidates].sort((a, b) => scoreOrder(b) - scoreOrder(a));
    return sorted[0]?.slotKey || null;
  };

  const fetchLiveSession = async (slotKey: string) => {
    try {
      const res = await fetch(`/api/live/${encodeURIComponent(slotKey)}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (res.ok) {
        const data = await res.json();
        setLiveSessionData(data);
      }
    } catch (err) {
      console.error('Error fetching live session:', err);
    }
  };

  const fetchTracking = async (slotKey: string) => {
    try {
      const res = await fetch(`/api/tracking/${encodeURIComponent(slotKey)}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        setTrackingData(data);
      }
    } catch (err) {
      console.error('Error fetching tracking:', err);
    }
  };

  const handleTrackOrder = (slotKey: string, initialOrder?: Order) => {
    // 1. Immediately hydrate tracking data synchronously from in-memory orders (0ms latency, zero skeleton delay)
    const existing = initialOrder || orders.find(o => o.slotKey === slotKey || o.orderNumber === slotKey);
    if (existing) {
      const defaultStages = [
        { key: 'slot_confirmed', title: 'Slot Confirmed & Scheduled', status: 'done', note: 'Priority shopping window reserved across ground shopper network.' },
        { key: 'worker_assigned', title: 'Personal Shopper Assigned', status: ['worker_assigned', 'shopping', 'purchased', 'packed', 'shipped', 'out_for_delivery', 'delivered'].includes(existing.trackingStage || existing.status) ? 'done' : 'pending', note: existing.liveSession?.worker ? `${existing.liveSession.worker.name} (${existing.liveSession.worker.phone || 'Dedicated Sourcing Specialist'})` : 'Dedicated personal shopper assigned.' },
        { key: 'shopping', title: 'In-Store Verification & Sourcing', status: ['shopping', 'purchased', 'packed', 'shipped', 'out_for_delivery', 'delivered'].includes(existing.trackingStage || existing.status) ? (existing.trackingStage === 'shopping' ? 'current' : 'done') : 'pending', note: existing.liveSession?.storeName || 'Sourcing in local retail market' },
        { key: 'purchased', title: 'Purchased & Merchant Billed', status: ['purchased', 'packed', 'shipped', 'out_for_delivery', 'delivered'].includes(existing.trackingStage || existing.status) ? 'done' : 'pending' },
        { key: 'packed', title: 'Central Hub Quality Check & Export Packing', status: ['packed', 'shipped', 'out_for_delivery', 'delivered'].includes(existing.trackingStage || existing.status) ? 'done' : 'pending' },
        { key: 'shipped', title: 'Customs Clearance & International Flight Dispatch', status: ['shipped', 'out_for_delivery', 'delivered'].includes(existing.trackingStage || existing.status) ? 'done' : 'pending', note: existing.trackingNumber ? `AWB: ${existing.trackingNumber}` : undefined },
        { key: 'out_for_delivery', title: 'Doorstep Delivery Overseas', status: existing.status === 'delivered' ? 'done' : 'pending' },
      ];

      setTrackingData({
        slotKey: existing.slotKey,
        orderNumber: existing.orderNumber,
        orderType: existing.orderType,
        orderStatus: existing.status,
        trackingStage: existing.trackingStage,
        slotDate: existing.slotDate,
        slotLabel: existing.slotLabel || existing.slotKey,
        totalAmount: existing.totalAmount,
        customerNotes: existing.customerNotes,
        carrier: existing.carrier,
        trackingNumber: existing.trackingNumber,
        trackingUrl: existing.trackingUrl,
        parcelWeightKg: existing.parcelWeightKg,
        parcelDimensions: existing.parcelDimensions,
        parcelPhoto: existing.parcelPhoto,
        shippingFee: existing.shippingFee,
        customsFee: existing.customsFee,
        shippingPaymentStatus: existing.shippingPaymentStatus,
        shippingRequestedAt: existing.shippingRequestedAt,
        shippingPaidAt: existing.shippingPaidAt,
        shippingNote: existing.shippingNote,
        shippedAt: existing.shippedAt,
        deliveredAt: existing.deliveredAt,
        items: existing.items || [],
        stages: existing.stageHistory && existing.stageHistory.length > 0
          ? existing.stageHistory.map((s) => ({
            key: s.stageKey,
            title: s.title || s.stageKey,
            status: s.status,
            expected: s.expected,
            note: s.note,
            updatedAt: s.updatedAt,
          }))
          : defaultStages,
        shopper: existing.liveSession?.worker
          ? {
            name: existing.liveSession.worker.name,
            rating: existing.liveSession.worker.rating ?? 0,
            ordersDone: existing.liveSession.worker.ordersDone ?? 0,
            phone: existing.liveSession.worker.phone,
            photo: existing.liveSession.worker.photo,
          }
          : null,
        store: {
          name: existing.liveSession?.storeName || null,
          address: existing.liveSession?.storeAddress || null,
          lat: existing.liveSession?.storeLat ?? null,
          lng: existing.liveSession?.storeLng ?? null,
        },
        workerLocation: existing.liveSession?.workerLat && existing.liveSession?.workerLng
          ? {
            lat: existing.liveSession.workerLat,
            lng: existing.liveSession.workerLng,
            stage: existing.liveSession.stage,
            etaMin: existing.liveSession.workerEtaMin ?? 12,
          }
          : null,
      });
    }
    setTrackOrderSlot(slotKey);
  };

  // Auto-select the active live/sourcing order when opening or refreshing /live-shopping
  useEffect(() => {
    if (activeTab !== 'live-shopping') return;
    const selectedOrder = liveSessionSlot ? orders.find((o) => o.slotKey === liveSessionSlot) : null;
    const isSelectedDone = Boolean(selectedOrder && isOrderShoppingDone(selectedOrder));
    const bestSlot = pickBestLiveSlot(orders);

    if (!selectedOrder || (isSelectedDone && !manualLiveSlotSelectedRef.current) || (!manualLiveSlotSelectedRef.current && bestSlot !== liveSessionSlot)) {
      setLiveSessionSlot(bestSlot);
    }
  }, [activeTab, orders, liveSessionSlot]);

  useEffect(() => {
    if (!liveSessionSlot) {
      setLiveSessionData(null);
      return;
    }
    setLiveSessionLoading(true);
    fetchLiveSession(liveSessionSlot).finally(() => setLiveSessionLoading(false));

    // Connect to Real-time SSE Event Bus (eliminates 20s polling load)
    let es: EventSource | null = null;
    let fallbackInterval: NodeJS.Timeout | null = null;

    const syncLiveNow = (includeOrders = false) => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      fetchLiveSession(liveSessionSlot);
      if (includeOrders && isLoggedIn) loadData(user, true, { includeCustom: false });
    };

    try {
      es = new EventSource(`/api/live/${encodeURIComponent(liveSessionSlot)}/events`);

      es.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          if (parsed.type === 'option_created') {
            syncLiveNow(false);
            chime.playLiveOptionChime();
          } else if (parsed.type === 'qr_cleared') {
            syncLiveNow(true);
            chime.playPaymentClearedChime();
          } else if (['stage_changed', 'location_updated', 'option_decision', 'session_refresh'].includes(parsed.type)) {
            syncLiveNow(parsed.type === 'stage_changed');
          }
        } catch {
          // Keep-alive or non-JSON message
        }
      };

      es.onerror = () => {
        // SSE disconnected; close to stop 3s reconnect loop and prevent socket exhaustion on serverless
        if (es) {
          try { es.close(); } catch { }
          es = null;
        }
        if (!fallbackInterval) {
          fallbackInterval = setInterval(() => syncLiveNow(false), 6000);
        }
      };

      es.onopen = () => {
        if (fallbackInterval) {
          clearInterval(fallbackInterval);
          fallbackInterval = null;
        }
        // Gentle cross-lambda sync while live view is open on serverless deployments
        fallbackInterval = setInterval(() => syncLiveNow(false), 6000);
      };
    } catch {
      // EventSource not supported in environment: passive fallback
      fallbackInterval = setInterval(() => syncLiveNow(false), 6000);
    }

    return () => {
      if (es) {
        try { es.close(); } catch { }
        es = null;
      }
      if (fallbackInterval) clearInterval(fallbackInterval);
    };
  }, [liveSessionSlot]);

  useEffect(() => {
    if (!trackOrderSlot) {
      setTrackingData(null);
      return;
    }
    // Silently fetch any fresh tracking updates without resetting in-memory hydrated state
    fetchTracking(trackOrderSlot);
  }, [trackOrderSlot]);

  // Lock body scroll cleanly whenever any modal is active (prevents mobile background scroll trap)
  const isAnyModalOpen = Boolean(
    trackOrderSlot ||
    customizingProduct ||
    editingCartItem ||
    orderPlacedSuccess ||
    ratingModalOrder ||
    showTripDetailsModal ||
    insufficientBalanceModal
  );

  useEffect(() => {
    if (isAnyModalOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isAnyModalOpen]);

  // Scroll to top whenever tab changes
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeTab]);


  const executeApproveOption = async (itemId: string, optionId: string) => {
    if (!liveSessionSlot) return;
    const prevSnapshot = liveSessionData;
    const targetItem = liveSessionData?.products?.find((p) => p.itemId === itemId);
    const targetOpt = targetItem?.options?.find((o) => o.id === optionId);
    const deltaAmt = targetOpt && targetItem ? Number(targetOpt.price) * (targetItem.qty || 1) : 0;

    // 0ms optimistic update on Customer Live screen
    setLiveSessionData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        products: (prev.products || []).map((p) =>
          p.itemId !== itemId
            ? p
            : {
                ...p,
                status: 'approved',
                approvedAmount: deltaAmt || p.approvedAmount,
                options: (p.options || []).map((o) => ({
                  ...o,
                  status: o.id === optionId ? 'approved' : o.status === 'rejected' ? 'rejected' : 'not_chosen',
                })),
              }
        ),
      };
    });

    try {
      const res = await fetch(`/api/live/${encodeURIComponent(liveSessionSlot)}/products/${itemId}/options/${optionId}/approve`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to approve option');
      if (typeof data?.wallet?.balance === 'number') {
        setUser((prev) => {
          const updated = { ...prev, walletBalance: data.wallet.balance };
          try {
            localStorage.setItem('visasra_customer_session_v1', JSON.stringify(updated));
          } catch { }
          return updated;
        });
      }
      showToast('Approved! Shopper is proceeding to counter QR.');
      loadData(user, true);
    } catch (err: unknown) {
      if (prevSnapshot) setLiveSessionData(prevSnapshot);
      showToast(err instanceof Error ? err.message : 'Error approving option');
    }
  };

  const handleApproveOption = async (itemId: string, optionId: string, item?: any, option?: any) => {
    if (!liveSessionSlot) return;
    const itemQty = item?.qty || 1;
    const optionPrice = option?.price || 0;
    const requiredAmount = optionPrice * itemQty;

    // Check if customer has enough Visasra Money balance
    if (requiredAmount > 0 && user.walletBalance < requiredAmount) {
      const shortfall = requiredAmount - user.walletBalance;
      setInsufficientBalanceModal({
        itemId,
        optionId,
        itemName: item?.name || 'Selected Item',
        itemImage: option?.image || '',
        price: optionPrice,
        qty: itemQty,
        requiredAmount,
        currentBalance: user.walletBalance,
        shortfall,
      });
      return;
    }

    await executeApproveOption(itemId, optionId);
  };

  const handleTopupAndApprove = async (depositAmt: number) => {
    if (!insufficientBalanceModal) return;
    const { itemId, optionId, itemName } = insufficientBalanceModal;
    try {
      await openRazorpayPayment({
        amount: depositAmt,
        description: `Visasra Money Top-up for ${itemName}`,
        prefill: {
          name: user.name,
          email: user.email,
          contact: customerPhone || user.phone,
        },
        onSuccess: async (paymentId: string, orderId?: string, signature?: string) => {
          showToast(`Depositing ₹${depositAmt.toLocaleString('en-IN')} to Visasra Money...`);
          const res = await fetch('/api/wallet', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId: user.id,
              email: user.email,
              amount: depositAmt,
              razorpayPaymentId: paymentId,
              razorpayOrderId: orderId,
              razorpaySignature: signature,
              note: `Deposit for item: ${itemName} (${paymentId})`,
            }),
          });
          const data = await res.json();
          if (data.success) {
            const parsedBal = Number(data.balance);
            const newBal = data.balance !== undefined && data.balance !== null && Number.isFinite(parsedBal) ? parsedBal : (Number(user.walletBalance || 0) + depositAmt);
            setUser(prev => ({ ...prev, walletBalance: newBal }));
            try {
              localStorage.setItem('visasra_customer_session_v1', JSON.stringify({ ...user, walletBalance: newBal }));
            } catch { }
            setInsufficientBalanceModal(null);
            showToast(`₹${depositAmt.toLocaleString('en-IN')} added! Approving ${itemName}...`);
            await executeApproveOption(itemId, optionId);
          } else {
            showToast(data.error || 'Failed to credit funds to Visasra Money');
          }
        },
        onDismiss: () => {
          showToast('Payment cancelled. Balance was not added.');
        },
        onError: () => {
          showToast('Payment failed. Please try again.');
        },
      });
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Payment error');
    }
  };

  const handleRejectOption = async (itemId: string, optionId: string, reason?: string) => {
    if (!liveSessionSlot) return;
    const prevSnapshot = liveSessionData;

    // 0ms optimistic UI update for requested change / rejection
    setLiveSessionData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        products: (prev.products || []).map((p) => {
          if (p.itemId !== itemId) return p;
          const nextOptions = (p.options || []).map((o) => (o.id === optionId ? { ...o, status: 'rejected' } : o));
          const anyActive = nextOptions.some((o) => o.status === 'pending' || o.status === 'approved');
          return {
            ...p,
            rejectionReason: reason || p.rejectionReason,
            status: anyActive ? p.status : 'needs_options',
            options: nextOptions,
          };
        }),
      };
    });

    try {
      const res = await fetch(`/api/live/${encodeURIComponent(liveSessionSlot)}/products/${itemId}/options/${optionId}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason || '' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to request alternative');
      if (typeof data?.wallet?.balance === 'number') {
        setUser((prev) => {
          const updated = { ...prev, walletBalance: data.wallet.balance };
          try {
            localStorage.setItem('visasra_customer_session_v1', JSON.stringify(updated));
          } catch { }
          return updated;
        });
      }
      if (data.refundedAmount && data.refundedAmount > 0) {
        showToast(`Decision undone! ₹${Number(data.refundedAmount).toLocaleString('en-IN')} refunded to your Visasra Money`);
      } else {
        showToast('Change request sent directly to your shopper');
      }
      loadData(user, true);
    } catch (err: unknown) {
      if (prevSnapshot) setLiveSessionData(prevSnapshot);
      showToast(err instanceof Error ? err.message : 'Error requesting change');
    }
  };


  const handleSelectProductVariety = (
    variety: { name: string; mid?: number; high?: number },
    typePhoto: string,
    minVal: number,
    maxVal: number
  ) => {
    if (!selectedCategoryForView || !selectedProductForTypes) return;
    const prodPhoto = getProductImg(selectedCategoryForView.slug, selectedProductForTypes.name);
    const cleanTypePhoto = typePhoto && !typePhoto.startsWith('/images/categories/') ? typePhoto : '';
    const cleanFallbackPhoto = prodPhoto && !prodPhoto.startsWith('/images/categories/') ? prodPhoto : '';
    const singlePhoto = resolveItemImage(cleanTypePhoto || cleanFallbackPhoto, 'catalog', variety.name);
    const singlePhotos = singlePhoto ? [singlePhoto] : [];

    setCustomizingProduct({
      id: `${selectedProductForTypes.id}-${productSlug(variety.name)}`,
      name: `${selectedProductForTypes.name} – ${variety.name}`,
      price: minVal,
      estMin: minVal,
      estMax: maxVal,
      image: singlePhoto,
      images: singlePhotos,
      description: `Specific ${variety.name} variety of ${selectedProductForTypes.name} sourced directly from verified Indian merchants.`,
      categoryName: selectedCategoryForView.name,
      tag: 'Specific Variety',
    });
    setCustomizingQty(1);
    setCustomizingNotes('');
    setCustomizingImg(singlePhoto);
    setCustomizingImgs(singlePhotos);
    setActiveProductPhotoIdx(0);
  };

  const handleSaveNewAddress = async (formData?: Omit<Address, 'id'>) => {
    const src = formData || addressForm;
    if (!src.line1 || !src.city || !src.zip) {
      showToast('Please fill in street address, city, and ZIP code');
      return;
    }
    const nameToUse = src.name.trim() || user.name || 'Recipient';
    const phoneToUse = src.phone.trim() || customerPhone || user.phone;

    try {
      const res = await fetch('/api/user/addresses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          name: nameToUse,
          phone: phoneToUse,
          line1: src.line1.trim(),
          line2: src.line2?.trim() || null,
          city: src.city.trim(),
          region: src.region?.trim() || null,
          zip: src.zip.trim(),
          country: src.country || 'India',
        }),
      });
      const data = await res.json();
      if (res.ok && data.address) {
        const newAddr: Address = {
          id: data.address.id,
          name: data.address.name,
          phone: data.address.phone || '',
          line1: data.address.line1,
          line2: data.address.line2 || '',
          city: data.address.city,
          region: data.address.region || '',
          zip: data.address.zip,
          country: data.address.country,
          label: (src.label as 'Home' | 'Office' | 'Other') || 'Home',
        };
        setSavedAddresses(prev => [newAddr, ...prev.filter(a => a.id !== newAddr.id)]);
        setSelectedAddressId(newAddr.id);
        setIsAddingAddress(false);
        showToast('New delivery address saved to database!');
        return;
      }
    } catch { }

    const newAddr: Address = {
      id: 'addr-' + Date.now(),
      ...src,
      label: (src.label as 'Home' | 'Office' | 'Other') || 'Home',
    };
    setSavedAddresses(prev => [newAddr, ...prev]);
    setSelectedAddressId(newAddr.id);
    setIsAddingAddress(false);
  };

  const handleDeleteAddress = async (id: string) => {
    if (savedAddresses.length <= 1) {
      showToast('You must keep at least one saved address');
      return;
    }
    try {
      await fetch(`/api/user/addresses?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
    } catch { }
    setSavedAddresses(savedAddresses.filter(a => a.id !== id));
    if (selectedAddressId === id) {
      setSelectedAddressId(savedAddresses.find(a => a.id !== id)!.id);
    }
    showToast('Address removed');
  };

  const showToast = (msg: string) => {
    if (!msg) return;
    let clean = msg;
    // Humanize raw backend technical errors into polished, helpful messages
    if (/unauthorized|session token required|token required/i.test(msg)) {
      clean = 'Please sign in to complete your request';
    } else if (/failed to fetch|networkerror/i.test(msg)) {
      clean = 'Connection interrupted. Please try again.';
    } else if (/internal server error|failed to place order/i.test(msg)) {
      clean = 'Unable to complete request right now. Please try again.';
    }
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastMsg(clean);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg('');
      toastTimerRef.current = null;
    }, 3200);
  };

  const computePopularProducts = (cats: Category[]): Product[] => {
    const CANONICAL_POPULAR = [
      { cat: 'cookware', name: 'Cooker' },
      { cat: 'cookware', name: 'Pans' },
      { cat: 'jewellery-accessories', name: 'Oxidized Jewellery' },
      { cat: 'jewellery-accessories', name: 'Earrings' },
      { cat: 'pooja-spiritual', name: 'Diyas' },
      { cat: 'home-decors', name: 'Wall Decor' },
      { cat: 'womens-fashion', name: 'Ethnic Wear' },
      { cat: 'home-furnishing', name: 'Bedsheets' },
    ];

    const standardCats = cats.filter((c) => !c.group || c.group === 'general');
    const matchedPopular: Product[] = [];
    CANONICAL_POPULAR.forEach((cp) => {
      const cat = standardCats.find((c: Category) => c.slug === cp.cat);
      if (cat) {
        const prod = (cat.products || []).find((p: Product) => p.name === cp.name);
        if (prod) {
          matchedPopular.push({
            ...prod,
            categoryName: cat.name,
            image: prod.image || `/images/products/${cp.cat}/${productSlug(prod.name)}.jpg`,
          });
        }
      }
    });

    if (matchedPopular.length > 0) return matchedPopular;
    const allProds: Product[] = [];
    const seenIds = new Set<string>();
    standardCats.forEach((c: Category) => {
      (c.products || []).forEach((p) => {
        const key = String(p.id || p.name);
        if (!seenIds.has(key)) {
          seenIds.add(key);
          allProds.push({ ...p, categoryName: c.name });
        }
      });
    });
    return allProds.slice(0, 8);
  };

  const collectCatalogImageUrls = (cats: Category[], specials: SpecialCategory[]): string[] => {
    const urls: string[] = [];
    specials.forEach((sc) => {
      if (sc.image) urls.push(sc.image);
      if (sc.mobileImage) urls.push(sc.mobileImage);
      if (sc.bannerImage) urls.push(sc.bannerImage);
      if (sc.bannerMobileImage) urls.push(sc.bannerMobileImage);
    });
    cats.forEach((c) => {
      if (c.image) urls.push(c.image);
      if (c.bannerImage) urls.push(c.bannerImage);
      if (c.bannerMobileImage) urls.push(c.bannerMobileImage);
      (c.products || []).forEach((p) => {
        if (p.image) urls.push(p.image);
      });
    });
    return urls;
  };

  const restoreSelectionFromUrl = (cats: Category[], specials: SpecialCategory[]) => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const spSlug = params.get('special');
    const catSlugOrId = params.get('cat');
    const itemId = params.get('item');

    if (spSlug) {
      const matchedSp = specials.find((s) => s.slug === spSlug);
      if (matchedSp) {
        if (isWebpickSpecial(matchedSp.slug, matchedSp.title)) {
          setActiveTab('webpick');
        } else if (isCustomizationSpecial(matchedSp.slug, matchedSp.title)) {
          setActiveTab('customisation');
        } else if (isPremiumSlotSpecial(matchedSp.slug, matchedSp.title)) {
          activatePremiumSlotMode(false);
        } else {
          setSelectedSpecialForView(matchedSp);
          setSpecialOpenedFromHome(window.location.pathname === '/' || window.location.pathname === '');
          setActiveTab('categories');
        }
      } else if (isCustomizationSpecial(spSlug)) {
        setActiveTab('customisation');
      } else if (isPremiumSlotSpecial(spSlug)) {
        activatePremiumSlotMode(false);
      }
    }

    if (catSlugOrId) {
      const matchedCat = cats.find((c) => c.slug === catSlugOrId || c.id === catSlugOrId);
      if (matchedCat) {
        setSelectedCategoryForView(matchedCat);
        setActiveTab('categories');
        if (itemId) {
          const matchedProd = (matchedCat.products || []).find((p) => p.id === itemId);
          setSelectedProductForTypes(matchedProd || null);
        }
      }
    }
  };

  // Load Catalog Categories & Products once; check tiny version hash to pick up /dev edits immediately
  const fetchCatalog = async (forceRefresh = false) => {
    try {
      const cached = readCatalogCache<Category, SpecialCategory>();
      const serverVersion = await fetchServerCatalogVersion(forceRefresh);

      if (
        !forceRefresh &&
        cached &&
        cached.categories.length > 0 &&
        serverVersion &&
        cached.version === serverVersion
      ) {
        return;
      }

      const [catRes, specialRes] = await Promise.all([
        fetch('/api/categories', { cache: 'no-store' }),
        fetch('/api/special-categories', { cache: 'no-store' }),
      ]);
      const catData = await catRes.json();
      const specialData = await specialRes.json();

      const nextCats: Category[] = Array.isArray(catData.categories) ? catData.categories : (cached?.categories || []);
      const nextSpecials: SpecialCategory[] = Array.isArray(specialData.specialCategories)
        ? specialData.specialCategories
        : (cached?.specialCategories || []);

      const prevSig = cached ? JSON.stringify({ c: cached.categories, s: cached.specialCategories }) : '';
      const nextSig = JSON.stringify({ c: nextCats, s: nextSpecials });

      writeCatalogCache(nextCats, nextSpecials, serverVersion || undefined);

      if (prevSig !== nextSig || !cached) {
        if (nextCats.length > 0) {
          setCategories(nextCats);
          setPopularProducts(computePopularProducts(nextCats));
        }
        if (nextSpecials.length > 0) {
          setSpecialCategories(nextSpecials);
        }
        restoreSelectionFromUrl(nextCats, nextSpecials);
      }

      preloadCatalogImages(collectCatalogImageUrls(nextCats, nextSpecials));
    } catch (err) {
      console.error('Failed to load categories/special:', err);
    }
  };

  useEffect(() => {
    fetchCatalog();
    const handleVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        fetchCatalog();
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, []);

  // Fetch authoritative saved delivery addresses from PostgreSQL
  const fetchAddresses = async (activeUser: User) => {
    if (!activeUser) return;
    try {
      const r = await fetch('/api/user/addresses', { headers: getAuthHeaders() });
      const d = await r.json();
      if (d.success && Array.isArray(d.addresses) && d.addresses.length > 0) {
        interface DbAddr {
          id: string;
          name: string;
          phone?: string | null;
          line1: string;
          line2?: string | null;
          city: string;
          region?: string | null;
          zip: string;
          country?: string | null;
        }
        const mapped: Address[] = (d.addresses as DbAddr[]).map(a => ({
          id: a.id,
          name: a.name,
          phone: a.phone || '',
          line1: a.line1,
          line2: a.line2 || '',
          city: a.city,
          region: a.region || '',
          zip: a.zip,
          country: a.country || 'India',
          label: 'Home',
        }));
        setSavedAddresses(mapped);
        setSelectedAddressId(prev => prev && mapped.some(m => m.id === prev) ? prev : (mapped[0]?.id || ''));
        if (mapped[0]?.phone) {
          setCustomerPhone(prev => prev || mapped[0].phone);
        }
      } else {
        setSavedAddresses([]);
        setSelectedAddressId('');
      }
    } catch { }
  };

  // Synchronize Cart with PostgreSQL Database without resurrecting removed items or clobbering unsynced edits
  const syncCartWithDatabase = (activeUser: User) => {
    if (!activeUser || (!activeUser.id && !activeUser.email)) return;

    cartSyncChainRef.current = cartSyncChainRef.current.then(async () => {
      const startRev = cartRevisionRef.current;
      try {
        // 1. If guest had items in their guest cart before logging in, merge them once
        const guestKey = 'visasra_cart_v2_guest';
        const guestSaved = localStorage.getItem(guestKey);
        if (guestSaved) {
          try {
            const guestItems = JSON.parse(guestSaved);
            if (Array.isArray(guestItems) && guestItems.length > 0) {
              const mergeRes = await fetch('/api/cart', {
                method: 'POST',
                cache: 'no-store',
                headers: { 'Content-Type': 'application/json', ...getAuthHeaders(activeUser) },
                body: JSON.stringify({
                  action: 'merge',
                  items: guestItems,
                }),
              });
              if (mergeRes.ok) {
                const mergeData = await mergeRes.json();
                if (mergeData.success && Array.isArray(mergeData.items)) {
                  localStorage.removeItem(guestKey);
                  localStorage.removeItem('visasra_cart_dirty_v2_guest');
                  if (cartRevisionRef.current === startRev) {
                    cartRef.current = mergeData.items;
                    setCart(mergeData.items);
                    persistCartLocally(mergeData.items, activeUser.id);
                    clearCartDirty(activeUser.id);
                    broadcastCartToTabs(mergeData.items, activeUser.id);
                  }
                  return;
                }
              }
            } else {
              localStorage.removeItem(guestKey);
              localStorage.removeItem('visasra_cart_dirty_v2_guest');
            }
          } catch { }
        }

        // 3. Fetch authoritative cart directly from database (PostgreSQL is source of truth when local cart is clean)
        const res = await fetch('/api/cart', { cache: 'no-store', headers: getAuthHeaders(activeUser) });
        if (!res.ok) return;
        const data = await res.json();
        if (cartRevisionRef.current !== startRev) return;
        const dbItems: CartItem[] = Array.isArray(data.items) ? data.items : [];

        cartRef.current = dbItems;
        setCart(dbItems);
        persistCartLocally(dbItems, activeUser.id);
        clearCartDirty(activeUser.id);
        broadcastCartToTabs(dbItems, activeUser.id);
      } catch (err) {
        console.error('Failed to sync cart with database:', err);
      }
    });
  };

  // Remove an item from the cart & sync atomically with PostgreSQL
  const handleRemoveCartItem = (itemId: string) => {
    commitCartMutation(
      prev => {
        const hasExactId = prev.some(i => i.id === itemId);
        return hasExactId
          ? prev.filter(i => i.id !== itemId)
          : prev.filter(i => i.productId !== itemId && i.name.toLowerCase() !== itemId.toLowerCase());
      },
      { kind: 'remove', id: itemId }
    );
    showToast('Item removed from basket');
  };

  // Load Data from PostgreSQL with smart deduplication & silent background refreshes
  const fetchCustomOrders = async (
    targetUser?: User | null,
    opts?: { force?: boolean; silent?: boolean }
  ) => {
    const activeUser = targetUser !== undefined ? targetUser : (isLoggedIn ? user : null);
    if (!activeUser || (!activeUser.email && !activeUser.id)) {
      setCustomOrders([]);
      return;
    }
    const now = Date.now();
    if (!opts?.force && now - lastCustomOrdersFetchRef.current < 30000) {
      return;
    }
    if (customOrdersInFlightRef.current) {
      return customOrdersInFlightRef.current;
    }
    const showLoader = !opts?.silent && customOrders.length === 0;
    if (showLoader) setCustomOrdersLoading(true);
    lastCustomOrdersFetchRef.current = now;

    const run = (async () => {
      try {
        const q = activeUser.email
          ? `?email=${encodeURIComponent(activeUser.email)}`
          : `?userId=${encodeURIComponent(activeUser.id)}`;
        const res = await fetch(`/api/custom-orders${q}`, { cache: 'no-store', headers: getAuthHeaders() });
        const data = await res.json();
        if (Array.isArray(data.customOrders)) {
          setCustomOrders(data.customOrders);
        }
      } catch (err) {
        console.error('Failed to load custom requests:', err);
      } finally {
        if (showLoader) setCustomOrdersLoading(false);
        customOrdersInFlightRef.current = null;
      }
    })();

    customOrdersInFlightRef.current = run;
    return run;
  };

  const loadData = async (
    targetUser?: User | null,
    force: boolean = false,
    opts?: { includeCustom?: boolean; silentCustom?: boolean }
  ) => {
    try {
      const activeUser = targetUser !== undefined ? targetUser : (isLoggedIn ? user : null);
      if (activeUser && (activeUser.email || activeUser.id)) {
        const now = Date.now();
        if (opts?.includeCustom !== false) {
          fetchCustomOrders(activeUser, {
            force: Boolean(force && opts?.includeCustom === true),
            silent: opts?.silentCustom ?? true,
          });
        }
        // Skip re-fetching orders if recently loaded within 30 seconds unless explicitly forced
        if (!force && now - lastOrdersFetchRef.current < 30000 && orders.length > 0) {
          return;
        }
        if (ordersInFlightRef.current) {
          return ordersInFlightRef.current;
        }
        lastOrdersFetchRef.current = now;
        const run = (async () => {
          try {
            const q = activeUser.email ? `?email=${encodeURIComponent(activeUser.email)}` : `?userId=${encodeURIComponent(activeUser.id)}`;
            const ordRes = await fetch(`/api/orders${q}`, { cache: 'no-store', headers: getAuthHeaders() });
            const ordData = await ordRes.json();
            if (Array.isArray(ordData.orders)) {
              setOrders(ordData.orders);
            } else {
              setOrders([]);
            }
          } finally {
            ordersInFlightRef.current = null;
          }
        })();
        ordersInFlightRef.current = run;
        await run;
      } else {
        setOrders([]);
        setCustomOrders([]);
      }
    } catch (err) {
      console.error('Failed to load customer orders:', err);
    }
  };

  // Fetch authoritative referral code, invitee list, and referrer details
  const fetchReferralSummary = async (activeUser?: Partial<User> | null) => {
    const u = activeUser ?? user;
    if (!u?.id) return;
    try {
      const r = await fetch('/api/referrals', { cache: 'no-store', headers: getAuthHeaders(u) });
      if (!r.ok) return;
      const d = await r.json();
      if (d && d.success) {
        setReferralSummary({
          referralCode: d.referralCode || u.referralCode || '',
          invitedCount: d.invitedCount || 0,
          invitedFriends: Array.isArray(d.invitedFriends) ? d.invitedFriends : [],
          referredBy: d.referredBy || null,
          ordersCount: typeof d.ordersCount === 'number' ? d.ordersCount : (u.ordersCount ?? 0),
        });
      }
    } catch { }
  };

  useEffect(() => {
    const active = isLoggedIn && (user?.id || user?.email) ? user : null;
    if (!active) return;

    fetchAddresses(active);
    fetchReferralSummary(active);
    syncCartWithDatabase(active);

    const onCartFocusSync = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (localStorage.getItem(getCartDirtyKey(active.id))) return;
      syncCartWithDatabase(active);
    };
    window.addEventListener('focus', onCartFocusSync);
    document.addEventListener('visibilitychange', onCartFocusSync);

    // Login/signup already returned fresh authoritative user + referral flags
    if (justAuthenticatedUserIdRef.current && justAuthenticatedUserIdRef.current === active.id) {
      justAuthenticatedUserIdRef.current = null;
      return () => {
        window.removeEventListener('focus', onCartFocusSync);
        document.removeEventListener('visibilitychange', onCartFocusSync);
      };
    }

    const controller = new AbortController();
    // Verify session token against PostgreSQL & sync fresh referral eligibility
    fetch('/api/user/profile', {
      cache: 'no-store',
      signal: controller.signal,
      headers: getAuthHeaders(active),
    })
      .then(async (r) => {
        if (r.status === 401) {
          try {
            localStorage.removeItem('visasra_customer_session_v1');
            localStorage.removeItem('visasra_token');
            purgeLegacyCartStorage(active.id);
          } catch { }
          setIsLoggedIn(false);
          setReferralCheckReady(false);
          return null;
        }
        return r.ok ? r.json() : null;
      })
      .then((d) => {
        if (d && d.success && d.user) {
          setUser((prev) => {
            const sameUser = !prev.id || prev.id === d.user.id;
            const merged = {
              ...prev,
              ...d.user,
              walletBalance: Number(d.user.walletBalance ?? prev.walletBalance) || 0,
              referralPromptCompleted: sameUser
                ? Boolean(prev.referralPromptCompleted || d.user.referralPromptCompleted || prev.referredByUserId || d.user.referredByUserId)
                : Boolean(d.user.referralPromptCompleted || d.user.referredByUserId),
              referredByUserId: sameUser ? (prev.referredByUserId || d.user.referredByUserId || null) : (d.user.referredByUserId || null),
              referralCodeUsed: sameUser ? (prev.referralCodeUsed || d.user.referralCodeUsed || null) : (d.user.referralCodeUsed || null),
            };
            try {
              localStorage.setItem('visasra_customer_session_v1', JSON.stringify(merged));
            } catch { }
            return merged;
          });
          setReferralCheckReady(true);
        }
      })
      .catch(() => { });

    return () => {
      window.removeEventListener('focus', onCartFocusSync);
      document.removeEventListener('visibilitychange', onCartFocusSync);
      controller.abort();
    };
  }, [isLoggedIn, user?.email, user?.id]);

  useEffect(() => {
    const active = isLoggedIn && (user?.id || user?.email) ? user : null;
    if (!active) {
      loadData(null);
      return;
    }
    // Load once cleanly on login/session mount (respects 30s cache across casual tab switches)
    loadData(active, false, { includeCustom: true, silentCustom: customOrders.length > 0 });
  }, [isLoggedIn, user?.email, user?.id]);

  // Targeted, low-pressure background sync ONLY when user is actively waiting on Orders or Custom Requests
  useEffect(() => {
    const active = isLoggedIn && (user?.id || user?.email) ? user : null;
    if (!active) return;

    if (activeTab === 'orders') {
      loadData(active, false, { includeCustom: true, silentCustom: true });
      const iv = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
        loadData(active, true, { includeCustom: false });
      }, 25000);
      return () => clearInterval(iv);
    }

    if (activeTab === 'customisation') {
      // Quietly refresh custom requests at most every 60s when visible, without ever flashing a loader
      const iv = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
        fetchCustomOrders(active, { force: true, silent: true });
      }, 60000);
      return () => clearInterval(iv);
    }

    return;
  }, [isLoggedIn, user?.email, user?.id, activeTab]);

  // Live Search Filters
  const filteredSearchCategories = searchQuery.trim()
    ? categories.filter(c => c.name.toLowerCase().includes(searchQuery.toLowerCase()))
    : [];
  const filteredSearchProducts = searchQuery.trim()
    ? popularProducts.concat(categories.flatMap(c => c.products || [])).filter((p, idx, arr) =>
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) && arr.findIndex(x => x.id === p.id) === idx
    ).slice(0, 5)
    : [];

  const renderSearchBar = (isMobile = false) => (
    <div className="search-bar-wrap">
      <div className="search-bar">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          type="text"
          placeholder={isMobile ? "Search categories or items..." : "Search categories, e.g. Silk Sarees, GRT Jewellery, Brass Diya..."}
          value={searchQuery}
          onFocus={() => setSearchFocused(true)}
          onChange={e => setSearchQuery(e.target.value)}
        />
        {searchQuery && (
          <button
            type="button"
            className="search-clear-btn"
            onClick={() => {
              setSearchQuery('');
              setSearchFocused(false);
            }}
            aria-label="Clear search"
          >
            ✕
          </button>
        )}
      </div>

      {searchQuery.trim().length > 0 && (
        <div className="search-dropdown">
          {filteredSearchCategories.length > 0 && (
            <>
              <div className="search-group-title">Categories</div>
              {filteredSearchCategories.slice(0, 3).map(c => (
                <div
                  key={c.id}
                  className="search-item-row"
                  onClick={() => {
                    handleSelectCategory(c);
                    setSearchQuery('');
                    setSearchFocused(false);
                    if (isMobile) setMobileSearchOpen(false);
                  }}
                >
                  <img
                    src={c.image || '/images/placeholders/placeholder-category.svg'}
                    alt=""
                    className="search-item-img"
                    onError={(e) => {
                      const target = e.currentTarget;
                      if (!target.src.includes('placeholder-category.svg')) {
                        target.src = '/images/placeholders/placeholder-category.svg';
                      }
                    }}
                  />
                  <div className="search-item-text">
                    <div className="search-item-name">{c.name}</div>
                    <div className="search-item-sub">View category &amp; products →</div>
                  </div>
                </div>
              ))}
            </>
          )}

          {filteredSearchProducts.length > 0 && (
            <>
              <div className="search-group-title">Products &amp; Specialties</div>
              {filteredSearchProducts.map(p => (
                <div
                  key={p.id}
                  className="search-item-row"
                  onClick={() => {
                    const fallbackCatSlug = p.categoryName ? productSlug(p.categoryName) : '';
                    const cleanSearchImg =
                      p.image && !p.image.startsWith('/images/categories/')
                        ? p.image
                        : resolveItemImage(fallbackCatSlug ? getProductImg(fallbackCatSlug, p.name) : null, 'catalog', p.name);
                    setCustomizingProduct({
                      ...p,
                      image: cleanSearchImg,
                      images: (p.images || []).filter((u) => !u.startsWith('/images/categories/')),
                    });
                    setSearchQuery('');
                    setSearchFocused(false);
                    if (isMobile) setMobileSearchOpen(false);
                  }}
                >
                  <img
                    src={p.image || '/images/placeholders/placeholder-item.svg'}
                    alt=""
                    className="search-item-img"
                    onError={(e) => {
                      const target = e.currentTarget;
                      if (!target.src.includes('placeholder-item.svg')) {
                        target.src = '/images/placeholders/placeholder-item.svg';
                      }
                    }}
                  />
                  <div className="search-item-text">
                    <div className="search-item-name">{p.name}</div>
                    <div className="search-item-sub">Est. {formatRupeeRange(p.estMin, p.estMax)} · Customize &amp; Add</div>
                  </div>
                </div>
              ))}
            </>
          )}

          <div
            className="search-custom-action"
            onClick={() => {
              setCustomTitle(searchQuery);
              navigateToTab('bookslot');
              setSearchQuery('');
              setSearchFocused(false);
              if (isMobile) setMobileSearchOpen(false);
            }}
          >
            <span>Can&apos;t find &ldquo;{searchQuery}&rdquo;? Request custom sourcing</span>
            <span>+ Add Request →</span>
          </div>
        </div>
      )}
    </div>
  );



  // Quick Add from Popular Picks matching target mockup
  const handleAddPopularQuick = (name: string, defaultMin: number, defaultMax: number) => {
    const feedbackKey = name.toLowerCase().includes('cooker') ? 'quick-cooker' : 'quick-pan';
    setAddedFeedbackId(feedbackKey);
    setTimeout(() => {
      setAddedFeedbackId(prev => (prev === feedbackKey ? null : prev));
    }, 1500);

    let found = popularProducts.find(p => p.name.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(p.name.toLowerCase()));
    if (!found) {
      for (const c of categories) {
        const p = (c.products || []).find(prod => prod.name.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(prod.name.toLowerCase()));
        if (p) {
          found = p;
          break;
        }
      }
    }
    if (found) {
      addToCart(found);
    } else {
      addToCart({
        id: name.toLowerCase().includes('cooker') ? 'quick-cooker' : 'quick-pan',
        name,
        price: defaultMin,
        estMin: defaultMin,
        estMax: defaultMax,
        image: '/images/placeholders/placeholder-item.svg',
        categoryName: 'Cookware',
      });
    }
  };

  // Add Item to Cart (Quick) with button expression
  const addToCart = (product: Product) => {
    setAddedFeedbackId(product.id);
    setTimeout(() => {
      setAddedFeedbackId(prev => (prev === product.id ? null : prev));
    }, 1600);

    const rawProdImg = product.image && !product.image.startsWith('/images/categories/') ? product.image : '';
    const cleanImg = resolveItemImage(rawProdImg, 'catalog', product.name);
    const minVal = Math.max(0, Number(product.estMin ?? product.price ?? 0) || 0);
    const maxVal = Math.max(minVal, Number(product.estMax ?? minVal) || minVal);

    const existing = cartRef.current.find(
      i =>
        (i.id === product.id || (i.productId && i.productId === product.id)) &&
        !i.notes &&
        (i.sourceType || 'catalog') === 'catalog' &&
        i.priceMin === minVal &&
        i.priceMax === maxVal
    );

    if (existing) {
      const updatedItem: CartItem = { ...existing, qty: existing.qty + 1 };
      commitCartMutation(
        prev => prev.map(i => (i.id === existing.id ? updatedItem : i)),
        { kind: 'update', item: updatedItem }
      );
    } else {
      const newItem: CartItem = {
        id: createClientCartId(),
        productId: product.id,
        name: product.name,
        qty: 1,
        priceMin: minVal,
        priceMax: maxVal,
        image: cleanImg,
        images: [cleanImg],
        sourceType: 'catalog',
        categoryName: product.categoryName,
      };
      commitCartMutation(prev => [...prev, newItem], { kind: 'add', item: newItem });
    }

    showToast(`Added ${product.name} to sourcing basket`);
  };

  // Add Customized Catalog Product with button expression
  const handleAddCustomizedCatalogProduct = () => {
    if (!customizingProduct) return;
    setIsAddingBasket(true);
    const prod = customizingProduct;
    const rawProdImg = prod.image && !prod.image.startsWith('/images/categories/') ? prod.image : '';
    const chosenImg = customizingImgs[0] || resolveItemImage(rawProdImg || customizingImg.trim(), 'catalog', prod.name);
    const cleanImgs = (customizingImgs.length > 0 ? customizingImgs : (prod.images || []))
      .filter((u) => typeof u === 'string' && u.trim() && !u.startsWith('/images/categories/'));
    const newItem: CartItem = {
      id: createClientCartId(),
      productId: prod.id,
      name: prod.name,
      qty: customizingQty,
      priceMin: prod.estMin,
      priceMax: prod.estMax,
      image: chosenImg,
      images: cleanImgs.length > 0 ? cleanImgs : [chosenImg],
      notes: customizingNotes.trim() || undefined,
      sourceType: 'catalog',
      categoryName: prod.categoryName,
    };
    commitCartMutation(prev => [...prev, newItem], { kind: 'add', item: newItem });
    showToast(`Added ${prod.name} to basket`);
    setTimeout(() => {
      setIsAddingBasket(false);
      setCustomizingProduct(null);
      setCustomizingQty(1);
      setCustomizingNotes('');
      setCustomizingImg('');
      setCustomizingImgs([]);
      setActiveProductPhotoIdx(0);
    }, 450);
  };

  // Add Custom Item (Source 2: Customize Product / What's On Your Mind)
  const handleAddCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim()) {
      showToast('Please enter an item name');
      return;
    }
    setCustomAddedFeedback(true);
    setTimeout(() => setCustomAddedFeedback(false), 1600);

    const primaryImg = customImgs[0] || customImg.trim() || '/images/placeholders/placeholder-custom.svg';
    const allImgs = customImgs.length > 0 ? customImgs : [primaryImg];

    const parsedMin = parseInt(customMin, 10);
    const parsedMax = parseInt(customMax, 10);
    const minVal = !Number.isNaN(parsedMin) ? Math.max(0, parsedMin) : 0;
    const maxVal = !Number.isNaN(parsedMax) ? Math.max(minVal, parsedMax) : minVal;
    const qtyVal = Math.max(1, parseInt(customQty, 10) || 1);
    const cleanStoreLoc = customStoreLocation.trim();
    const extractedMapUrl = cleanStoreLoc.match(/https?:\/\/[^\s]+/)?.[0];
    const combinedNotes = [
      customDesc.trim(),
      cleanStoreLoc ? `Preferred Store Location: ${cleanStoreLoc}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const newItem: CartItem = {
      id: createClientCartId(),
      name: customTitle.trim(),
      qty: qtyVal,
      priceMin: minVal,
      priceMax: maxVal,
      image: primaryImg,
      images: allImgs,
      notes: combinedNotes || undefined,
      sourceType: 'mind',
      sourceUrl: extractedMapUrl,
    };
    commitCartMutation(prev => [...prev, newItem], { kind: 'add', item: newItem });
    showToast(`Added "${customTitle}" to sourcing basket`);
    setCustomTitle('');
    setCustomDesc('');
    setCustomStoreLocation('');
    setCustomImg('');
    setCustomImgs([]);
    setCustomMin('1500');
    setCustomMax('4500');
    setCustomQty('1');
  };

  // Add Online Platform Item (Source 3)
  const handleAddOnlineItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onlineTitle.trim() && !onlineUrl.trim()) {
      showToast('Please provide an item name or website link');
      return;
    }
    setOnlineAddedFeedback(true);
    setTimeout(() => setOnlineAddedFeedback(false), 1600);

    const title = onlineTitle.trim() || `${onlinePlatform} Product`;
    const primaryImg = onlineImgs[0] || onlineImg.trim() || '/images/placeholders/placeholder-online.svg';
    const allImgs = onlineImgs.length > 0 ? onlineImgs : [primaryImg];
    const parsedPrice = onlinePrice !== '' ? Math.max(0, parseInt(onlinePrice, 10) || 0) : 1500;

    const newItem: CartItem = {
      id: createClientCartId(),
      name: title,
      qty: 1,
      priceMin: parsedPrice,
      priceMax: parsedPrice,
      image: primaryImg,
      images: allImgs,
      notes: `Store: ${onlinePlatform}. Link: ${onlineUrl.trim()}. ${onlineNotes.trim()}`,
      sourceType: 'online',
      sourceUrl: onlineUrl.trim(),
    };
    commitCartMutation(prev => [...prev, newItem], { kind: 'add', item: newItem });
    showToast(`Added online product to sourcing basket`);
    setOnlineUrl('');
    setOnlineTitle('');
    setOnlinePrice('2499');
    setOnlineImg('');
    setOnlineImgs([]);
    setOnlineNotes('');
  };

  // Edit Sourcing Item in Basket
  const handleStartEditCartItem = (item: CartItem) => {
    setEditingCartItem(item);
    setEditTitle(item.name);
    setEditMin(item.priceMin !== undefined && item.priceMin !== null ? String(item.priceMin) : '');
    setEditMax(item.priceMax !== undefined && item.priceMax !== null ? String(item.priceMax) : '');
    setEditQty(String(item.qty || 1));
    setEditNotes(item.notes || '');
    setEditImgs(item.images && item.images.length > 0 ? [...item.images] : (item.image ? [item.image] : []));
  };

  const handleSaveEditCartItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCartItem) return;
    const minVal = parseInt(editMin, 10) || 0;
    const maxVal = parseInt(editMax, 10) || minVal || 3500;
    const qtyVal = Math.max(1, parseInt(editQty, 10) || 1);
    const fallbackImg = editingCartItem.sourceType === 'online'
      ? '/images/placeholders/placeholder-online.svg'
      : editingCartItem.sourceType === 'mind'
        ? '/images/placeholders/placeholder-custom.svg'
        : '/images/placeholders/placeholder-item.svg';
    const primaryImg = editImgs[0] || resolveItemImage(editingCartItem.image, editingCartItem.sourceType) || fallbackImg;

    const updatedItem: CartItem = {
      ...editingCartItem,
      name: editTitle.trim() || editingCartItem.name,
      priceMin: minVal,
      priceMax: maxVal,
      qty: qtyVal,
      notes: editNotes.trim() || undefined,
      image: primaryImg,
      images: editImgs.length > 0 ? editImgs : [primaryImg],
    };

    const targetId = editingCartItem.id;
    commitCartMutation(
      prev => prev.map(c => (c.id === targetId ? updatedItem : c)),
      { kind: 'update', item: updatedItem }
    );

    showToast(`Updated "${editTitle || editingCartItem.name}"`);
    setEditingCartItem(null);
  };

  // Preload Razorpay checkout.js silently when entering payment-eligible views
  useEffect(() => {
    if ((activeTab === 'cart' && bookingStep === 3) || activeTab === 'customisation') {
      loadRazorpayScript().catch(() => { });
    }
  }, [activeTab, bookingStep]);

  // Confirm Slot Booking with Visasra Money & Razorpay payment
  const handleConfirmBooking = async () => {
    if (cart.length === 0) {
      showToast('You must add at least one item before booking a slot');
      goToBookingStep(1);
      return;
    }

    const activeAddress = savedAddresses.find(a => a.id === selectedAddressId) || savedAddresses[0];
    const contactPhone = customerPhone.trim() || activeAddress?.phone || user.phone;

    if (!contactPhone) {
      showToast('Please enter your WhatsApp / mobile number in Step 2');
      goToBookingStep(2);
      return;
    }

    if (!activeAddress) {
      showToast('Please add and select your delivery destination in Step 2');
      setIsAddingAddress(true);
      goToBookingStep(2);
      return;
    }

    setIsBooking(true);
    const currentSlotFee = getSlotFeeForDuration(slotDuration);
    const merchandiseBudget = getOrderBudgetRange(cart).maxSum;
    // Total deposit required = product budget held safely + slot fee for dedicated shopper
    const requiredDeposit = merchandiseBudget + currentSlotFee;
    const shortfall = Math.max(0, requiredDeposit - (user.walletBalance || 0));

    // Finalizes the order and deducts the slot fee after wallet has sufficient funds
    const finalizeOrder = async (
      confirmedBalance?: number,
      razorpayTopup?: {
        amount: number;
        razorpayPaymentId: string;
        razorpayOrderId?: string;
        razorpaySignature?: string;
      }
    ) => {
      try {
        // Wait for any in-flight cart write to finish before placing order so it cannot overwrite DB cart clearance
        await cartSyncChainRef.current.catch(() => { });
        const slotKey = `${selectedDate}|${selectedSlotWindow}`;
        const res = await fetch('/api/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({
            userId: user.id,
            email: user.email,
            slotKey,
            slotDate: selectedDate,
            slotWindow: selectedSlotWindow,
            slotLabel: `${selectedDate} · ${selectedSlotWindow}`,
            slotDurationHours: slotDuration,
            slotTier: isPremiumSlotMode || slotDuration === PREMIUM_FULL_DAY_DURATION ? 'premium' : 'local',
            slotFee: currentSlotFee,
            items: cart,
            razorpayTopup,
            preferredStore:
              cart
                .map((i) => i.notes?.match(/Preferred Store Location:\s*(.+)/)?.[1]?.trim() || '')
                .find(Boolean) || undefined,
            customerNotes: itemRequirement || deliveryNotes || '',
            shippingAddress: {
              name: activeAddress.name || user.name || 'Recipient',
              phone: contactPhone,
              line1: activeAddress.line1 || '',
              line2: activeAddress.line2 || '',
              city: activeAddress.city || '',
              region: activeAddress.region || '',
              zip: activeAddress.zip || '',
              country: activeAddress.country || 'India',
              label: activeAddress.label || 'Home',
              deliveryNotes: deliveryNotes || '',
              marketLocation: 'Direct Stores & Markets Across India',
              marketNotes: '',
            },
          }),
        });
        const data = await res.json();
        if (data.success) {
          const parsedFinalBal = Number(data.newWalletBalance);
          const finalBal = data.newWalletBalance !== undefined && data.newWalletBalance !== null && Number.isFinite(parsedFinalBal)
            ? parsedFinalBal
            : ((confirmedBalance !== undefined ? confirmedBalance : Number(user.walletBalance || 0)) - currentSlotFee);
          setUser(prev => ({ ...prev, walletBalance: finalBal }));
          try {
            localStorage.setItem('visasra_customer_session_v1', JSON.stringify({ ...user, walletBalance: finalBal }));
            if (data.token) {
              localStorage.setItem('visasra_token', data.token);
            }
          } catch { }

          // 1. Instant optimistic reflection: prepend valid order into orders state
          const bookedCartItems = [...cart];
          const validOrder = (data.order && data.order.id && data.order.orderNumber) ? data.order : {
            id: `ord-${Date.now()}`,
            orderNumber: `VIS-${Math.floor(10000 + Math.random() * 90000)}`,
            slotKey,
            slotDate: selectedDate,
            slotWindow: selectedSlotWindow,
            slotLabel: `${selectedDate} · ${selectedSlotWindow}`,
            status: 'confirmed',
            trackingStage: 'slot_confirmed',
            totalAmount: merchandiseBudget,
            items: bookedCartItems.map((c, i) => ({
              id: `item-${Date.now()}-${i}`,
              name: c.name,
              qty: c.qty,
              estMin: c.priceMin,
              estMax: c.priceMax,
              image: c.image,
              status: 'waiting',
              options: [],
            })),
          };

          setOrders(prev => [validOrder, ...prev.filter(o => o && o.id !== validOrder.id)]);
          // Mark cached orders as up-to-date so subsequent tab switches are instantaneous
          lastOrdersFetchRef.current = Date.now();

          // 2. Clear booking wizard state & clear database cart (already cleared atomically on server)
          cartRevisionRef.current++;
          cartRef.current = [];
          setCart([]);
          if (user?.id) {
            localStorage.removeItem(`visasra_cart_v2_${user.id}`);
            clearCartDirty(user.id);
          }
          purgeLegacyCartStorage(user?.id);
          localStorage.removeItem('visasra_cart_v2_guest');
          localStorage.removeItem('visasra_cart_dirty_v2_guest');
          broadcastCartToTabs([], user?.id);
          setItemRequirement('');
          setDeliveryNotes('');
          setBookingStep(1);
          setIsPremiumSlotMode(false);
          setSlotDuration(3);
          try {
            sessionStorage.removeItem('visasra_premium_slot_mode');
          } catch { }
          setShowTripDetailsModal(false);

          // 3. Open celebration modal "Order Placed Successfully! 🎉"
          setOrderPlacedSuccess(validOrder);
        } else {
          showToast(data.error || 'Booking failed');
        }
      } catch {
        showToast('Booking failed');
      } finally {
        setIsBooking(false);
      }
    };

    // If wallet has insufficient funds, prompt user to deposit the shortfall via Razorpay
    if (shortfall > 0) {
      try {
        await openRazorpayPayment({
          amount: shortfall,
          description: `Visasra Sourcing Deposit & Slot Booking (${selectedDate})`,
          prefill: {
            name: activeAddress?.name || user.name,
            email: user.email,
            contact: contactPhone,
          },
          onSuccess: async (paymentId: string, orderId?: string, signature?: string) => {
            showToast('Payment captured! Confirming your booking...');
            const expectedBal = Number(user.walletBalance || 0) + shortfall;
            await finalizeOrder(expectedBal, {
              amount: shortfall,
              razorpayPaymentId: paymentId,
              razorpayOrderId: orderId,
              razorpaySignature: signature,
            });
          },
          onDismiss: () => {
            showToast('Razorpay payment cancelled. No money was added to your wallet.');
            setIsBooking(false);
          },
          onError: () => {
            showToast('Razorpay payment failed. Please try again.');
            setIsBooking(false);
          },
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to launch Razorpay payment';
        showToast(msg);
        setIsBooking(false);
      }
      return;
    }

    // User already has enough balance in Visasra Money — book directly
    await finalizeOrder();
  };

  const [payingShippingOrderId, setPayingShippingOrderId] = useState<string | null>(null);

  // Pay Post-Purchase Shipping & Packing Bill (Wallet + Razorpay shortfall top-up if needed)
  const handlePayShippingBill = async (targetOrder: {
    id: string;
    orderNumber?: string;
    shippingFee?: number | null;
    customsFee?: number | null;
    parcelWeightKg?: number | null;
  }) => {
    if (!targetOrder?.id) return;
    const totalDue = Math.max(0, Number(targetOrder.shippingFee || 0) + Number(targetOrder.customsFee || 0));
    const currentBal = Number(user.walletBalance || 0);
    const shortfall = Math.max(0, Math.ceil(totalDue - currentBal));

    const executeWalletDebit = async () => {
      try {
        const res = await fetch('/api/orders/shipping-pay', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({
            orderId: targetOrder.id,
            userId: user.id,
            email: user.email,
          }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          const parsedBal = Number(data.newWalletBalance);
          const nextBal = Number.isFinite(parsedBal) ? parsedBal : Math.max(0, currentBal - totalDue);
          setUser(prev => ({ ...prev, walletBalance: nextBal }));
          try {
            localStorage.setItem('visasra_customer_session_v1', JSON.stringify({ ...user, walletBalance: nextBal }));
          } catch { }
          setOrders(prev =>
            prev.map(o =>
              o && o.id === targetOrder.id
                ? { ...o, shippingPaymentStatus: 'paid', shippingPaidAt: new Date().toISOString() }
                : o
            )
          );
          setTrackingData(prev =>
            prev && (prev.orderNumber === targetOrder.orderNumber || trackOrderSlot)
              ? { ...prev, shippingPaymentStatus: 'paid', shippingPaidAt: new Date().toISOString() }
              : prev
          );
          showToast(data.message || 'Shipping fee paid! Your parcel is cleared for dispatch.');
          loadData(user, true);
        } else {
          showToast(data.error || 'Shipping payment failed');
        }
      } catch {
        showToast('Network error paying shipping fee');
      } finally {
        setPayingShippingOrderId(null);
      }
    };

    setPayingShippingOrderId(targetOrder.id);
    if (shortfall > 0) {
      try {
        await openRazorpayPayment({
          amount: shortfall,
          description: `Shipping Fee Top-up for #${targetOrder.orderNumber || 'Order'}`,
          prefill: {
            name: user.name,
            email: user.email,
            contact: customerPhone || user.phone,
          },
          onSuccess: async (paymentId: string, rzpOrderId?: string, signature?: string) => {
            try {
              const walletRes = await fetch('/api/wallet', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  userId: user.id,
                  email: user.email,
                  amount: shortfall,
                  razorpayPaymentId: paymentId,
                  razorpayOrderId: rzpOrderId,
                  razorpaySignature: signature,
                  note: `Shipping Top-up for #${targetOrder.orderNumber || 'Order'}`,
                }),
              });
              const walletData = await walletRes.json();
              if (!walletRes.ok || !walletData.success) {
                showToast(walletData.error || 'Payment verification failed');
                setPayingShippingOrderId(null);
                return;
              }
              await executeWalletDebit();
            } catch {
              showToast('Failed to verify shipping payment');
              setPayingShippingOrderId(null);
            }
          },
          onError: () => {
            showToast('Shipping payment cancelled or failed.');
            setPayingShippingOrderId(null);
          },
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to start payment';
        showToast(msg);
        setPayingShippingOrderId(null);
      }
      return;
    }

    await executeWalletDebit();
  };

  // Add Money to Wallet via Razorpay
  const handleAddMoney = async (amt: number) => {
    try {
      await openRazorpayPayment({
        amount: amt,
        description: 'Visasra Money Wallet Top-up',
        prefill: {
          name: user.name,
          email: user.email,
          contact: customerPhone || user.phone,
        },
        onSuccess: async (paymentId: string, orderId?: string, signature?: string) => {
          // Instant optimistic feedback: reflect balance immediately
          const optimisticBal = user.walletBalance + amt;
          setUser(prev => ({ ...prev, walletBalance: optimisticBal }));
          showToast(`Payment received! Crediting ₹${amt.toLocaleString('en-IN')} to Visasra Money...`);

          try {
            const res = await fetch('/api/wallet', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                userId: user.id,
                email: user.email,
                amount: amt,
                razorpayPaymentId: paymentId,
                razorpayOrderId: orderId,
                razorpaySignature: signature,
                note: 'Wallet Top-up via Razorpay',
              }),
            });
            const data = await res.json();
            if (data.success) {
              const parsedNewBal = Number(data.balance);
              const newBal = data.balance !== undefined && data.balance !== null && Number.isFinite(parsedNewBal) ? parsedNewBal : optimisticBal;
              setUser(prev => ({ ...prev, walletBalance: newBal }));
              try {
                localStorage.setItem('visasra_customer_session_v1', JSON.stringify({ ...user, walletBalance: newBal }));
              } catch { }
              showToast(`✓ ₹${amt.toLocaleString('en-IN')} added to Visasra Money!`);
            }
          } catch {
            showToast('Wallet balance will synchronize shortly');
          }
        },
        onDismiss: () => {
          showToast('Razorpay payment cancelled. No funds were added.');
        },
        onError: () => {
          showToast('Razorpay payment failed. Please try again.');
        },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to launch Razorpay';
      showToast(msg);
    }
  };

  // Prevent SSR/client hydration flicker before session is restored (covered smoothly by launch animation)
  if (!mounted) {
    return null;
  }

  // If Logged Out: Show Customer Authentication Screen
  if (!isLoggedIn) {
    return (
      <>
        <AuthScreen
          onAuthSuccess={handleAuthSuccess}
          showToast={showToast}
          pendingReferralCode={pendingReferralCode}
          pendingReferrerName={pendingReferrerName}
        />
        {/* Toast Notification */}
        <div
          id="toast"
          className={`toast ${toastMsg ? 'show on' : ''} ${toastMsg && /error|failed|incorrect|invalid|not found|no account|warning|please sign in/i.test(toastMsg)
            ? 'toast-error'
            : toastMsg && /added|success|congratulations|welcome|approved|saved|updated/i.test(toastMsg)
              ? 'toast-success'
              : ''
            }`}
        >
          {toastMsg && /error|failed|incorrect|invalid|not found|no account|warning|please sign in/i.test(toastMsg) ? (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          ) : toastMsg && /added|success|congratulations|welcome|approved|saved|updated/i.test(toastMsg) ? (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
              <polyline points="20 6 9 17 4 12" />
            </svg>
          ) : (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
          )}
          <span>{toastMsg}</span>
        </div>
      </>
    );
  }

  // Logged In: Show one-time post-login Referral Code screen for new signups & 0-order users (with top-right Skip)
  const shouldShowPostLoginReferral =
    manualReferralPromptOpen ||
    (referralCheckReady &&
      Boolean(user.id) &&
      user.referralPromptCompleted === false &&
      !user.referredByUserId &&
      typeof user.ordersCount === 'number' &&
      user.ordersCount === 0 &&
      orders.length === 0);

  if (shouldShowPostLoginReferral) {
    const isErrorToast = Boolean(toastMsg && /error|failed|incorrect|invalid|not found|cannot|could not|unable|warning/i.test(toastMsg));
    return (
      <>
        <ReferralPromptScreen
          user={user}
          initialCode={pendingReferralCode && pendingReferralCode !== user.referralCode ? pendingReferralCode : ''}
          initialReferrerName={pendingReferralCode && pendingReferralCode !== user.referralCode ? pendingReferrerName : ''}
          authHeaders={getAuthHeaders()}
          onSwitchAccount={handleLogout}
          showToast={showToast}
          onSyncSuccess={(syncData) => {
            setUser((prev) => {
              const synced = {
                ...prev,
                referralPromptCompleted: true,
                referredByUserId: syncData.referredByUserId || prev.referredByUserId,
                referralCodeUsed: syncData.referralCodeUsed || prev.referralCodeUsed,
              };
              try {
                localStorage.setItem('visasra_customer_session_v1', JSON.stringify(synced));
              } catch { }
              return synced;
            });
            fetchReferralSummary(user);
          }}
          onSyncFailed={(errorMsg) => {
            setUser((prev) => {
              const reverted = {
                ...prev,
                referralPromptCompleted: false,
                referralCodeUsed: null,
                referredByUserId: null,
              };
              try {
                localStorage.setItem('visasra_customer_session_v1', JSON.stringify(reverted));
              } catch { }
              return reverted;
            });
            showToast(errorMsg);
          }}
          onComplete={(updatedUser, appliedMessage) => {
            if (updatedUser) {
              const merged = { ...user, ...updatedUser, referralPromptCompleted: true };
              setUser(merged);
              try {
                localStorage.setItem('visasra_customer_session_v1', JSON.stringify(merged));
              } catch { }
            } else {
              setUser((prev) => ({ ...prev, referralPromptCompleted: true }));
            }
            try {
              localStorage.removeItem('visasra_pending_ref');
              localStorage.removeItem('visasra_pending_ref_meta');
              document.cookie = 'visasra_ref=; Path=/; Max-Age=0; SameSite=Lax';
            } catch { }
            setPendingReferralCode('');
            setPendingReferrerName('');
            setManualReferralPromptOpen(false);
            fetchReferralSummary(updatedUser || user);
            if (appliedMessage) {
              showToast(appliedMessage);
            }
          }}
        />
        <div id="toast" className={`toast ${toastMsg ? `show on ${isErrorToast ? 'toast-error' : 'toast-success'}` : ''}`}>
          <span>{toastMsg}</span>
        </div>
      </>
    );
  }

  // Logged In: Render Exact Original Sidenav + #app
  return (
    <>

      {/* Sidenav (Desktop) */}
      <nav className="sidenav" id="sidenav">
        <div className="sidenav-brand" onClick={() => navigateToTab('home')}>
          <img src="/images/logo/visasra-logo.png" alt="" className="sidenav-brand-logo" />
          <span className="brand-text">VISASRA</span>
        </div>

        <button className={`nav-btn ${activeTab === 'home' || (activeTab === 'categories' && specialOpenedFromHome) ? 'active' : ''}`} onClick={() => navigateToTab('home')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 11L12 4l8 7" /><path d="M6 10v9h5v-5h2v5h5v-9" /></svg>
          Home
        </button>
        <button className={`nav-btn ${activeTab === 'categories' && !specialOpenedFromHome ? 'active' : ''}`} onClick={() => navigateToTab('categories')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="4" width="7" height="7" rx="1.2" /><rect x="13" y="4" width="7" height="7" rx="1.2" /><rect x="4" y="13" width="7" height="7" rx="1.2" /><rect x="13" y="13" width="7" height="7" rx="1.2" /></svg>
          Categories
        </button>
        <button className={`nav-btn ${activeTab === 'bookslot' ? 'active' : ''}`} onClick={() => navigateToTab('bookslot')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></svg>
          Uploads
        </button>
        <button
          className={`nav-btn ${activeTab === 'orders' ? 'active' : ''}`}
          onClick={() => {
            navigateToTab('orders');
            loadData(user);
          }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="3" width="14" height="18" rx="2" /><line x1="8" y1="8" x2="16" y2="8" /><line x1="8" y1="12" x2="16" y2="12" /><line x1="8" y1="16" x2="13" y2="16" /></svg>
          Orders
          {orders.length > 0 && <span className="nb-badge">{orders.length}</span>}
        </button>
        <button
          className={`nav-btn ${activeTab === 'live-shopping' ? 'active' : ''}`}
          onClick={() => {
            manualLiveSlotSelectedRef.current = false;
            const bestSlot = pickBestLiveSlot(orders);
            setLiveSessionSlot(bestSlot);
            loadData(user, true);
            navigateToTab('live-shopping');
          }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polygon points="23 7 16 12 23 17 23 7" /><rect x="1" y="5" width="15" height="14" rx="2" ry="2" /></svg>
          Live Shopping
          <span className="nb-badge" style={{ background: '#22C55E', color: '#fff', fontSize: 10, padding: '2px 5px' }}>LIVE</span>
        </button>
        <button className={`nav-btn ${activeTab === 'cart' ? 'active' : ''}`} onClick={() => navigateToTab('cart')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 8V6a3 3 0 0 1 6 0v2" /><path d="M6 8h12l-1 12H7L6 8z" /></svg>
          Cart
          {cart.length > 0 && <span className="nb-badge">{cart.length}</span>}
        </button>
        <button className={`nav-btn ${activeTab === 'profile' ? 'active' : ''}`} onClick={() => navigateToTab('profile')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 4-6 8-6s8 2 8 6" /></svg>
          Profile
        </button>
      </nav>

      {/* Main #app Container */}
      <div id="app" className={`app-tab-${activeTab}`}>
        {/* Mobile Topbar */}
        <div className="topbar">
          <div className="wordmark" onClick={() => navigateToTab('home')}>
            <img src="/images/logo/visasra-logo.png" alt="" className="wordmark-logo" />
            <span className="brand-text">VISASRA</span>
          </div>
          <div className="top-actions">
            <button className="top-btn" onClick={() => navigateToTab('wallet')} aria-label="Wallet">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="6" width="18" height="13" rx="3" /><path d="M3 10h18" /><circle cx="16.5" cy="14.5" r="1.2" /></svg>
              Wallet
            </button>
            <button className="top-btn" onClick={() => navigateToTab('cart')} aria-label="Cart">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 8V6a3 3 0 0 1 6 0v2" /><path d="M6 8h12l-1 12H7L6 8z" /></svg>
              {cart.length > 0 && <span className="nb-badge">{cart.length}</span>}
              Cart
            </button>
          </div>
        </div>

        {/* Mobile Search Drawer */}
        <div className={`mobile-search ${mobileSearchOpen ? 'open' : ''}`} id="mobileSearch">
          {renderSearchBar(true)}
        </div>

        {/* Screens View Container */}
        <div className={`screens ${activeTab === 'categories' && !selectedCategoryForView && !selectedSpecialForView ? 'screens-cat-root' : ''}`}>
          {/* ================= SCREEN 1: HOME ================= */}
          {activeTab === 'home' && (
            <HomeTab
              user={user}
              cart={cart}
              orders={orders}
              categories={categories}
              specialCategories={specialCategories}
              onSelectSpecialCategory={(slug) => {
                if (slug === 'all') {
                  setActiveCategoryFilter('all');
                  navigateToTab('categories');
                  return;
                }
                const matched = specialCategories.find(s => s.slug === slug);
                if (matched) {
                  handleSelectSpecialCategory(matched, true);
                } else if (isWebpickSpecial(slug)) {
                  navigateToTab('webpick');
                } else if (isCustomizationSpecial(slug)) {
                  setCustomSubView('form');
                  setCustomOrderFocusId(null);
                  navigateToTab('customisation');
                } else if (isPremiumSlotSpecial(slug)) {
                  activatePremiumSlotMode(true);
                } else {
                  setActiveCategoryFilter(slug);
                  navigateToTab('categories');
                }
              }}
              popularProducts={popularProducts}
              addedFeedbackId={addedFeedbackId}
              onNavigate={(tab) => {
                navigateToTab(tab);
                if (tab === 'orders') loadData(user);
              }}
              onSelectCategory={(cat) => handleSelectCategory(cat)}
              onAddToCart={addToCart}
              onLiveSession={(slotKey) => {
                manualLiveSlotSelectedRef.current = true;
                setLiveSessionSlot(slotKey);
                navigateToTab('live-shopping');
              }}
              onTrackOrder={handleTrackOrder}
              renderSearchBar={renderSearchBar}
            />
          )}

          {/* ================= SCREEN 2: CATEGORIES & CATALOG (4-TIER: SPECIAL -> CATEGORIES -> SUBCATEGORIES/PRODUCTS -> TYPES) ================= */}
          {activeTab === 'categories' && (
            <section
              className={`screen active ${!selectedCategoryForView && !selectedSpecialForView ? 'screen-categories-root' : ''}`}
              data-screen="categories"
            >
              {/* Tier 1: All Categories Grid (Persistent DOM for zero image reload/flicker) */}
              <div className={`cat-tier1-wrap ${(selectedCategoryForView || selectedSpecialForView) ? 'is-hidden' : ''}`}>
                <div className="cat-tier1-inner">
                  <img className="corner-leaf" src="/images/decor/visasra-corner-flourish.png?v=1" alt="" aria-hidden="true" />
                  <button type="button" className="back-row" onClick={handleGoBack} aria-label="Back">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
                    <span>Back</span>
                  </button>
                  <div className="desk-header">
                    {renderSearchBar(false)}
                  </div>
                  <div className="page-title">Categories</div>
                  <div className="page-sub">Explore products, festive collections, event essentials and customization — all in one place.</div>

                  {/* ================= SPECIAL CATEGORIES (FESTIVALS, EVENTS, CUSTOMIZATION) ================= */}
                  {specialCategories.length > 0 && (
                    <div className="special-cat-grid">
                      {specialCategories.filter(sc => sc.isActive).map(sc => (
                        <div
                          key={sc.id}
                          className="special-cat-card"
                          onClick={() => handleSelectSpecialCategory(sc, false)}
                        >
                          <img
                            src={sc.image || '/images/placeholders/placeholder-category.svg'}
                            alt={sc.title}
                            className="special-cat-bg-img"
                            loading="eager"
                            onError={(e) => {
                              const target = e.currentTarget;
                              if (!target.src.includes('placeholder-category.svg')) {
                                target.src = '/images/placeholders/placeholder-category.svg';
                              }
                            }}
                          />
                          <div className="cat-tile-body">
                            <div className="name">{sc.title}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* ================= SHOP BY CATEGORY HEADER ================= */}
                  <div className="cat-section-header" style={{ marginTop: 22 }}>
                    <div className="cat-section-title">Shop by category</div>
                  </div>

                  {/* ================= CATEGORY GRID ================= */}
                  <div className="cat-page-grid" id="catPageGrid">
                    {(() => {
                      const filtered = categories.filter(c => !(c.group && c.group !== 'general'));

                      if (filtered.length === 0) {
                        return (
                          <div style={{ textAlign: 'center', padding: '50px 20px', color: '#64748B', gridColumn: '1 / -1' }}>
                            <div style={{ fontSize: 36, marginBottom: 10 }}>🛍️</div>
                            <div style={{ fontSize: 16, fontWeight: 700, color: '#1E293B' }}>No subcategories linked to this collection yet</div>
                            <div style={{ fontSize: 13, color: '#64748B', marginTop: 4 }}>
                              You can assign categories to this Special Collection anytime in the Master Dev Studio.
                            </div>
                            <button
                              type="button"
                              onClick={() => setActiveCategoryFilter('all')}
                              style={{ marginTop: 16, background: '#0284C7', color: '#fff', border: 'none', padding: '8px 20px', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                            >
                              Browse All Categories
                            </button>
                          </div>
                        );
                      }

                      return filtered.map(c => (
                        <div
                          key={c.id}
                          className="cat-tile home-cat"
                          onClick={() => {
                            handleSelectCategory(c);
                          }}
                        >
                          <img
                            src={c.image || '/images/placeholders/placeholder-category.svg'}
                            alt={c.name}
                            className="cat-tile-bg-img"
                            loading="eager"
                            decoding="async"
                            onError={(e) => {
                              const target = e.currentTarget;
                              if (!target.src.includes('placeholder-category.svg')) {
                                target.src = '/images/placeholders/placeholder-category.svg';
                              }
                            }}
                          />
                          <div className="cat-tile-body">
                            <div className="name">{c.name}</div>
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                </div>
                <div className="cat-leaves-decor" aria-hidden="true">
                  <img src="/images/decor/category-leaves.png" alt="" />
                </div>
              </div>

              {/* Tier 1.5: Dedicated Special Collection Subcategories Drill-Down (e.g. Events -> Housewarming ceremony) */}
              {selectedSpecialForView && !selectedCategoryForView && (() => {
                const specialSubcats = categories.filter(c => {
                  const cGroups = (c.group || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
                  return cGroups.includes(selectedSpecialForView.slug.toLowerCase());
                });
                const displayedSubcats = specialSubcats.filter(c =>
                  c.name.toLowerCase().includes(specialSearchQuery.toLowerCase())
                );

                return (
                  <div>
                    <button
                      type="button"
                      className="back-row"
                      onClick={handleGoBack}
                      aria-label={specialOpenedFromHome ? 'Back to Home' : 'All Categories'}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
                      <span>{specialOpenedFromHome ? 'Back to Home' : 'All Categories'}</span>
                    </button>

                    <div className="cat-detail-hero">
                      <img
                        src={selectedSpecialForView.bannerImage || selectedSpecialForView.image || '/images/placeholders/placeholder-category.svg'}
                        alt={selectedSpecialForView.title}
                        className="cd-hero-banner-img cd-hero-img-desktop"
                      />
                      <img
                        src={selectedSpecialForView.bannerMobileImage || selectedSpecialForView.bannerImage || selectedSpecialForView.mobileImage || selectedSpecialForView.image || '/images/placeholders/placeholder-category.svg'}
                        alt={selectedSpecialForView.title}
                        className="cd-hero-banner-img cd-hero-img-mobile"
                      />
                      <div className="cat-detail-hero-content">
                        <h2>{selectedSpecialForView.title}</h2>
                      </div>
                    </div>

                    <div className="cd-body">
                      {specialSubcats.length > 0 && (
                        <div className="cd-search">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
                          <input
                            type="text"
                            placeholder={`Search subcategories in ${selectedSpecialForView.title}...`}
                            value={specialSearchQuery}
                            onChange={e => setSpecialSearchQuery(e.target.value)}
                          />
                        </div>
                      )}

                      <div className="section-title row">
                        <span>{selectedSpecialForView.title} Subcategories</span>
                        <span style={{ fontSize: 13, color: 'var(--text-dim)' }}>
                          {displayedSubcats.length} {displayedSubcats.length === 1 ? 'subcategory' : 'subcategories'}
                        </span>
                      </div>

                      {displayedSubcats.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '50px 20px', color: '#64748B', background: '#F8FAFC', borderRadius: 16, border: '1px dashed #CBD5E1', marginTop: 12 }}>
                          <div style={{ fontSize: 36, marginBottom: 10 }}>🛍️</div>
                          <div style={{ fontSize: 16, fontWeight: 700, color: '#1E293B' }}>
                            {specialSubcats.length === 0
                              ? `No subcategories in ${selectedSpecialForView.title} yet`
                              : `No subcategories matching "${specialSearchQuery}"`}
                          </div>
                          <div style={{ fontSize: 13, color: '#64748B', marginTop: 4 }}>
                            {specialSubcats.length === 0
                              ? `Add subcategories to ${selectedSpecialForView.title} in the Dev Studio.`
                              : 'Try clearing your search filter.'}
                          </div>
                        </div>
                      ) : (
                        <div className="cat-page-grid">
                          {displayedSubcats.map(c => (
                            <div
                              key={c.id}
                              className="cat-tile home-cat"
                              onClick={() => handleSelectCategory(c, true, false)}
                            >
                              <img
                                src={c.image || '/images/placeholders/placeholder-category.svg'}
                                alt={c.name}
                                className="cat-tile-bg-img"
                                loading="eager"
                                decoding="async"
                                onError={(e) => {
                                  const target = e.currentTarget;
                                  if (!target.src.includes('placeholder-category.svg')) {
                                    target.src = '/images/placeholders/placeholder-category.svg';
                                  }
                                }}
                              />
                              <div className="cat-tile-body">
                                <div className="name">{c.name}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {selectedCategoryForView && selectedProductForTypes && (
                /* Tier 3: Sub-Category / Product Varieties Detail (e.g. Cookware > Pans > Frying Pan, Appam Pan, etc.) */
                <div>
                  <button
                    type="button"
                    className="back-row"
                    onClick={handleGoBack}
                    aria-label={`Back to ${selectedCategoryForView.name}`}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
                    <span>Back to {selectedCategoryForView.name}</span>
                  </button>

                  <div className="page-title" style={{ marginTop: 4, marginBottom: 4 }}>
                    {selectedProductForTypes.name}
                  </div>
                  <div className="page-sub" style={{ marginBottom: 18 }}>
                    {selectedCategoryForView.name} · Choose your exact variety to customize and add to cart.
                  </div>

                  <div className="cd-body">
                    {/* Search inside this product's varieties */}
                    <div className="cd-search">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
                      <input
                        type="text"
                        placeholder={`Search ${selectedProductForTypes.name.toLowerCase()} types (e.g. Cast Iron, Non-Stick, Mini...)`}
                        value={typeSearchQuery}
                        onChange={e => setTypeSearchQuery(e.target.value)}
                      />
                    </div>

                    <div className="section-title row">
                      <span>Available Types &amp; Varieties</span>
                      <span style={{ fontSize: 13, color: 'var(--text-dim)' }}>
                        {(selectedProductForTypes.types || []).filter(t => t.name.toLowerCase().includes(typeSearchQuery.toLowerCase())).length} varieties available
                      </span>
                    </div>

                    <div className="cd-product-list">
                      {(selectedProductForTypes.types || [])
                        .filter(t => t.name.toLowerCase().includes(typeSearchQuery.toLowerCase()))
                        .map(t => {
                          const mid = t.mid || selectedProductForTypes.estMin;
                          const high = t.high || selectedProductForTypes.estMax;
                          const typeImg = t.image || getTypeImg(selectedCategoryForView.slug, selectedProductForTypes.name, t.name);

                          return (
                            <div
                              key={t.name}
                              className="cd-prod-card"
                              tabIndex={0}
                              role="button"
                              onClick={() => handleSelectProductVariety(t, typeImg, mid, high)}
                            >
                              <div className="cd-prod-photo">
                                <img
                                  src={typeImg}
                                  alt={t.name}
                                  loading="lazy"
                                  onError={(e) => {
                                    const target = e.target as HTMLImageElement;
                                    if (!target.src.includes('placeholder-item.svg')) {
                                      target.src = '/images/placeholders/placeholder-item.svg';
                                    }
                                  }}
                                />
                              </div>
                              <div className="cd-prod-name">{t.name}</div>
                              <div className="cd-prod-range">{formatRupeeRange(mid, high)}</div>
                              <button
                                type="button"
                                className="cat-add-btn"
                                style={{ marginTop: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                              >
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                  <circle cx="9" cy="21" r="1" />
                                  <circle cx="20" cy="21" r="1" />
                                  <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                                </svg>
                                <span>Add to Cart</span>
                              </button>
                            </div>
                          );
                        })}
                    </div>

                    {/* Sourcing Prompt */}
                    <div
                      className="custom-request-banner"
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        setCustomTitle(`Custom ${selectedProductForTypes.name}`);
                        navigateToTab('bookslot');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setCustomTitle(`Custom ${selectedProductForTypes.name}`);
                          navigateToTab('bookslot');
                        }
                      }}
                    >
                      <div className="custom-request-text">
                        <b>Need a unique size or custom variant of {selectedProductForTypes.name}?</b>
                        <p>Provide specific merchant instructions, photo references, or measurements.</p>
                      </div>
                      <button type="button" className="btn btn-sm btn-primary custom-request-cta">
                        Request Custom →
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {selectedCategoryForView && !selectedProductForTypes && (
                /* Tier 2: Category Products / Sub-Categories Drill-Down */
                <div>
                  <button
                    type="button"
                    className="back-row"
                    onClick={handleGoBack}
                    aria-label={selectedSpecialForView ? `Back to ${selectedSpecialForView.title}` : 'Back to all categories'}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
                    <span>{selectedSpecialForView ? `Back to ${selectedSpecialForView.title}` : 'All Categories'}</span>
                  </button>

                  <div className="cat-detail-hero">
                    <img
                      src={selectedCategoryForView.bannerImage || selectedCategoryForView.image || '/images/placeholders/placeholder-category.svg'}
                      alt={selectedCategoryForView.name}
                      className="cd-hero-banner-img cd-hero-img-desktop"
                    />
                    <img
                      src={selectedCategoryForView.bannerMobileImage || selectedCategoryForView.bannerImage || selectedCategoryForView.image || '/images/placeholders/placeholder-category.svg'}
                      alt={selectedCategoryForView.name}
                      className="cd-hero-banner-img cd-hero-img-mobile"
                    />
                    <div className="cat-detail-hero-content">
                      <h2>{selectedCategoryForView.name}</h2>
                    </div>
                  </div>

                  <div className="cd-body">
                    {/* Search inside this category */}
                    <div className="cd-search">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
                      <input
                        type="text"
                        placeholder={`Search within ${selectedCategoryForView.name}...`}
                        value={catSearchQuery}
                        onChange={e => setCatSearchQuery(e.target.value)}
                      />
                    </div>

                    <div className="section-title row">
                      <span>Available Sub-categories &amp; Items</span>
                      <span style={{ fontSize: 13, color: 'var(--text-dim)' }}>
                        {(selectedCategoryForView.products || []).filter(p => p.name.toLowerCase().includes(catSearchQuery.toLowerCase())).length} items
                      </span>
                    </div>

                    <div className="cat-product-grid">
                      {(selectedCategoryForView.products || [])
                        .filter(p => p.name.toLowerCase().includes(catSearchQuery.toLowerCase()))
                        .map(p => {
                          const hasTypes = p.types && p.types.length > 0;
                          const prodImg = p.image || getProductImg(selectedCategoryForView.slug, p.name);
                          const cardPhotos = (p.images && p.images.length > 0)
                            ? p.images.slice(0, 4)
                            : (hasTypes && p.types)
                              ? [prodImg, ...p.types.slice(0, 3).map(t => t.image || getTypeImg(selectedCategoryForView.slug, p.name, t.name))].slice(0, 4)
                              : [prodImg];

                          return (
                            <div key={p.id} className="cat-prod-card">
                              <div
                                className="cat-prod-img-wrap"
                                onClick={() => {
                                  if (hasTypes) {
                                    handleSelectProductForTypes(p);
                                  } else {
                                    setCustomizingProduct({
                                      ...p,
                                      image: resolveItemImage(p.image || prodImg, 'catalog', p.name),
                                      images: cardPhotos.filter((u) => !u.startsWith('/images/categories/')),
                                      categoryName: selectedCategoryForView.name,
                                    });
                                    setCustomizingQty(1);
                                    setCustomizingNotes('');
                                    setCustomizingImg(p.image || prodImg);
                                    setCustomizingImgs([]);
                                    setActiveProductPhotoIdx(0);
                                  }
                                }}
                                style={{ cursor: 'pointer' }}
                              >
                                <img
                                  src={prodImg}
                                  alt={p.name}
                                  className="cat-prod-img"
                                  onError={(e) => {
                                    const target = e.target as HTMLImageElement;
                                    if (!target.src.includes('placeholder-item.svg')) {
                                      target.src = '/images/placeholders/placeholder-item.svg';
                                    }
                                  }}
                                />
                                {hasTypes ? (
                                  <span className="cat-prod-tag" style={{ background: '#0A3A6B', color: '#fff' }}>
                                    {p.types?.length} Varieties
                                  </span>
                                ) : (p.tag && !p.tag.toLowerCase().includes('artisan')) ? (
                                  <span className="cat-prod-tag">{p.tag}</span>
                                ) : null}
                              </div>

                              <div className="cat-prod-body">
                                <div className="cat-prod-name">{p.name}</div>
                                <div className="est-budget-badge">
                                  <div className="est-budget-val">Est. Budget: {formatRupeeRange(p.estMin, p.estMax)}</div>
                                  {hasTypes && (
                                    <span className="est-budget-sub">
                                      {`${p.types?.length} distinct sub-types available`}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  className="cat-add-btn"
                                  style={hasTypes ? { background: '#0A3A6B', color: '#fff', borderColor: '#08264A' } : { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                                  onClick={() => {
                                    if (hasTypes) {
                                      handleSelectProductForTypes(p);
                                    } else {
                                      setCustomizingProduct({
                                        ...p,
                                        image: resolveItemImage(prodImg, 'catalog', p.name),
                                        images: cardPhotos.filter((u) => !u.startsWith('/images/categories/')),
                                        categoryName: selectedCategoryForView.name,
                                      });
                                      setCustomizingQty(1);
                                      setCustomizingNotes('');
                                      setCustomizingImg(prodImg);
                                      setCustomizingImgs([]);
                                      setActiveProductPhotoIdx(0);
                                    }
                                  }}
                                >
                                  {hasTypes ? (
                                    <>
                                      Explore {p.types?.length} Varieties →
                                    </>
                                  ) : (
                                    <>
                                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                                        <circle cx="9" cy="21" r="1" />
                                        <circle cx="20" cy="21" r="1" />
                                        <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                                      </svg>
                                      <span>Add to Cart</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                    </div>

                    {/* Sourcing Prompt */}
                    <div
                      className="custom-request-banner"
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        setCustomTitle(`Custom item from ${selectedCategoryForView.name}`);
                        navigateToTab('bookslot');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setCustomTitle(`Custom item from ${selectedCategoryForView.name}`);
                          navigateToTab('bookslot');
                        }
                      }}
                    >
                      <div className="custom-request-text">
                        <b>Looking for something specific in {selectedCategoryForView.name}?</b>
                        <p>Describe any custom design or upload reference photos for your personal shopper.</p>
                      </div>
                      <button type="button" className="btn btn-sm btn-primary custom-request-cta">
                        Request Custom Item →
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* ================= SCREEN 2B: DEDICATED WEBPICK / STORE LINK PAGE ================= */}
          {activeTab === 'webpick' && (
            <StoreLinkTab
              cart={cart}
              onlinePlatform={onlinePlatform}
              setOnlinePlatform={setOnlinePlatform}
              onlineUrl={onlineUrl}
              setOnlineUrl={setOnlineUrl}
              onlineTitle={onlineTitle}
              setOnlineTitle={setOnlineTitle}
              onlinePrice={onlinePrice}
              setOnlinePrice={setOnlinePrice}
              onlineImgs={onlineImgs}
              setOnlineImgs={setOnlineImgs}
              onlineNotes={onlineNotes}
              setOnlineNotes={setOnlineNotes}
              onlineAddedFeedback={onlineAddedFeedback}
              onSubmitOnlineItem={handleAddOnlineItem}
              onRemoveItem={handleRemoveCartItem}
              onProceedToBookSlot={() => {
                navigateToTab('cart');
              }}
              onBack={handleGoBack}
              renderMultiImageUploadBox={renderMultiImageUploadBox}
            />
          )}

          {/* ================= SCREEN 3: UPLOADS (CUSTOM PRODUCT REQUESTS ONLY) ================= */}
          {activeTab === 'bookslot' && (
            <section className="screen active" data-screen="bookslot" style={{ maxWidth: 880, margin: '0 auto', paddingBottom: 60 }}>
              <button type="button" className="back-row" onClick={handleGoBack} aria-label="Back">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
                <span>Back</span>
              </button>

              <div style={{ marginTop: 12, marginBottom: 18 }}>
                <h1 className="bookslot-title" style={{ margin: '0 0 4px', textAlign: 'left' }}>
                  Upload Custom Item
                </h1>
                <div style={{ fontSize: 13.5, color: '#64748B', lineHeight: 1.5 }}>
                  Tell your personal shopper what to craft or source, share an optional Google Maps store location, and add reference photos to your Cart.
                </div>
              </div>

              {/* Customize Product Form (What's On Your Mind) */}
              <form onSubmit={handleAddCustomItem} style={{ background: '#FAF5FF', border: '1.5px solid #E9D8FD', borderRadius: 16, padding: 18, marginBottom: 22 }}>
                <div style={{ fontWeight: 800, fontSize: 15, color: '#6B21A8', marginBottom: 3 }}>
                  What&apos;s On Your Mind? Customize Any Product:
                </div>
                <div style={{ fontSize: 12, color: '#7E22CE', marginBottom: 14 }}>
                  You can customize any product, specify design requirements, share a preferred store link on Maps, and upload up to 4 reference pictures.
                </div>

                <label style={{ display: 'block', marginBottom: 10 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>Item Name / Title *</span>
                  <input
                    type="text"
                    className="inp"
                    placeholder="What's on your mind? e.g. Traditional Matte Finish Kemp Temple Jewellery Set"
                    value={customTitle}
                    onChange={e => setCustomTitle(e.target.value)}
                    required
                  />
                </label>

                <label style={{ display: 'block', marginBottom: 10 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>Detailed Specifications / Design Preference</span>
                  <textarea
                    className="inp"
                    rows={5}
                    style={{ minHeight: 120, resize: 'vertical', lineHeight: 1.5, padding: '10px 14px' }}
                    placeholder="e.g. Peacock motif, ruby red stones, antique matte gold finish, approx 22-inch necklace with matching jhumkas"
                    value={customDesc}
                    onChange={e => setCustomDesc(e.target.value)}
                  />
                </label>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: 12, alignItems: 'end' }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap' }}>Min (₹)</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      className="inp"
                      placeholder="0"
                      value={customMin}
                      onChange={e => {
                        const val = e.target.value.replace(/\D/g, '');
                        setCustomMin(val.replace(/^0+(?=\d)/, ''));
                      }}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap' }}>Max (₹)</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      className="inp"
                      placeholder="0"
                      value={customMax}
                      onChange={e => {
                        const val = e.target.value.replace(/\D/g, '');
                        setCustomMax(val.replace(/^0+(?=\d)/, ''));
                      }}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap' }}>Quantity</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      className="inp"
                      placeholder="1"
                      value={customQty}
                      onChange={e => {
                        const val = e.target.value.replace(/\D/g, '');
                        setCustomQty(val.replace(/^0+(?=\d)/, ''));
                      }}
                    />
                  </label>
                </div>

                <div style={{ marginBottom: 14 }}>
                  <label style={{ display: 'block', marginBottom: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>
                      Preferred Store Location (Optional — Google Maps Link or Store Name)
                    </span>
                    <input
                      type="text"
                      className="inp"
                      placeholder="Paste Google Maps share link (maps.app.goo.gl) or store name & area"
                      value={customStoreLocation}
                      onChange={e => setCustomStoreLocation(e.target.value)}
                    />
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 11, color: '#64748B' }}>
                      Tip: In Google Maps, tap Share → Copy Link on your preferred store and paste it here.
                    </span>
                    {/^https?:\/\/[^\s]+/.test(customStoreLocation.trim()) && (
                      <a
                        href={customStoreLocation.trim().match(/https?:\/\/[^\s]+/)?.[0]}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontSize: 11.5, fontWeight: 700, color: '#0B4F9C', textDecoration: 'underline' }}
                      >
                        Preview in Maps ↗
                      </a>
                    )}
                  </div>
                </div>

                {renderMultiImageUploadBox(
                  customImgs,
                  setCustomImgs,
                  'Upload Reference Photos / Sketches (Up to 4 Pics)',
                  'Add up to 4 photos to help your personal shopper find the exact product'
                )}

                <button
                  type="submit"
                  className="btn-concierge-primary"
                  style={{
                    width: '100%',
                    justifyContent: 'center',
                    transition: 'all 0.2s ease',
                    ...(customAddedFeedback ? { background: '#0B4F9C', borderColor: '#071D3A', color: '#fff', transform: 'scale(0.99)', boxShadow: '0 2px 10px rgba(11, 79, 156, 0.35)' } : {})
                  }}
                >
                  {customAddedFeedback ? '✓ Added to Cart!' : '+ Add to Cart'}
                </button>
              </form>

              {/* Current Cart Summary + Direct Link to Cart & Slot Booking */}
              {cart.length > 0 && (
                <div style={{ background: '#FFFFFF', borderRadius: 16, border: '1.5px solid #CBD5E1', padding: 18, boxShadow: '0 4px 16px rgba(0, 0, 0, 0.03)' }}>
                  <div style={{ fontWeight: 800, fontSize: 14, color: '#071D3A', marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span>Your Cart ({cart.length} item{cart.length > 1 ? 's' : ''})</span>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => navigateToTab('cart')}
                      style={{ borderRadius: 999, padding: '7px 14px', fontSize: 12.5, fontWeight: 700 }}
                    >
                      View Cart &amp; Book Slot →
                    </button>
                  </div>
                  {cart.map(item => (
                    <div key={item.id} className="basket-item-row">
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'center' }}>
                        <img
                          src={resolveItemImage(item.image, item.sourceType)}
                          alt=""
                          className="basket-item-thumb"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = '/images/placeholders/placeholder-item.svg';
                          }}
                        />
                      </div>
                      <div className="basket-item-info">
                        <span className={`basket-source-tag ${item.sourceType === 'online' ? 'tag-online' : item.sourceType === 'mind' ? 'tag-mind' : 'tag-catalog'}`}>
                          {item.sourceType === 'online' ? 'Online Store' : item.sourceType === 'mind' ? 'Customized Product' : 'Catalog'}
                        </span>
                        <div className="basket-item-title">{item.name}</div>
                        <div className="basket-item-meta">
                          Est. {formatItemBudgetLine(item)}
                        </div>
                      </div>
                      <div className="basket-actions-col">
                        <button
                          type="button"
                          className="basket-edit-btn"
                          onClick={() => handleStartEditCartItem(item)}
                          title="Edit item details"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="basket-del-btn"
                          onClick={() => handleRemoveCartItem(item.id)}
                          title="Remove item"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* ================= SCREEN 3B: CUSTOMISATION & MY GO TO SHOP ================= */}
          {activeTab === 'customisation' && (
            <CustomisationTab
              user={user}
              isLoggedIn={isLoggedIn}
              savedAddresses={savedAddresses}
              customOrders={customOrders}
              loadingOrders={customOrdersLoading}
              onRefreshOrders={(force = true) => fetchCustomOrders(user, { force, silent: customOrders.length > 0 })}
              onOrderUpsert={(co) => {
                setCustomOrders((prev) => [co, ...prev.filter((x) => x.id !== co.id)]);
              }}
              onWalletUpdated={(newBal) => {
                setUser((prev) => {
                  const updated = { ...prev, walletBalance: newBal };
                  try {
                    localStorage.setItem('visasra_customer_session_v1', JSON.stringify(updated));
                  } catch { }
                  return updated;
                });
              }}
              onShowToast={showToast}
              onRequireLogin={() => navigateToTab('profile')}
              onBack={handleGoBack}
              getAuthHeaders={getAuthHeaders}
              initialSubView={customSubView}
              initialOrderId={customOrderFocusId}
            />
          )}

          {/* ================= SCREEN 4: ORDERS ================= */}
          {activeTab === 'orders' && (
            <OrdersTab
              orders={orders}
              customOrders={customOrders}
              onOpenCustomOrder={(coId) => {
                setCustomSubView('requests');
                setCustomOrderFocusId(coId);
                navigateToTab('customisation');
              }}
              onBack={handleGoBack}
              onJoinLiveShopping={(slotKey) => {
                setLiveSessionSlot(slotKey);
                navigateToTab('live-shopping');
              }}
              onTrackOrder={handleTrackOrder}
              onPayShippingBill={handlePayShippingBill}
              payingShippingOrderId={payingShippingOrderId}
              onRateShopper={(order) => {
                setRatingModalOrder(order);
                setReviewRating(5);
                setReviewComment('');
              }}
              onRefresh={() => loadData(user, true)}
            />
          )}

          {/* ================= SCREEN 5: CART & UNIFIED SLOT CHECKOUT (OPTION A) ================= */}
          {activeTab === 'cart' && (
            <CartTab
              cart={cart}
              onRemoveItem={handleRemoveCartItem}
              onEditItem={handleStartEditCartItem}
              checkoutStep={bookingStep}
              onStepChange={goToBookingStep}
              isPremiumSlotMode={isPremiumSlotMode}
              onExitPremiumSlot={exitPremiumSlotMode}
              onNavigate={(tab) => {
                navigateToTab(tab);
                if (tab === 'orders') loadData(user);
              }}
              onBack={handleGoBack}
              checkoutBody={
                <>
                  {/* ================= STEP 2: DELIVERY DETAILS & CONTACT ================= */}
                  {bookingStep === 2 && (
                    <div className="luxury-step-card">
                      <div className="luxury-step-header">
                        <div className="luxury-step-title">
                          <span>2. Delivery &amp; Contact Details</span>
                        </div>
                        <div className="luxury-step-subtitle">
                          Where should we courier your purchases? Enter your contact mobile and destination address.
                        </div>
                      </div>

                      {/* Contact Mobile */}
                      <div style={{ marginBottom: 20, background: '#F8FAFD', border: '1.5px solid #E2E8F0', borderRadius: 16, padding: 18 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 800, color: '#081E3B', marginBottom: 6 }}>
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#2563EB" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="5" y="2" width="14" height="20" rx="2" ry="2" />
                            <line x1="12" y1="18" x2="12.01" y2="18" />
                          </svg>
                          <span>WhatsApp &amp; Mobile Notification Number *</span>
                        </label>
                        <input
                          type="tel"
                          className="inp"
                          placeholder="e.g. +91 98765 43210 or +1 415 555 0199"
                          value={customerPhone}
                          onChange={e => setCustomerPhone(e.target.value)}
                        />
                        <div style={{ fontSize: 12, color: '#64748B', marginTop: 6, lineHeight: 1.45 }}>
                          Real-time shopping updates, store photo approvals, and dispatch alerts are sent to this number.
                        </div>
                      </div>

                      {/* Address Selection */}
                      <div style={{ fontSize: 14, fontWeight: 800, color: '#081E3B', marginBottom: 10 }}>
                        International Shipping Destination:
                      </div>

                      {savedAddresses.length === 0 && !isAddingAddress && (
                        <div style={{ background: '#F8FAFD', border: '1.5px dashed #CBD5E1', borderRadius: 14, padding: '20px 16px', textAlign: 'center', marginBottom: 14 }}>
                          <div style={{ width: 44, height: 44, borderRadius: '50%', background: '#EFF6FF', color: '#1D4ED8', display: 'grid', placeItems: 'center', margin: '0 auto 8px' }}>
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                              <circle cx="12" cy="10" r="3" />
                            </svg>
                          </div>
                          <div style={{ fontWeight: 700, fontSize: 14, color: '#0F172A', marginBottom: 4 }}>No delivery address added yet</div>
                          <div style={{ fontSize: 12.5, color: '#64748B', marginBottom: 14 }}>
                            Please add your delivery address so your personal shopper knows where to courier your purchases.
                          </div>
                          <button
                            type="button"
                            className="btn-concierge-primary"
                            onClick={() => setIsAddingAddress(true)}
                            style={{ margin: '0 auto', maxWidth: 260 }}
                          >
                            + Add Delivery Address
                          </button>
                        </div>
                      )}

                      {savedAddresses.length > 0 && (
                        <div style={{ display: 'grid', gap: 10, marginBottom: 14 }}>
                          {savedAddresses.map(addr => (
                            <div
                              key={addr.id}
                              className={`addr-card selectable ${selectedAddressId === addr.id ? 'selected' : ''}`}
                              onClick={() => setSelectedAddressId(addr.id)}
                              style={{ cursor: 'pointer' }}
                            >
                              <span className="addr-radio" />
                              <div className="addr-body">
                                <div className="addr-name">
                                  {addr.name} <span className="addr-tag">{addr.label}</span>
                                </div>
                                <div className="addr-lines">
                                  {[addr.line1, addr.line2, addr.city, addr.region, addr.zip, addr.country].filter(Boolean).join(', ')}
                                </div>
                                <div className="addr-phone">{addr.phone}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {savedAddresses.length > 0 && !isAddingAddress && (
                        <button
                          type="button"
                          className="dl-add"
                          onClick={() => setIsAddingAddress(true)}
                          style={{ width: '100%', marginBottom: 16 }}
                        >
                          + Add another international address
                        </button>
                      )}

                      {isAddingAddress && (
                        <div className="af" style={{ background: '#F8FAFD', border: '1.5px solid #E2E8F0', borderRadius: 16, padding: 18, marginBottom: 16 }}>
                          <div className="af-head">
                            <div className="af-title">New Delivery Address</div>
                            {savedAddresses.length > 0 && (
                              <button type="button" className="af-del" onClick={() => setIsAddingAddress(false)}>Close</button>
                            )}
                          </div>
                          <div className="af-sec">Contact Details</div>
                          <div className="af-grid">
                            <label className="af-f">
                              <span>Full name</span>
                              <input
                                type="text"
                                className="inp"
                                placeholder="Recipient Name"
                                value={addressForm.name}
                                onChange={e => setAddressForm({ ...addressForm, name: e.target.value })}
                              />
                            </label>
                            <label className="af-f">
                              <span>Phone</span>
                              <input
                                type="tel"
                                className="inp"
                                placeholder="Recipient Phone (e.g. +91 98765 43210)"
                                value={addressForm.phone}
                                onChange={e => setAddressForm({ ...addressForm, phone: e.target.value })}
                              />
                            </label>
                          </div>
                          <div className="af-sec" style={{ marginTop: 12 }}>Street &amp; Location</div>
                          <div className="af-grid">
                            <label className="af-f af-full">
                              <span>Street address</span>
                              <input
                                type="text"
                                className="inp"
                                placeholder="Flat / House no, Street, Area"
                                value={addressForm.line1}
                                onChange={e => setAddressForm({ ...addressForm, line1: e.target.value })}
                              />
                            </label>
                            <label className="af-f">
                              <span>City</span>
                              <input
                                type="text"
                                className="inp"
                                placeholder="City"
                                value={addressForm.city}
                                onChange={e => setAddressForm({ ...addressForm, city: e.target.value })}
                              />
                            </label>
                            <label className="af-f">
                              <span>State / Region</span>
                              <input
                                type="text"
                                className="inp"
                                placeholder="State / Province"
                                value={addressForm.region}
                                onChange={e => setAddressForm({ ...addressForm, region: e.target.value })}
                              />
                            </label>
                            <label className="af-f">
                              <span>Postal / Zip</span>
                              <input
                                type="text"
                                className="inp"
                                placeholder="Postal / Zip code"
                                value={addressForm.zip}
                                onChange={e => setAddressForm({ ...addressForm, zip: e.target.value })}
                              />
                            </label>
                            <label className="af-f">
                              <span>Country</span>
                              <input
                                type="text"
                                className="inp"
                                placeholder="e.g. United States, India, UK, UAE"
                                value={addressForm.country}
                                onChange={e => setAddressForm({ ...addressForm, country: e.target.value })}
                              />
                            </label>
                          </div>
                          <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
                            {savedAddresses.length > 0 && (
                              <button type="button" className="btn btn-secondary" onClick={() => setIsAddingAddress(false)} style={{ flex: 1 }}>Cancel</button>
                            )}
                            <button type="button" className="btn btn-primary" onClick={() => handleSaveNewAddress()} style={{ flex: 2 }}>Save Address</button>
                          </div>
                        </div>
                      )}

                      <div className="wizard-actions">
                        <button
                          type="button"
                          className="btn-concierge-secondary"
                          onClick={() => goToBookingStep(1)}
                        >
                          ← Back to Cart
                        </button>
                        <button
                          type="button"
                          className="btn-concierge-primary"
                          onClick={() => {
                            const userPhoneTrimmed = user.phone ? user.phone.trim() : '';
                            const trimmedPhone = customerPhone.trim() || userPhoneTrimmed;
                            if (!trimmedPhone) {
                              showToast('Please enter your WhatsApp / mobile number for shopping updates');
                              return;
                            }
                            if (!customerPhone.trim() && userPhoneTrimmed) {
                              setCustomerPhone(userPhoneTrimmed);
                            }
                            const hasSelected = selectedAddressId && savedAddresses.some(a => a.id === selectedAddressId);
                            if (!hasSelected) {
                              if (savedAddresses.length > 0) {
                                setSelectedAddressId(savedAddresses[0].id);
                                goToBookingStep(3);
                                return;
                              }
                              setIsAddingAddress(true);
                              showToast('Please add and save your delivery address to continue');
                              return;
                            }
                            goToBookingStep(3);
                          }}
                        >
                          <span>Continue to Slot &amp; Timing</span>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ width: 16, height: 16 }}><polyline points="9 18 15 12 9 6" /></svg>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* ================= STEP 3: SLOT & TIMING (MOCKUP DESIGN) ================= */}
                  {bookingStep === 3 && (
                    <div className="slot-mockup-container">
                      <div className="slot-mockup-header">
                        <div>
                          <h2 className="slot-mockup-title">Choose your shopping time</h2>
                          <div className="slot-mockup-operating-hours">
                            Open 11:00 AM – 9:00 PM IST · Same-day &amp; advance booking
                            {selectedDate === istNow.dateIso && (() => {
                              const minH = getMinStartHourForDate(selectedDate, new Date(slotClockMs));
                              const minLabel = minH <= 20 ? formatHourShort(minH) : 'Tomorrow';
                              const istH = istNow.hour % 12 || 12;
                              const istAmPm = istNow.hour >= 12 ? 'PM' : 'AM';
                              const istMin = String(istNow.minute).padStart(2, '0');
                              return ` · Now: ${istH}:${istMin} ${istAmPm} IST (Earliest today: ${minLabel})`;
                            })()}
                          </div>
                        </div>
                      </div>

                      {/* Date Selection (Modern Calendar Strip + Custom Date Picker) */}
                      <div className="slot-mockup-date-block">
                        <div className="slot-mockup-date-head">
                          <span className="slot-mockup-section-label" style={{ margin: 0 }}>SHOPPING DATE</span>
                          <label
                            className="slot-custom-date-picker"
                            onClick={() => {
                              const el = customDateInputRef.current;
                              if (!el) return;
                              try {
                                if (typeof (el as HTMLInputElement & { showPicker?: () => void }).showPicker === 'function') {
                                  (el as HTMLInputElement & { showPicker?: () => void }).showPicker!();
                                }
                              } catch { /* native click handles mobile */ }
                            }}
                          >
                            <span>Other date</span>
                            <input
                              ref={customDateInputRef}
                              type="date"
                              aria-label="Choose custom shopping date"
                              className="slot-custom-date-input"
                              value={selectedDate}
                              min={availableDates[0]?.date || istNow.dateIso}
                              onClick={e => {
                                try {
                                  const el = e.currentTarget as HTMLInputElement & { showPicker?: () => void };
                                  if (typeof el.showPicker === 'function') {
                                    el.showPicker();
                                  }
                                } catch { /* native fallback */ }
                              }}
                              onChange={e => {
                                const val = e.target.value;
                                const minDate = availableDates[0]?.date || istNow.dateIso;
                                if (!val) return;
                                if (val >= minDate) {
                                  setSelectedDate(val);
                                } else {
                                  showToast('Please select an upcoming available date');
                                }
                              }}
                            />
                          </label>
                        </div>

                        <div className="slot-mockup-date-grid">
                          {availableDates.map(d => {
                            const isSelected = selectedDate === d.date;
                            return (
                              <button
                                key={d.date}
                                type="button"
                                onClick={() => setSelectedDate(d.date)}
                                className={`slot-mockup-date-card ${isSelected ? 'selected' : ''}`}
                              >
                                <span className="slot-date-day">{d.day}</span>
                                <span className="slot-date-label">{d.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        {!availableDates.some(d => d.date === selectedDate) && selectedDate && (
                          <div className="slot-custom-date-badge">
                            ✓ Custom date selected:{' '}
                            <strong>
                              {(() => {
                                try {
                                  return new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en-IN', {
                                    weekday: 'short',
                                    day: 'numeric',
                                    month: 'short',
                                    year: 'numeric',
                                  });
                                } catch {
                                  return selectedDate;
                                }
                              })()}
                            </strong>
                          </div>
                        )}
                      </div>

                      {/* DURATION Section */}
                      <div className="slot-mockup-section-label">
                        {isPremiumSlotMode ? 'PREMIUM FULL-DAY SLOT' : 'DURATION'}
                      </div>
                      {isPremiumSlotMode ? (
                        <>
                          <div
                            style={{
                              background: 'linear-gradient(135deg, #071D3A 0%, #0A3A6B 100%)',
                              border: '1.5px solid #FBBF24',
                              borderRadius: 16,
                              padding: '16px 18px',
                              color: '#FFFFFF',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 14,
                              flexWrap: 'wrap',
                              marginBottom: 16,
                              boxShadow: '0 8px 20px rgba(7, 29, 58, 0.14)',
                            }}
                          >
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                                <span
                                  style={{
                                    background: '#FBBF24',
                                    color: '#071D3A',
                                    fontSize: 10.5,
                                    fontWeight: 900,
                                    padding: '2px 8px',
                                    borderRadius: 999,
                                    textTransform: 'uppercase',
                                    letterSpacing: 0.4,
                                  }}
                                >
                                  Premium Slot Only
                                </span>
                                <span style={{ fontSize: 12, color: '#E2E8F0', fontWeight: 600 }}>
                                  Full Day · 10 hours
                                </span>
                              </div>
                              <div style={{ fontSize: 18, fontWeight: 800 }}>
                                11:00 AM – 9:00 PM IST
                              </div>
                              <div style={{ fontSize: 12.5, color: '#CBD5E1', marginTop: 2 }}>
                                Full-day dedicated personal shopper across your chosen markets &amp; stores
                              </div>
                            </div>
                            <div style={{ textAlign: 'right' }}>
                              <div style={{ fontSize: 22, fontWeight: 900, color: '#FDE68A' }}>₹1,100</div>
                              <button
                                type="button"
                                onClick={exitPremiumSlotMode}
                                style={{
                                  marginTop: 6,
                                  background: 'rgba(255,255,255,0.14)',
                                  border: '1px solid rgba(255,255,255,0.3)',
                                  color: '#FFFFFF',
                                  borderRadius: 999,
                                  padding: '4px 10px',
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                Switch to 1h–5h slots
                              </button>
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="slot-mockup-dur-grid">
                            {SLOT_DURATIONS.map((dur) => {
                              const nowDt = new Date(slotClockMs);
                              const status = isDurationAllowedForDate(selectedDate, dur, cart.length, nowDt);
                              const availableCount = getAvailableStartHours(selectedDate, dur, nowDt).length;
                              const fee = SLOT_FEES[dur];
                              const isSelected = slotDuration === dur;
                              const label = `${dur} ${dur === 1 ? 'hour' : 'hours'}`;
                              const subText = !status.allowed
                                ? (status.reason || 'Unavailable')
                                : dur === 1
                                  ? `₹${fee} · Quick (≤${MAX_ITEMS_FOR_1H_SLOT} items)`
                                  : `₹${fee} · ${availableCount} ${availableCount === 1 ? 'slot' : 'slots'}`;

                              return (
                                <button
                                  key={dur}
                                  type="button"
                                  disabled={!status.allowed}
                                  onClick={() => {
                                    if (!status.allowed) return;
                                    const validHours = getAvailableStartHours(selectedDate, dur, nowDt);
                                    const nextStart = validHours.includes(selectedStartHour)
                                      ? selectedStartHour
                                      : (validHours[0] ?? 11);
                                    setSlotDuration(dur);
                                    setSelectedStartHour(nextStart);
                                    setSelectedSlotWindow(calculateSlotWindow(nextStart, dur));
                                  }}
                                  className={`slot-mockup-dur-pill ${isSelected ? 'selected' : ''} ${!status.allowed ? 'disabled' : ''}`}
                                  style={{ textAlign: 'left' }}
                                >
                                  <div className="slot-mockup-dur-hours">{label}</div>
                                  <div className="slot-mockup-dur-sub">{subText}</div>
                                </button>
                              );
                            })}
                          </div>

                          {/* START TIME Section */}
                          <div className="slot-mockup-section-label">START TIME</div>
                          <div className="slot-mockup-times-grid">
                            {SLOT_START_HOURS.map((h) => {
                              const isDisabled = !isStartHourValid(selectedDate, h, slotDuration, new Date(slotClockMs));
                              const isSelected = selectedStartHour === h && !isDisabled;

                              return (
                                <button
                                  key={h}
                                  type="button"
                                  className={`slot-mockup-time-btn ${isSelected ? 'selected' : ''}`}
                                  disabled={isDisabled}
                                  onClick={() => {
                                    if (!isDisabled) {
                                      setSelectedStartHour(h);
                                      setSelectedSlotWindow(calculateSlotWindow(h, slotDuration));
                                    }
                                  }}
                                >
                                  {formatHourShort(h)}
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}

                      {/* Your window Solid Navy Card */}
                      <div className="slot-mockup-window-banner">
                        <div className="slot-mockup-window-left">
                          <span className="slot-mockup-window-sub">
                            {isPremiumSlotMode ? 'Your Premium Full-Day window' : 'Your window'}
                          </span>
                          <span className="slot-mockup-window-time">
                            {formatHourShort(selectedStartHour)} – {formatHourShort(selectedStartHour + slotDuration)} IST
                          </span>
                          <span className="slot-mockup-window-date">
                            {(() => {
                              try {
                                const d = new Date(`${selectedDate}T12:00:00`);
                                const dStr = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
                                return isPremiumSlotMode
                                  ? `${dStr} · Full Day (10 hours) · ₹1,100`
                                  : `${dStr} · ${slotDuration} ${slotDuration === 1 ? 'hour' : 'hours'}`;
                              } catch {
                                return isPremiumSlotMode
                                  ? `${selectedDate} · Full Day (10 hours) · ₹1,100`
                                  : `${selectedDate} · ${slotDuration} ${slotDuration === 1 ? 'hour' : 'hours'}`;
                              }
                            })()}
                          </span>
                        </div>
                        <span className="slot-mockup-window-badge">
                          Ends by {formatHourShort(selectedStartHour + slotDuration)} IST
                        </span>
                      </div>

                      {/* Review & Fee Breakdown + Confirm Bar */}
                      {(() => {
                        const currentSlotFee = getSlotFeeForDuration(slotDuration);
                        const merchandiseBudget = getOrderBudgetRange(cart).maxSum;
                        const totalDepositRequired = merchandiseBudget + currentSlotFee;
                        const walletBalanceNum = Number(user.walletBalance || 0);
                        const walletShortfall = Math.max(0, totalDepositRequired - walletBalanceNum);
                        const activeAddress = savedAddresses.find(a => a.id === selectedAddressId) || savedAddresses[0];
                        const contactPhone = customerPhone.trim() || activeAddress?.phone || user.phone || '';

                        return (
                          <>
                            <SlotReviewSummary
                              cart={cart}
                              activeAddress={activeAddress}
                              contactPhone={contactPhone}
                              slotDuration={slotDuration}
                              slotFee={currentSlotFee}
                              merchandiseBudgetMax={merchandiseBudget}
                              onEditCart={() => goToBookingStep(1)}
                              onEditAddress={() => goToBookingStep(2)}
                            />

                            <div className="slot-mockup-bottom-bar">
                              <div className="slot-mockup-fee-note">
                                <div>
                                  {walletShortfall > 0
                                    ? `Top up ₹${walletShortfall.toLocaleString('en-IN')} now (covers ₹${currentSlotFee} slot fee + budget)`
                                    : `Due now: ₹${currentSlotFee.toLocaleString('en-IN')} slot fee`}
                                </div>
                                {walletShortfall > 0 ? (
                                  <div style={{ fontSize: 12, color: '#DC2626', fontWeight: 600, marginTop: 3 }}>
                                    Wallet balance: ₹{walletBalanceNum.toLocaleString('en-IN')} (Deposit ₹{walletShortfall.toLocaleString('en-IN')} needed)
                                  </div>
                                ) : (
                                  <div style={{ fontSize: 12, color: '#059669', fontWeight: 600, marginTop: 3 }}>
                                    Visasra Wallet: ₹{walletBalanceNum.toLocaleString('en-IN')} (Sufficient Balance)
                                  </div>
                                )}
                              </div>
                              <div className="slot-mockup-actions">
                                <button
                                  type="button"
                                  className="slot-mockup-back-btn"
                                  onClick={() => {
                                    setIsBooking(false);
                                    goToBookingStep(2);
                                  }}
                                >
                                  ← Back
                                </button>
                                <button
                                  type="button"
                                  className="slot-mockup-confirm-btn"
                                  disabled={isBooking}
                                  onClick={handleConfirmBooking}
                                >
                                  {isBooking ? (
                                    'Confirming...'
                                  ) : walletShortfall > 0 ? (
                                    `Pay ₹${walletShortfall.toLocaleString('en-IN')} & Book`
                                  ) : (
                                    'Confirm slot'
                                  )}
                                </button>
                              </div>
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  )}
                </>
              }
            />
          )}

          {/* ================= SCREEN 6: WALLET ================= */}
          {activeTab === 'wallet' && (
            <WalletTab
              user={user}
              walletTransactions={walletTransactions}
              onAddMoney={handleAddMoney}
              onBack={handleGoBack}
              showToast={showToast}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileTab
              user={user}
              customerPhone={customerPhone}
              savedAddressesCount={savedAddresses.length}
              invitedCount={referralSummary?.invitedCount || 0}
              onNavigate={(tab) => {
                navigateToTab(tab);
                if (tab === 'orders') loadData(user);
                if (tab === 'referrals') fetchReferralSummary(user);
              }}
              onLogout={handleLogout}
              onBack={handleGoBack}
              onUpdateUser={(updated) => {
                setUser((prev) => ({ ...prev, ...updated }));
                if (updated.phone) setCustomerPhone(updated.phone);
                try {
                  localStorage.setItem('visasra_customer_session_v1', JSON.stringify({ ...user, ...updated }));
                } catch { }
              }}
              showToast={showToast}
            />
          )}

          {/* ================= SCREEN 8: SAVED ADDRESSES ================= */}
          {activeTab === 'addresses' && (
            <AddressesTab
              savedAddresses={savedAddresses}
              onBack={handleGoBack}
              onDeleteAddress={handleDeleteAddress}
              onSaveAddress={handleSaveNewAddress}
              defaultName={user.name}
              defaultPhone={customerPhone || user.phone}
              showToast={showToast}
            />
          )}

          {/* ================= SCREEN 8B: REFERRAL CODE & INVITE LINK ================= */}
          {activeTab === 'referrals' && (
            <ReferralsTab
              user={user}
              referralData={referralSummary}
              onBack={() => navigateToTab('profile')}
              onOpenReferralPrompt={() => setManualReferralPromptOpen(true)}
              onRefreshReferrals={() => fetchReferralSummary(user)}
              showToast={showToast}
            />
          )}

          {/* ================= SCREEN 9: DEDICATED FULL-PAGE LIVE SHOPPING ================= */}
          {activeTab === 'live-shopping' && (
            <LiveShoppingTab
              orders={orders}
              liveSessionSlot={liveSessionSlot}
              setLiveSessionSlot={(slot) => {
                manualLiveSlotSelectedRef.current = true;
                setLiveSessionSlot(slot);
              }}
              liveSessionData={liveSessionData}
              liveSessionLoading={liveSessionLoading}
              user={user}
              onBackToOrders={handleGoBack}
              onRefreshLive={() => {
                if (liveSessionSlot) fetchLiveSession(liveSessionSlot);
                loadData(user, true);
              }}
              onNavigate={(tab) => {
                navigateToTab(tab);
                if (tab === 'orders') loadData(user);
              }}
              onApproveOption={handleApproveOption}
              onRejectOption={handleRejectOption}
              showToast={showToast}
            />
          )}
        </div>

        {/* Mobile Bottom Navigation */}
        <nav className="bottomnav" id="bottomnav">
          <button
            type="button"
            className={`nav-btn ${activeTab === 'home' || (activeTab === 'categories' && specialOpenedFromHome) ? 'active' : ''}`}
            data-nav="home"
            onClick={() => navigateToTab('home')}
          >
            <span className="nav-icon-disc">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 11L12 4l8 7" />
                <path d="M6 10v9h5v-5h2v5h5v-9" />
              </svg>
            </span>
            <span>Home</span>
          </button>

          <button
            type="button"
            className={`nav-btn ${activeTab === 'categories' && !specialOpenedFromHome ? 'active' : ''}`}
            data-nav="categories"
            onClick={() => navigateToTab('categories')}
          >
            <span className="nav-icon-disc">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <rect x="4" y="4" width="7" height="7" rx="1.5" />
                <rect x="13" y="4" width="7" height="7" rx="1.5" />
                <rect x="4" y="13" width="7" height="7" rx="1.5" />
                <rect x="13" y="13" width="7" height="7" rx="1.5" />
              </svg>
            </span>
            <span>Categories</span>
          </button>

          <button
            type="button"
            className={`nav-btn ${activeTab === 'bookslot' ? 'active' : ''}`}
            data-nav="uploads"
            onClick={() => navigateToTab('bookslot')}
          >
            <span className="nav-icon-disc">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
            </span>
            <span>Uploads</span>
          </button>

          <button
            type="button"
            className={`nav-btn ${activeTab === 'orders' ? 'active' : ''}`}
            data-nav="orders"
            onClick={() => {
              navigateToTab('orders');
              loadData(user);
            }}
          >
            <span className="nav-icon-disc">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <rect x="5" y="3" width="14" height="18" rx="2" />
                <line x1="8" y1="8" x2="16" y2="8" />
                <line x1="8" y1="12" x2="16" y2="12" />
                <line x1="8" y1="16" x2="13" y2="16" />
              </svg>
            </span>
            <span>Orders</span>
          </button>

          <button
            type="button"
            className={`nav-btn ${activeTab === 'profile' ? 'active' : ''}`}
            data-nav="profile"
            onClick={() => navigateToTab('profile')}
          >
            <span className="nav-icon-disc">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="8" r="4" />
                <path d="M4 20c0-4 4-6 8-6s8 2 8 6" />
              </svg>
            </span>
            <span>Profile</span>
          </button>
        </nav>
      </div>

      {/* Product Customization & Add Modal */}
      {customizingProduct && (
        <CustomizeProductModal
          product={customizingProduct}
          onClose={() => setCustomizingProduct(null)}
          onAdd={async ({ qty, priceMin, priceMax, notes, images }) => {
            const prod = customizingProduct;
            const rawProdImg = prod.image && !prod.image.startsWith('/images/categories/') ? prod.image : '';
            const chosenImage = images[0] || resolveItemImage(rawProdImg, 'catalog', prod.name);
            const cleanCardPhotos = (images.length > 0 ? images : (prod.images || []))
              .filter((u) => typeof u === 'string' && u.trim() && !u.startsWith('/images/categories/'));
            const newItem: CartItem = {
              id: createClientCartId(),
              productId: prod.id,
              name: prod.name,
              qty,
              priceMin,
              priceMax,
              image: chosenImage,
              images: cleanCardPhotos.length > 0 ? cleanCardPhotos : [chosenImage],
              notes: notes.trim() || undefined,
              sourceType: 'catalog',
              categoryName: prod.categoryName,
            };
            commitCartMutation(prev => [...prev, newItem], { kind: 'add', item: newItem });
            showToast('Added to cart');
          }}
          handleFileUpload={handleFileUpload}
        />
      )}

      {/* Order Tracking Modal */}
      <OrderTrackingModal
        slotKey={trackOrderSlot}
        trackingData={trackingData}
        activeOrder={orders.find(o => o && (o.slotKey === trackOrderSlot || o.orderNumber === trackOrderSlot)) || null}
        walletBalance={Number(user.walletBalance || 0)}
        onPayShippingBill={handlePayShippingBill}
        payingShippingOrderId={payingShippingOrderId}
        onClose={() => setTrackOrderSlot(null)}
        onJoinLiveShopping={(slotKey) => {
          setTrackOrderSlot(null);
          manualLiveSlotSelectedRef.current = true;
          setLiveSessionSlot(slotKey);
          navigateToTab('live-shopping');
        }}
      />

      {/* ================= ORDER PLACED SUCCESSFULLY CELEBRATION MODAL ================= */}
      <OrderPlacedModal
        order={orderPlacedSuccess}
        onClose={() => setOrderPlacedSuccess(null)}
        onNavigate={(tab) => navigateToTab(tab)}
        onJoinLiveShopping={(slotKey) => {
          manualLiveSlotSelectedRef.current = true;
          setLiveSessionSlot(slotKey);
          navigateToTab('live-shopping');
        }}
        onTrackOrder={(slotKey) => {
          setOrderPlacedSuccess(null);
          handleTrackOrder(slotKey);
        }}
      />

      {/* Insufficient Balance Top-up & Approval Modal */}
      <InsufficientBalanceModal
        modalData={insufficientBalanceModal}
        onClose={() => setInsufficientBalanceModal(null)}
        onTopupAndApprove={(shortfall) => handleTopupAndApprove(shortfall)}
      />

      {/* Edit Sourcing Basket Item Modal */}
      <EditBasketItemModal
        item={editingCartItem}
        onClose={() => setEditingCartItem(null)}
        onSave={(updated) => {
          commitCartMutation(
            prev => prev.map(c => c.id === updated.id ? updated : c),
            { kind: 'update', item: updated }
          );
          showToast(`Saved instructions for "${updated.name}"`);
          setEditingCartItem(null);
        }}
        handleFileUpload={handleFileUpload}
      />

      {/* Rate Personal Shopper Modal */}
      <RateShopperModal
        order={ratingModalOrder}
        reviewRating={reviewRating}
        setReviewRating={setReviewRating}
        reviewComment={reviewComment}
        setReviewComment={setReviewComment}
        submittingReview={submittingReview}
        onClose={() => setRatingModalOrder(null)}
        onSubmit={handleSubmitReview}
      />

      {/* Toast Notification */}
      <div
        id="toast"
        className={`toast ${toastMsg ? 'show on' : ''} ${toastMsg && /error|failed|incorrect|invalid|not found|no account|warning|please sign in/i.test(toastMsg)
          ? 'toast-error'
          : toastMsg && /added|success|congratulations|welcome|approved|saved|updated/i.test(toastMsg)
            ? 'toast-success'
            : ''
          }`}
      >
        {toastMsg && /error|failed|incorrect|invalid|not found|no account|warning|please sign in/i.test(toastMsg) ? (
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
        ) : toastMsg && /added|success|congratulations|welcome|approved|saved|updated/i.test(toastMsg) ? (
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
            <polyline points="20 6 9 17 4 12" />
          </svg>
        ) : (
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
        )}
        <span>{toastMsg}</span>
      </div>
    </>
  );
}
