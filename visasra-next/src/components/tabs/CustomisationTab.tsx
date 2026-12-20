'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { Address, CustomOrder, User } from '@/types/customer';
import { loadRazorpayScript, openRazorpayPayment } from '@/lib/razorpay';
import { compressImageClient } from '@/lib/imageCompression';
import { LoadingImage, LoadingSpinner } from '@/components/ui/LoadingImage';

interface CustomisationTabProps {
  user: User;
  isLoggedIn: boolean;
  savedAddresses: Address[];
  customOrders: CustomOrder[];
  loadingOrders?: boolean;
  onRefreshOrders: () => Promise<void> | void;
  onOrderUpsert?: (order: CustomOrder) => void;
  onWalletUpdated: (newBalance: number) => void;
  onShowToast: (msg: string) => void;
  onRequireLogin: () => void;
  onBack: () => void;
  getAuthHeaders: () => Record<string, string>;
  initialSubView?: 'form' | 'requests';
  initialOrderId?: string | null;
}

interface DraftDesignFile {
  url: string;
  name: string;
}

interface DraftProductItem {
  localId: string;
  productName: string;
  referenceImage: string;
  productDescription: string;
  productCategory: string;
  brand: string;
  quantity: number;
  budgetType: 'per_piece' | 'total';
  approxBudget: string;
  vendorMode: 'specific' | 'same_as_first' | 'find_for_me';
  vendorName: string;
  shopLocation: string;
  vendorPhone: string;
  productLink: string;
  productScreenshot: string;
  customisationTypes: string[];
  specialInstructions: string;
  designFiles: DraftDesignFile[];
}

const PRODUCT_CATEGORIES = [
  'Gifts & Hampers',
  'Clothing & Apparel',
  'Jewellery & Accessories',
  'Footwear',
  'Books & Stationery',
  'Toys & Return Gifts',
  'Home Decor & Pooja',
  'Packaging & Custom Boxes',
  'Corporate Bulk Items',
  'Electronics & Accessories',
  'General Custom',
];

const CUSTOMISATION_OPTIONS = [
  'Name printing',
  'Logo printing',
  'Photo printing',
  'Colour selection',
  'Custom design',
  'Gift wrapping',
  'Packaging preferences',
];

const DELIVERY_WINDOWS = ['Morning', 'Afternoon', 'Evening'] as const;

const DRAFT_STORAGE_KEY = 'visasra_custom_sourcing_draft_v1';

function createEmptyProduct(isFirst: boolean): DraftProductItem {
  return {
    localId: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    productName: '',
    referenceImage: '',
    productDescription: '',
    productCategory: 'General Custom',
    brand: '',
    quantity: 1,
    budgetType: 'per_piece',
    approxBudget: '',
    vendorMode: isFirst ? 'specific' : 'specific',
    vendorName: '',
    shopLocation: '',
    vendorPhone: '',
    productLink: '',
    productScreenshot: '',
    customisationTypes: [],
    specialInstructions: '',
    designFiles: [],
  };
}

function isProductReady(p: DraftProductItem, idx: number, firstProd?: DraftProductItem): { ready: boolean; hint: string } {
  if (!p.productName.trim()) return { ready: false, hint: 'Needs product name' };
  if (!p.referenceImage.trim()) return { ready: false, hint: 'Needs photo' };
  if (!p.productDescription.trim()) return { ready: false, hint: 'Needs description' };
  if (p.vendorMode === 'specific' && !p.vendorName.trim()) return { ready: false, hint: 'Needs shop name' };
  if (idx > 0 && p.vendorMode === 'same_as_first' && firstProd?.vendorMode === 'specific' && !firstProd.vendorName.trim()) {
    return { ready: false, hint: 'Shop incomplete' };
  }
  return { ready: true, hint: 'Ready' };
}

function getStatusBadge(status: string, paymentStatus?: string) {
  if (status === 'quote_requested') {
    return { label: 'Quote Requested', bg: '#EFF6FF', color: '#0A3A6B', border: '#BFDBFE' };
  }
  if (status === 'quoted' && paymentStatus !== 'paid') {
    return { label: 'Quotation Ready · Pay 100%', bg: '#FFFBEB', color: '#92400E', border: '#FDE68A' };
  }
  if (status === 'changes_requested') {
    return { label: 'Revision Requested', bg: '#FFF7ED', color: '#9A3412', border: '#FED7AA' };
  }
  if (status === 'confirmed') {
    return { label: '100% Paid · Confirmed', bg: '#ECFDF5', color: '#065F46', border: '#A7F3D0' };
  }
  if (status === 'in_production') {
    return { label: 'Sourcing & Crafting', bg: '#EFF6FF', color: '#1E40AF', border: '#BFDBFE' };
  }
  if (status === 'packed') {
    return { label: 'Packed & Ready', bg: '#EEF2FF', color: '#1E3A8A', border: '#C7D2FE' };
  }
  if (status === 'shipped') {
    return { label: 'Shipped in Transit', bg: '#E0F2FE', color: '#0369A1', border: '#BAE6FD' };
  }
  if (status === 'delivered') {
    return { label: 'Delivered', bg: '#ECFDF5', color: '#047857', border: '#A7F3D0' };
  }
  if (status === 'declined' || status === 'cancelled') {
    return { label: status === 'declined' ? 'Declined' : 'Cancelled', bg: '#FEF2F2', color: '#991B1B', border: '#FECACA' };
  }
  return { label: status.replace(/_/g, ' '), bg: '#F1F5F9', color: '#334155', border: '#E2E8F0' };
}

const IconUpload = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="17 8 12 3 7 8" />
    <line x1="12" y1="3" x2="12" y2="15" />
  </svg>
);

const IconFileText = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="16" y1="13" x2="8" y2="13" />
    <line x1="16" y1="17" x2="8" y2="17" />
  </svg>
);

const IconCalendar = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
    <line x1="16" y1="2" x2="16" y2="6" />
    <line x1="8" y1="2" x2="8" y2="6" />
    <line x1="3" y1="10" x2="21" y2="10" />
  </svg>
);

const IconWallet = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="5" width="20" height="14" rx="2" />
    <line x1="2" y1="10" x2="22" y2="10" />
  </svg>
);

const IconCheckCircle = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
    <polyline points="22 4 12 14.01 9 11.01" />
  </svg>
);

export function CustomisationTab({
  user,
  isLoggedIn,
  savedAddresses,
  customOrders,
  loadingOrders = false,
  onRefreshOrders,
  onOrderUpsert,
  onWalletUpdated,
  onShowToast,
  onRequireLogin,
  onBack,
  getAuthHeaders,
  initialSubView = 'form',
  initialOrderId = null,
}: CustomisationTabProps) {
  const [subView, setSubView] = useState<'form' | 'requests'>(initialSubView);
  const [products, setProducts] = useState<DraftProductItem[]>(() => [createEmptyProduct(true)]);
  const [expandedIdx, setExpandedIdx] = useState<number>(0);
  const [uploadingFieldKey, setUploadingFieldKey] = useState<string | null>(null);
  const [localPreviews, setLocalPreviews] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  // Delivery Information
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [editingAddressOpen, setEditingAddressOpen] = useState<boolean>(false);
  const [requiredDeliveryDate, setRequiredDeliveryDate] = useState<string>('');
  const [eventDate, setEventDate] = useState<string>('');
  const [deliveryAddressLine, setDeliveryAddressLine] = useState<string>('');
  const [cityArea, setCityArea] = useState<string>('');
  const [preferredDeliveryTime, setPreferredDeliveryTime] = useState<string>('Morning');
  const [contactNumber, setContactNumber] = useState<string>(user?.phone || '');

  // Selected order in My Requests -> Quotation & Payment
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(initialOrderId);
  const [payingOrderId, setPayingOrderId] = useState<string | null>(null);
  const [revisionOpenId, setRevisionOpenId] = useState<string | null>(null);
  const [revisionNote, setRevisionNote] = useState<string>('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  useEffect(() => {
    setSubView(initialSubView);
  }, [initialSubView]);

  useEffect(() => {
    if (initialOrderId) {
      setSubView('requests');
      setSelectedOrderId(initialOrderId);
    }
  }, [initialOrderId]);

  // Restore saved draft once on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.products) && parsed.products.length > 0) {
          setProducts(parsed.products);
        }
        if (parsed?.requiredDeliveryDate) setRequiredDeliveryDate(parsed.requiredDeliveryDate);
        if (parsed?.eventDate) setEventDate(parsed.eventDate);
        if (parsed?.preferredDeliveryTime) setPreferredDeliveryTime(parsed.preferredDeliveryTime);
      }
    } catch { }
  }, []);

  useEffect(() => {
    if (!contactNumber && user?.phone) {
      setContactNumber(user.phone);
    }
  }, [user?.phone, contactNumber]);

  useEffect(() => {
    if (savedAddresses.length > 0 && !selectedAddressId && !deliveryAddressLine) {
      const def = savedAddresses[0];
      setSelectedAddressId(def.id);
      const formatted = [def.line1, def.line2, def.city, def.region, def.zip, def.country]
        .filter(Boolean)
        .join(', ');
      setDeliveryAddressLine(formatted);
      setCityArea([def.city, def.region].filter(Boolean).join(', '));
      if (def.phone) setContactNumber(def.phone);
    }
  }, [savedAddresses, selectedAddressId, deliveryAddressLine]);

  const pendingQuoteCount = useMemo(
    () => customOrders.filter((o) => o.status === 'quoted' && o.paymentStatus !== 'paid').length,
    [customOrders]
  );

  const selectedOrder = useMemo(
    () => customOrders.find((o) => o.id === selectedOrderId) || null,
    [customOrders, selectedOrderId]
  );

  const chosenSavedAddress = useMemo(
    () => savedAddresses.find((a) => a.id === selectedAddressId) || savedAddresses[0] || null,
    [savedAddresses, selectedAddressId]
  );

  const todayMinDate = useMemo(() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }, []);

  // Group items by shop for the right-hand "Quote by shop" summary card
  const shopGroupingSummary = useMemo(() => {
    const first = products[0];
    const groups: Array<{ shopLabel: string; firstProduct: string; itemCount: number }> = [];
    const indexMap = new Map<string, number>();

    products.forEach((p, idx) => {
      const resolvedVendorMode = idx > 0 && p.vendorMode === 'same_as_first' ? (first?.vendorMode || 'specific') : p.vendorMode;
      const src = idx > 0 && p.vendorMode === 'same_as_first' ? first : p;
      const shopLabel =
        resolvedVendorMode === 'find_for_me'
          ? 'We find the shop'
          : src?.vendorName?.trim() || src?.shopLocation?.trim() || `Shop ${idx + 1}`;
      const key = `${resolvedVendorMode}::${shopLabel.toLowerCase()}`;

      const existingIdx = indexMap.get(key);
      if (existingIdx !== undefined) {
        groups[existingIdx].itemCount += 1;
      } else {
        indexMap.set(key, groups.length);
        groups.push({
          shopLabel,
          firstProduct: p.productName.trim() || `Product ${idx + 1}`,
          itemCount: 1,
        });
      }
    });

    return groups;
  }, [products]);

  const activeStep = useMemo(() => {
    const allProductsHaveBasics = products.every((p, idx) => isProductReady(p, idx, products[0]).ready);
    if (allProductsHaveBasics && requiredDeliveryDate && (deliveryAddressLine.trim() || chosenSavedAddress)) {
      return 3;
    }
    if (allProductsHaveBasics) {
      return 2;
    }
    return 1;
  }, [products, requiredDeliveryDate, deliveryAddressLine, chosenSavedAddress]);

  const fileToDataUrl = (file: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });

  const uploadSingleFile = async (file: File): Promise<{ url: string; previewDataUrl?: string }> => {
    const isImage = file.type.startsWith('image/');
    const uploadTarget = isImage
      ? await compressImageClient(file, { maxDimension: 1280, quality: 0.82 })
      : file;

    const previewDataUrl = isImage ? await fileToDataUrl(uploadTarget).catch(() => '') : undefined;

    const formData = new FormData();
    formData.append('file', uploadTarget);
    const res = await fetch('/api/upload', {
      method: 'POST',
      body: formData,
    });
    const data = await res.json();
    if (!res.ok || !data?.url) {
      throw new Error(data?.error || 'Upload failed');
    }
    return { url: data.url as string, previewDataUrl };
  };

  const handleProductFieldChange = <K extends keyof DraftProductItem>(
    index: number,
    key: K,
    value: DraftProductItem[K]
  ) => {
    setProducts((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [key]: value } : item))
    );
  };

  const handleToggleCustomOption = (index: number, option: string) => {
    setProducts((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const exists = item.customisationTypes.includes(option);
        return {
          ...item,
          customisationTypes: exists
            ? item.customisationTypes.filter((x) => x !== option)
            : [...item.customisationTypes, option],
        };
      })
    );
  };

  const handleAddProduct = () => {
    if (products.length >= 10) {
      onShowToast('Maximum 10 products allowed per request');
      return;
    }
    setProducts((prev) => {
      const next = [...prev, createEmptyProduct(false)];
      setExpandedIdx(next.length - 1);
      return next;
    });
  };

  const handleDuplicateProduct = (index: number) => {
    if (products.length >= 10) {
      onShowToast('Maximum 10 products allowed per request');
      return;
    }
    setProducts((prev) => {
      const src = prev[index];
      if (!src) return prev;
      const copy: DraftProductItem = {
        ...src,
        localId: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        customisationTypes: [...src.customisationTypes],
        designFiles: [...src.designFiles],
      };
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      setExpandedIdx(index + 1);
      return next;
    });
    onShowToast('Product duplicated');
  };

  const handleRemoveProduct = (index: number) => {
    if (products.length <= 1) return;
    setProducts((prev) => {
      const next = prev.filter((_, idx) => idx !== index);
      if (next[0] && next[0].vendorMode === 'same_as_first') {
        next[0] = { ...next[0], vendorMode: 'specific' };
      }
      setExpandedIdx((cur) => Math.max(0, Math.min(cur, next.length - 1)));
      return next;
    });
  };

  const handleImageUpload = async (
    index: number,
    targetField: 'referenceImage' | 'productScreenshot',
    file?: File | null
  ) => {
    if (!file) return;
    const prod = products[index];
    const previewKey = prod ? `${prod.localId}-${targetField}` : `${index}-${targetField}`;
    const key = `${index}-${targetField}`;
    setUploadingFieldKey(key);

    // Show instant local preview in 0ms while compressed upload runs
    fileToDataUrl(file)
      .then((instantDataUrl) => {
        if (instantDataUrl) {
          setLocalPreviews((prev) => ({ ...prev, [previewKey]: instantDataUrl }));
        }
      })
      .catch(() => {});

    try {
      const { url, previewDataUrl } = await uploadSingleFile(file);
      if (previewDataUrl) {
        setLocalPreviews((prev) => ({ ...prev, [previewKey]: previewDataUrl }));
      }
      if (url) {
        handleProductFieldChange(index, targetField, url);
        onShowToast('Photo uploaded');
      }
    } catch (err: unknown) {
      onShowToast(err instanceof Error ? err.message : 'Failed to upload photo');
    } finally {
      setUploadingFieldKey(null);
    }
  };

  const handleDesignFilesUpload = async (index: number, fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const key = `${index}-designFiles`;
    setUploadingFieldKey(key);
    try {
      const uploaded: DraftDesignFile[] = [];
      for (const file of Array.from(fileList)) {
        const { url } = await uploadSingleFile(file);
        if (url) {
          uploaded.push({ url, name: file.name });
        }
      }
      if (uploaded.length > 0) {
        setProducts((prev) =>
          prev.map((item, idx) =>
            idx === index ? { ...item, designFiles: [...item.designFiles, ...uploaded] } : item
          )
        );
        onShowToast(`${uploaded.length} file(s) uploaded`);
      }
    } catch (err: unknown) {
      onShowToast(err instanceof Error ? err.message : 'Failed to upload file');
    } finally {
      setUploadingFieldKey(null);
    }
  };

  const handlePickSavedAddress = (addr: Address) => {
    setSelectedAddressId(addr.id);
    const formatted = [addr.line1, addr.line2, addr.city, addr.region, addr.zip, addr.country]
      .filter(Boolean)
      .join(', ');
    setDeliveryAddressLine(formatted);
    setCityArea([addr.city, addr.region].filter(Boolean).join(', '));
    if (addr.phone) setContactNumber(addr.phone);
    setEditingAddressOpen(false);
  };

  const handleSaveDraft = () => {
    try {
      localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          products,
          requiredDeliveryDate,
          eventDate,
          preferredDeliveryTime,
        })
      );
      onShowToast('Draft saved on this device');
    } catch {
      onShowToast('Could not save draft locally');
    }
  };

  const handleSubmitRequest = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!isLoggedIn) {
      handleSaveDraft();
      onShowToast('Please sign in first to submit your request');
      onRequireLogin();
      return;
    }

    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      if (!p.productName.trim()) {
        setExpandedIdx(i);
        onShowToast(`Product ${i + 1}: Please enter product name`);
        return;
      }
      if (!p.referenceImage.trim()) {
        setExpandedIdx(i);
        onShowToast(`Product ${i + 1}: Please upload a reference photo or sketch`);
        return;
      }
      if (!p.productDescription.trim()) {
        setExpandedIdx(i);
        onShowToast(`Product ${i + 1}: Please enter product description`);
        return;
      }
      if (p.vendorMode === 'specific' && !p.vendorName.trim()) {
        setExpandedIdx(i);
        onShowToast(`Product ${i + 1}: Enter shop name or choose "Find a shop for me"`);
        return;
      }
    }

    const effectiveAddress =
      deliveryAddressLine.trim() ||
      (chosenSavedAddress
        ? [chosenSavedAddress.line1, chosenSavedAddress.line2, chosenSavedAddress.city, chosenSavedAddress.region, chosenSavedAddress.zip, chosenSavedAddress.country]
            .filter(Boolean)
            .join(', ')
        : '');
    const effectiveCity = cityArea.trim() || chosenSavedAddress?.city || '';
    const effectivePhone = contactNumber.trim() || chosenSavedAddress?.phone || user.phone || '';

    if (!requiredDeliveryDate) {
      onShowToast('Please select a "Needed by" delivery date');
      return;
    }
    if (!effectiveAddress || !effectivePhone) {
      setEditingAddressOpen(true);
      onShowToast('Please select or enter a delivery address and contact number');
      return;
    }

    const firstProduct = products[0];
    const resolvedItems = products.map((p, idx) => {
      const copyFirstVendor = idx > 0 && p.vendorMode === 'same_as_first';
      const sourceVendor = copyFirstVendor ? firstProduct : p;
      return {
        productName: p.productName.trim(),
        referenceImage: p.referenceImage.trim(),
        productDescription: p.productDescription.trim(),
        productCategory: p.productCategory.trim() || 'General Custom',
        brand: p.brand.trim() || null,
        quantity: Math.max(1, Number(p.quantity) || 1),
        budgetType: p.budgetType,
        approxBudget: Math.max(0, Number(p.approxBudget) || 0),
        vendorMode: p.vendorMode,
        vendorName:
          p.vendorMode === 'find_for_me'
            ? null
            : sourceVendor.vendorMode === 'find_for_me'
              ? null
              : sourceVendor.vendorName.trim() || null,
        shopLocation:
          p.vendorMode === 'find_for_me' ? null : sourceVendor.shopLocation.trim() || null,
        vendorPhone:
          p.vendorMode === 'find_for_me' ? null : sourceVendor.vendorPhone.trim() || null,
        productLink: p.productLink.trim() || null,
        productScreenshot: p.productScreenshot.trim() || null,
        customisationTypes: p.customisationTypes,
        specialInstructions: p.specialInstructions.trim() || null,
        designFiles: p.designFiles,
      };
    });

    setSubmitting(true);
    try {
      const res = await fetch('/api/custom-orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          userId: user.id,
          email: user.email,
          mode: 'customization',
          requiredDeliveryDate,
          eventDate: eventDate || null,
          cityArea: effectiveCity || 'India',
          preferredDeliveryTime,
          contactNumber: effectivePhone,
          deliveryAddress: {
            name: chosenSavedAddress?.name || user.name || 'Customer',
            label: chosenSavedAddress?.label || 'Home',
            phone: effectivePhone,
            line1: effectiveAddress,
            city: effectiveCity,
          },
          items: resolvedItems,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.customOrder) {
        onShowToast(data?.error || 'Could not submit request');
        return;
      }

      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch { }
      if (onOrderUpsert) {
        onOrderUpsert(data.customOrder);
      } else {
        onRefreshOrders();
      }
      setProducts([createEmptyProduct(true)]);
      setLocalPreviews({});
      setExpandedIdx(0);
      setSelectedOrderId(data.customOrder.id);
      setSubView('requests');
      onShowToast(`Request #${data.customOrder.orderNumber} submitted. We will send your PDF quote shortly.`);
    } catch {
      onShowToast('Network error submitting request');
    } finally {
      setSubmitting(false);
    }
  };

  const executeWalletPay = async (
    orderId: string,
    razorpayTopup?: {
      amount: number;
      razorpayPaymentId: string;
      razorpayOrderId?: string;
      razorpaySignature?: string;
    }
  ) => {
    const res = await fetch(`/api/custom-orders/${encodeURIComponent(orderId)}/pay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({
        userId: user.id,
        email: user.email,
        razorpayTopup,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false as const, data };
    }
    if (typeof data.newWalletBalance === 'number') {
      onWalletUpdated(data.newWalletBalance);
    }
    if (data.customOrder && onOrderUpsert) {
      onOrderUpsert(data.customOrder);
    } else {
      onRefreshOrders();
    }
    return { ok: true as const, data };
  };

  useEffect(() => {
    if (subView === 'requests' && selectedOrder && selectedOrder.paymentStatus !== 'paid') {
      loadRazorpayScript().catch(() => {});
    }
  }, [subView, selectedOrder]);

  const handleConfirmAndPay100 = async (order: CustomOrder) => {
    if (!isLoggedIn) {
      onRequireLogin();
      return;
    }
    const total = Number(order.totalQuotedAmount || 0);
    if (total <= 0) {
      onShowToast('Invalid quotation total');
      return;
    }

    const walletBal = Number(user.walletBalance || 0);
    const shortfall = Math.max(0, Math.ceil(total - walletBal));

    setPayingOrderId(order.id);
    try {
      if (shortfall > 0) {
        await openRazorpayPayment({
          amount: shortfall,
          description: `Wallet top-up for Custom Order #${order.orderNumber}`,
          notes: {
            userId: user.id,
            customOrderNumber: order.orderNumber,
          },
          prefill: {
            name: user.name,
            email: user.email,
            contact: user.phone || order.contactNumber || '',
          },
          onSuccess: async (paymentId, rzpOrderId, signature) => {
            try {
              onShowToast('Payment captured! Confirming your order...');
              const payRes = await executeWalletPay(order.id, {
                amount: shortfall,
                razorpayPaymentId: paymentId,
                razorpayOrderId: rzpOrderId,
                razorpaySignature: signature,
              });
              if (payRes.ok) {
                onShowToast(`100% Payment confirmed for #${order.orderNumber}!`);
              } else {
                onShowToast(payRes.data?.error || 'Could not confirm payment. Please refresh or tap Confirm again.');
              }
            } finally {
              setPayingOrderId(null);
            }
          },
          onError: (err) => {
            onShowToast(err instanceof Error ? err.message : 'Payment cancelled or failed');
            setPayingOrderId(null);
          },
          onDismiss: () => {
            setPayingOrderId(null);
          },
        });
        return;
      }

      const payRes = await executeWalletPay(order.id);
      if (payRes.ok) {
        onShowToast(`100% Payment confirmed for #${order.orderNumber}!`);
      } else if (payRes.data?.error === 'INSUFFICIENT_FUNDS') {
        onShowToast(`Please add ₹${payRes.data.shortfall} to your wallet to pay 100%`);
      } else {
        onShowToast(payRes.data?.error || 'Payment failed');
      }
      setPayingOrderId(null);
    } catch (err: unknown) {
      onShowToast(err instanceof Error ? err.message : 'Payment failed');
      setPayingOrderId(null);
    }
  };

  const handleQuoteAction = async (orderId: string, action: 'request_changes' | 'decline') => {
    setActionBusyId(orderId);
    try {
      const res = await fetch(`/api/custom-orders/${encodeURIComponent(orderId)}/action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          userId: user.id,
          email: user.email,
          action,
          note: action === 'request_changes' ? revisionNote : 'Customer declined quotation',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onShowToast(data?.error || 'Could not update request');
        return;
      }
      setRevisionOpenId(null);
      setRevisionNote('');
      await onRefreshOrders();
      onShowToast(action === 'request_changes' ? 'Revision request sent to team' : 'Quotation declined');
    } catch {
      onShowToast('Network error updating request');
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <section
      className="screen active"
      data-screen="customisation"
      style={{ maxWidth: 1120, margin: '0 auto', paddingBottom: 110 }}
    >
      {/* Breadcrumb + Top Action Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 8,
          flexWrap: 'wrap',
        }}
      >
        <button
          type="button"
          className="back-row"
          style={{ margin: 0 }}
          onClick={() => {
            if (subView === 'requests' && selectedOrder) {
              setSelectedOrderId(null);
            } else if (subView === 'requests') {
              setSubView('form');
            } else {
              onBack();
            }
          }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 18l-6-6 6-6" />
          </svg>
          <span>
            {subView === 'requests' && selectedOrder
              ? 'All requests'
              : subView === 'requests'
                ? 'Back'
                : 'Back'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSelectedOrderId(null);
            setSubView(subView === 'requests' ? 'form' : 'requests');
            if (isLoggedIn) onRefreshOrders();
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '7px 14px',
            borderRadius: 10,
            border: '1px solid var(--border)',
            background: subView === 'requests' ? 'var(--gold)' : '#fff',
            color: subView === 'requests' ? '#fff' : 'var(--text)',
            fontWeight: 700,
            fontSize: 13,
            cursor: 'pointer',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <span>{subView === 'requests' ? '+ New custom request' : 'My requests'}</span>
          {customOrders.length > 0 && subView !== 'requests' && (
            <span
              style={{
                background: pendingQuoteCount > 0 ? '#D97706' : 'var(--gold)',
                color: '#fff',
                borderRadius: 999,
                padding: '1px 7px',
                fontSize: 11,
                fontWeight: 800,
              }}
            >
              {pendingQuoteCount > 0 ? pendingQuoteCount : customOrders.length}
            </span>
          )}
        </button>
      </div>

      {/* Editorial Heading */}
      <h1
        style={{
          fontFamily: 'var(--font-bodoni, var(--font-display))',
          fontSize: 'clamp(28px, 4vw, 38px)',
          fontWeight: 800,
          color: 'var(--text)',
          margin: '8px 0 16px',
          letterSpacing: '-0.02em',
        }}
      >
        {subView === 'requests' && selectedOrder
          ? `Quotation & Payment · #${selectedOrder.orderNumber}`
          : subView === 'requests'
            ? 'My custom requests'
            : 'Request a custom product'}
      </h1>

      {/* ==================== VIEW 1: TWO-COLUMN REQUEST BUILDER ==================== */}
      {subView === 'form' && (
        <>
          {/* 3-Step Hairline Rail */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'auto 1fr auto 1fr auto',
              alignItems: 'center',
              gap: 12,
              marginBottom: 22,
              maxWidth: 680,
            }}
          >
            {[
              { num: 1, label: 'Products' },
              { num: 2, label: 'Delivery' },
              { num: 3, label: 'Review' },
            ].map((st, idx) => (
              <React.Fragment key={st.num}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 999,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 12,
                      fontWeight: 800,
                      background: activeStep >= st.num ? 'var(--gold)' : '#fff',
                      color: activeStep >= st.num ? '#fff' : 'var(--text-dim)',
                      border: `1.5px solid ${activeStep >= st.num ? 'var(--gold)' : 'var(--border)'}`,
                    }}
                  >
                    {st.num}
                  </span>
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: activeStep === st.num ? 800 : 600,
                      color: activeStep >= st.num ? 'var(--text)' : 'var(--text-dim)',
                    }}
                  >
                    {st.label}
                  </span>
                </div>
                {idx < 2 && <div style={{ height: 1, background: 'var(--border)' }} />}
              </React.Fragment>
            ))}
          </div>

          <form onSubmit={handleSubmitRequest}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                gap: 20,
                alignItems: 'start',
              }}
              className="custom-sourcing-grid"
            >
              {/* LEFT WORKSPACE COLUMN (spans wider on desktop via inline/media fallback) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, gridColumn: 'span 2' }} className="cs-left-col">
                {products.map((prod, idx) => {
                  const isExpanded = expandedIdx === idx;
                  const statusInfo = isProductReady(prod, idx, products[0]);
                  const showVendorFields =
                    prod.vendorMode === 'specific' || (idx === 0 && prod.vendorMode !== 'find_for_me');

                  if (!isExpanded) {
                    const vendorLine =
                      prod.vendorMode === 'find_for_me'
                        ? 'We find the shop'
                        : prod.vendorMode === 'same_as_first'
                          ? products[0]?.vendorName || 'Same shop as Product 1'
                          : prod.shopLocation?.trim() || prod.vendorName?.trim() || 'Shop not set';

                    return (
                      <div
                        key={prod.localId}
                        onClick={() => setExpandedIdx(idx)}
                        style={{
                          background: '#fff',
                          border: '1px solid var(--border)',
                          borderRadius: 14,
                          padding: '13px 16px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                          cursor: 'pointer',
                          boxShadow: 'var(--shadow-sm)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                          <span
                            style={{
                              width: 26,
                              height: 26,
                              borderRadius: 999,
                              background: 'var(--surface-2)',
                              border: '1px solid var(--border)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 12,
                              fontWeight: 700,
                              color: 'var(--text-dim)',
                              flexShrink: 0,
                            }}
                          >
                            {idx + 1}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {prod.productName.trim() || `Product ${idx + 1}`}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--text-dim)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {vendorLine} · Qty {prod.quantity}
                              {prod.customisationTypes.length > 0 ? ` · ${prod.customisationTypes.join(', ')}` : ''}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                          <span
                            style={{
                              padding: '3px 9px',
                              borderRadius: 6,
                              fontSize: 11.5,
                              fontWeight: 700,
                              background: statusInfo.ready ? '#DCFCE7' : '#FEF3C7',
                              color: statusInfo.ready ? '#166534' : '#92400E',
                            }}
                          >
                            {statusInfo.hint}
                          </span>
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              setExpandedIdx(idx);
                            }}
                            style={{
                              border: 'none',
                              background: 'none',
                              color: 'var(--gold)',
                              fontWeight: 700,
                              fontSize: 12.5,
                              cursor: 'pointer',
                              padding: 0,
                            }}
                          >
                            Edit
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={prod.localId}
                      style={{
                        background: '#fff',
                        border: '1px solid var(--border)',
                        borderRadius: 16,
                        padding: 18,
                        boxShadow: 'var(--shadow-sm)',
                      }}
                    >
                      {/* Expanded Card Header */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          marginBottom: 14,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span
                            style={{
                              background: '#EFF6FF',
                              color: 'var(--gold)',
                              padding: '3px 10px',
                              borderRadius: 999,
                              fontSize: 11.5,
                              fontWeight: 700,
                            }}
                          >
                            Product {idx + 1} of {products.length}
                          </span>
                          <strong style={{ fontSize: 15, color: 'var(--text)' }}>
                            {prod.productName.trim() || 'New custom item'}
                          </strong>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                          <button
                            type="button"
                            onClick={() => handleDuplicateProduct(idx)}
                            style={{
                              border: 'none',
                              background: 'none',
                              color: 'var(--gold)',
                              fontWeight: 700,
                              fontSize: 12.5,
                              cursor: 'pointer',
                              padding: 0,
                            }}
                          >
                            Duplicate
                          </button>
                          {products.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveProduct(idx)}
                              style={{
                                border: 'none',
                                background: 'none',
                                color: '#B91C1C',
                                fontWeight: 700,
                                fontSize: 12.5,
                                cursor: 'pointer',
                                padding: 0,
                              }}
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Product Basics + Tall Reference Photo Dropzone */}
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                          gap: 14,
                          marginBottom: 16,
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-dim)' }}>
                              Product name
                            </span>
                            <input
                              type="text"
                              className="inp"
                              placeholder="Custom name mug"
                              value={prod.productName}
                              onChange={(e) => handleProductFieldChange(idx, 'productName', e.target.value)}
                            />
                          </label>

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-dim)' }}>
                                Quantity
                              </span>
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  border: '1px solid var(--border)',
                                  borderRadius: 10,
                                  overflow: 'hidden',
                                  background: '#fff',
                                  height: 40,
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleProductFieldChange(idx, 'quantity', Math.max(1, prod.quantity - 1))}
                                  style={{ width: 34, height: '100%', border: 'none', background: 'transparent', fontWeight: 700, cursor: 'pointer', color: 'var(--text)' }}
                                >
                                  −
                                </button>
                                <input
                                  type="number"
                                  min={1}
                                  value={prod.quantity}
                                  onChange={(e) =>
                                    handleProductFieldChange(idx, 'quantity', Math.max(1, Number(e.target.value) || 1))
                                  }
                                  style={{
                                    width: '100%',
                                    textAlign: 'center',
                                    border: 'none',
                                    outline: 'none',
                                    fontWeight: 700,
                                    fontSize: 13.5,
                                    color: 'var(--text)',
                                  }}
                                />
                                <button
                                  type="button"
                                  onClick={() => handleProductFieldChange(idx, 'quantity', prod.quantity + 1)}
                                  style={{ width: 34, height: '100%', border: 'none', background: 'transparent', fontWeight: 700, cursor: 'pointer', color: 'var(--text)' }}
                                >
                                  +
                                </button>
                              </div>
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-dim)' }}>
                                  Approx. budget (₹)
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleProductFieldChange(
                                      idx,
                                      'budgetType',
                                      prod.budgetType === 'per_piece' ? 'total' : 'per_piece'
                                    )
                                  }
                                  style={{
                                    border: 'none',
                                    background: 'none',
                                    fontSize: 11,
                                    fontWeight: 700,
                                    color: 'var(--gold)',
                                    cursor: 'pointer',
                                    padding: 0,
                                  }}
                                >
                                  {prod.budgetType === 'per_piece' ? 'Per piece' : 'Total'}
                                </button>
                              </div>
                              <input
                                type="number"
                                min={0}
                                className="inp"
                                placeholder={prod.budgetType === 'per_piece' ? 'Per piece (e.g. 350)' : 'Total budget'}
                                value={prod.approxBudget}
                                onChange={(e) => handleProductFieldChange(idx, 'approxBudget', e.target.value)}
                              />
                            </div>
                          </div>

                          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-dim)' }}>
                              Description
                            </span>
                            <textarea
                              className="inp"
                              rows={3}
                              placeholder="Material, size, colour, print text"
                              value={prod.productDescription}
                              onChange={(e) => handleProductFieldChange(idx, 'productDescription', e.target.value)}
                            />
                          </label>

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-dim)' }}>
                                Category
                              </span>
                              <select
                                className="inp"
                                value={prod.productCategory}
                                onChange={(e) => handleProductFieldChange(idx, 'productCategory', e.target.value)}
                              >
                                {PRODUCT_CATEGORIES.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-dim)' }}>
                                Brand (optional)
                              </span>
                              <input
                                type="text"
                                className="inp"
                                placeholder="Any brand"
                                value={prod.brand}
                                onChange={(e) => handleProductFieldChange(idx, 'brand', e.target.value)}
                              />
                            </label>
                          </div>
                        </div>

                        {/* Reference Photo Dropzone */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-dim)' }}>
                            Reference photo
                          </span>
                          <div
                            style={{
                              flex: 1,
                              minHeight: 190,
                              border: '1.5px dashed #CBD5E1',
                              borderRadius: 12,
                              background: 'var(--surface-2)',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              padding: 14,
                              textAlign: 'center',
                              position: 'relative',
                              overflow: 'hidden',
                            }}
                          >
                            {(localPreviews[`${prod.localId}-referenceImage`] || prod.referenceImage) ? (
                              <>
                                <div style={{ position: 'relative', width: '100%', height: 165, marginBottom: 8 }}>
                                  <LoadingImage
                                    src={localPreviews[`${prod.localId}-referenceImage`] || prod.referenceImage}
                                    fallbackSrc={localPreviews[`${prod.localId}-referenceImage`]}
                                    alt="Reference"
                                    loadingText="Loading photo..."
                                    style={{
                                      width: '100%',
                                      height: 165,
                                      display: 'block',
                                      borderRadius: 10,
                                      objectFit: 'contain',
                                      background: '#fff',
                                      border: '1px solid var(--border)',
                                    }}
                                  />
                                  {uploadingFieldKey === `${idx}-referenceImage` && (
                                    <div
                                      style={{
                                        position: 'absolute',
                                        inset: 0,
                                        background: 'rgba(255, 255, 255, 0.78)',
                                        backdropFilter: 'blur(2px)',
                                        borderRadius: 10,
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: 6,
                                        color: 'var(--gold)',
                                        fontWeight: 800,
                                        fontSize: 12.5,
                                        zIndex: 5,
                                      }}
                                    >
                                      <LoadingSpinner size={24} color="#0A3A6B" />
                                      <span>Uploading photo...</span>
                                    </div>
                                  )}
                                </div>
                                <div style={{ display: 'flex', gap: 12 }}>
                                  <label
                                    style={{
                                      fontSize: 12,
                                      fontWeight: 700,
                                      color: 'var(--gold)',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <input
                                      type="file"
                                      accept="image/jpeg,image/png,image/webp"
                                      style={{ display: 'none' }}
                                      onChange={(e) => handleImageUpload(idx, 'referenceImage', e.target.files?.[0])}
                                    />
                                    Change photo
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleProductFieldChange(idx, 'referenceImage', '');
                                      setLocalPreviews((prev) => {
                                        const next = { ...prev };
                                        delete next[`${prod.localId}-referenceImage`];
                                        return next;
                                      });
                                    }}
                                    style={{
                                      border: 'none',
                                      background: 'none',
                                      color: '#B91C1C',
                                      fontSize: 12,
                                      fontWeight: 700,
                                      cursor: 'pointer',
                                      padding: 0,
                                    }}
                                  >
                                    Remove
                                  </button>
                                </div>
                              </>
                            ) : (
                              <label
                                style={{
                                  width: '100%',
                                  height: '100%',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor: 'pointer',
                                  color: 'var(--gold)',
                                }}
                              >
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  style={{ display: 'none' }}
                                  onChange={(e) => handleImageUpload(idx, 'referenceImage', e.target.files?.[0])}
                                />
                                {uploadingFieldKey === `${idx}-referenceImage` ? (
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13.5, marginTop: 8 }}>
                                    <LoadingSpinner size={18} color="#0A3A6B" />
                                    <span>Uploading photo...</span>
                                  </span>
                                ) : (
                                  <>
                                    <IconUpload size={22} />
                                    <span style={{ fontWeight: 700, fontSize: 13.5, marginTop: 8 }}>
                                      Upload a photo or sketch
                                    </span>
                                  </>
                                )}
                                <span style={{ fontSize: 11.5, color: 'var(--text-dim)', marginTop: 3 }}>
                                  JPG, PNG or WebP, up to 10 MB
                                </span>
                              </label>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Where should we buy it? */}
                      <div style={{ paddingTop: 14, borderTop: '1px solid var(--border-soft)', marginBottom: 14 }}>
                        <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--text)' }}>
                          Where should we buy it?
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-dim)', marginBottom: 10 }}>
                          Each product can use a different shop.
                        </div>

                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: idx > 0 ? 'repeat(auto-fit, minmax(170px, 1fr))' : '1fr 1fr',
                            gap: 10,
                            marginBottom: showVendorFields ? 10 : 0,
                          }}
                        >
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => handleProductFieldChange(idx, 'vendorMode', 'same_as_first')}
                              style={{
                                textAlign: 'left',
                                padding: '11px 12px',
                                borderRadius: 12,
                                border: `1.5px solid ${prod.vendorMode === 'same_as_first' ? 'var(--gold)' : 'var(--border)'}`,
                                background: prod.vendorMode === 'same_as_first' ? '#EFF6FF' : '#fff',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'flex-start',
                                gap: 10,
                              }}
                            >
                              <span
                                style={{
                                  width: 16,
                                  height: 16,
                                  borderRadius: 999,
                                  marginTop: 2,
                                  border: `5px solid ${prod.vendorMode === 'same_as_first' ? 'var(--gold)' : '#CBD5E1'}`,
                                  flexShrink: 0,
                                  boxSizing: 'border-box',
                                }}
                              />
                              <div>
                                <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text)' }}>
                                  Same as Product 1
                                </div>
                                <div style={{ fontSize: 11.5, color: 'var(--text-dim)' }}>
                                  {products[0]?.vendorName?.trim() || 'Copy first shop'}
                                </div>
                              </div>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleProductFieldChange(idx, 'vendorMode', 'specific')}
                            style={{
                              textAlign: 'left',
                              padding: '11px 12px',
                              borderRadius: 12,
                              border: `1.5px solid ${prod.vendorMode === 'specific' ? 'var(--gold)' : 'var(--border)'}`,
                              background: prod.vendorMode === 'specific' ? '#EFF6FF' : '#fff',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: 10,
                            }}
                          >
                            <span
                              style={{
                                width: 16,
                                height: 16,
                                borderRadius: 999,
                                marginTop: 2,
                                border: `${prod.vendorMode === 'specific' ? '5px' : '1.5px'} solid ${prod.vendorMode === 'specific' ? 'var(--gold)' : '#CBD5E1'}`,
                                flexShrink: 0,
                                boxSizing: 'border-box',
                              }}
                            />
                            <div>
                              <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text)' }}>
                                I have a shop in mind
                              </div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-dim)' }}>
                                Enter the shop and area.
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleProductFieldChange(idx, 'vendorMode', 'find_for_me')}
                            style={{
                              textAlign: 'left',
                              padding: '11px 12px',
                              borderRadius: 12,
                              border: `1.5px solid ${prod.vendorMode === 'find_for_me' ? 'var(--gold)' : 'var(--border)'}`,
                              background: prod.vendorMode === 'find_for_me' ? '#EFF6FF' : '#fff',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: 10,
                            }}
                          >
                            <span
                              style={{
                                width: 16,
                                height: 16,
                                borderRadius: 999,
                                marginTop: 2,
                                border: `${prod.vendorMode === 'find_for_me' ? '5px' : '1.5px'} solid ${prod.vendorMode === 'find_for_me' ? 'var(--gold)' : '#CBD5E1'}`,
                                flexShrink: 0,
                                boxSizing: 'border-box',
                              }}
                            />
                            <div>
                              <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text)' }}>
                                Find a shop for me
                              </div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-dim)' }}>
                                We choose and show it in the quote.
                              </div>
                            </div>
                          </button>
                        </div>

                        {showVendorFields && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-dim)' }}>
                                  Shop name
                                </span>
                                <input
                                  type="text"
                                  className="inp"
                                  placeholder="e.g. Laad Bazaar stall"
                                  value={prod.vendorName}
                                  onChange={(e) => handleProductFieldChange(idx, 'vendorName', e.target.value)}
                                />
                              </label>
                              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-dim)' }}>
                                  Area or map link
                                </span>
                                <input
                                  type="text"
                                  className="inp"
                                  placeholder="e.g. Laad Bazaar, Hyderabad"
                                  value={prod.shopLocation}
                                  onChange={(e) => handleProductFieldChange(idx, 'shopLocation', e.target.value)}
                                />
                              </label>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                              <input
                                type="text"
                                className="inp"
                                placeholder="Shop contact number (optional)"
                                value={prod.vendorPhone}
                                onChange={(e) => handleProductFieldChange(idx, 'vendorPhone', e.target.value)}
                              />
                              <input
                                type="url"
                                className="inp"
                                placeholder="Product / shop link (optional)"
                                value={prod.productLink}
                                onChange={(e) => handleProductFieldChange(idx, 'productLink', e.target.value)}
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Customisation (optional) Chips + Notes */}
                      <div style={{ paddingTop: 14, borderTop: '1px solid var(--border-soft)' }}>
                        <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--text)', marginBottom: 8 }}>
                          Customisation <span style={{ fontWeight: 500, color: 'var(--text-dim)', fontSize: 12.5 }}>(optional)</span>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                          {CUSTOMISATION_OPTIONS.map((opt) => {
                            const selected = prod.customisationTypes.includes(opt);
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => handleToggleCustomOption(idx, opt)}
                                style={{
                                  padding: '5px 12px',
                                  borderRadius: 999,
                                  fontSize: 12,
                                  fontWeight: selected ? 700 : 600,
                                  border: `1.5px solid ${selected ? 'var(--gold)' : 'var(--border)'}`,
                                  background: selected ? '#EFF6FF' : '#fff',
                                  color: selected ? 'var(--gold)' : 'var(--text-dim)',
                                  cursor: 'pointer',
                                }}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>

                        <textarea
                          className="inp"
                          rows={2}
                          placeholder="Text to print, colours to show, or design style"
                          value={prod.specialInstructions}
                          onChange={(e) => handleProductFieldChange(idx, 'specialInstructions', e.target.value)}
                        />

                        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                          <label
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              padding: '5px 11px',
                              borderRadius: 8,
                              border: '1px solid var(--border)',
                              background: 'var(--surface-2)',
                              fontSize: 12,
                              fontWeight: 700,
                              color: 'var(--gold)',
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="file"
                              multiple
                              accept="image/jpeg,image/png,image/webp,application/pdf"
                              style={{ display: 'none' }}
                              onChange={(e) => handleDesignFilesUpload(idx, e.target.files)}
                            />
                            <IconUpload size={13} />
                            <span>
                              {uploadingFieldKey === `${idx}-designFiles` ? (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                  <LoadingSpinner size={13} color="#0A3A6B" />
                                  <span>Uploading file(s)...</span>
                                </span>
                              ) : (
                                'Attach design / logo files (JPG, PNG, PDF)'
                              )}
                            </span>
                          </label>

                          {prod.designFiles.map((df, fIdx) => (
                            <span
                              key={`${df.url}-${fIdx}`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                padding: '4px 9px',
                                borderRadius: 8,
                                background: '#EFF6FF',
                                fontSize: 11.5,
                                fontWeight: 700,
                                color: 'var(--gold)',
                              }}
                            >
                              <a href={df.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--gold)', textDecoration: 'none' }}>
                                {df.name || `File ${fIdx + 1}`}
                              </a>
                              <button
                                type="button"
                                onClick={() =>
                                  handleProductFieldChange(
                                    idx,
                                    'designFiles',
                                    prod.designFiles.filter((_, x) => x !== fIdx)
                                  )
                                }
                                style={{ border: 'none', background: 'none', color: '#B91C1C', fontWeight: 800, cursor: 'pointer', padding: 0 }}
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* + Add another product dashed button */}
                <button
                  type="button"
                  onClick={handleAddProduct}
                  style={{
                    width: '100%',
                    padding: '12px 16px',
                    borderRadius: 12,
                    border: '1.5px dashed #CBD5E1',
                    background: '#fff',
                    color: 'var(--gold)',
                    fontWeight: 700,
                    fontSize: 13.5,
                    cursor: 'pointer',
                  }}
                >
                  + Add another product
                </button>

                {/* Delivery for all products Card */}
                <div
                  style={{
                    background: '#fff',
                    border: '1px solid var(--border)',
                    borderRadius: 16,
                    padding: 18,
                    boxShadow: 'var(--shadow-sm)',
                    marginTop: 4,
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)' }}>
                    Delivery for all products
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-dim)', marginBottom: 12 }}>
                    Everything ships to one address. Items from different shops are combined.
                  </div>

                  {/* Highlighted Saved Address Box */}
                  {!editingAddressOpen && (deliveryAddressLine || chosenSavedAddress) ? (
                    <div
                      style={{
                        border: '1.5px solid var(--gold)',
                        background: '#F8FAFC',
                        borderRadius: 12,
                        padding: '12px 14px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 12,
                        marginBottom: 14,
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                          <strong style={{ fontSize: 13.5, color: 'var(--text)' }}>
                            {chosenSavedAddress?.label || 'Delivery'}
                          </strong>
                          {chosenSavedAddress && (
                            <span
                              style={{
                                background: '#DCFCE7',
                                color: '#166534',
                                padding: '2px 8px',
                                borderRadius: 6,
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              Default
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.45 }}>
                          {deliveryAddressLine}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 3 }}>
                          {chosenSavedAddress?.name || user.name || 'Customer'} · {contactNumber || chosenSavedAddress?.phone || user.phone}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setEditingAddressOpen(true)}
                        style={{
                          border: 'none',
                          background: 'none',
                          color: 'var(--gold)',
                          fontWeight: 700,
                          fontSize: 13,
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        Change
                      </button>
                    </div>
                  ) : (
                    <div
                      style={{
                        border: '1px solid var(--border)',
                        borderRadius: 12,
                        padding: 12,
                        background: 'var(--surface-2)',
                        marginBottom: 14,
                      }}
                    >
                      {savedAddresses.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                          {savedAddresses.map((addr) => (
                            <button
                              key={addr.id}
                              type="button"
                              onClick={() => handlePickSavedAddress(addr)}
                              style={{
                                padding: '6px 12px',
                                borderRadius: 999,
                                border: `1.5px solid ${selectedAddressId === addr.id ? 'var(--gold)' : 'var(--border)'}`,
                                background: selectedAddressId === addr.id ? '#EFF6FF' : '#fff',
                                color: selectedAddressId === addr.id ? 'var(--gold)' : 'var(--text-dim)',
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              {addr.label || 'Saved'}: {addr.city}
                            </button>
                          ))}
                        </div>
                      )}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                        <input
                          type="text"
                          className="inp"
                          placeholder="City / Area *"
                          value={cityArea}
                          onChange={(e) => setCityArea(e.target.value)}
                        />
                        <input
                          type="tel"
                          className="inp"
                          placeholder="Contact number *"
                          value={contactNumber}
                          onChange={(e) => setContactNumber(e.target.value)}
                        />
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          type="text"
                          className="inp"
                          placeholder="Complete delivery address *"
                          value={deliveryAddressLine}
                          onChange={(e) => setDeliveryAddressLine(e.target.value)}
                        />
                        {deliveryAddressLine && (
                          <button
                            type="button"
                            onClick={() => setEditingAddressOpen(false)}
                            style={{
                              padding: '0 14px',
                              borderRadius: 10,
                              border: 'none',
                              background: 'var(--gold)',
                              color: '#fff',
                              fontWeight: 700,
                              fontSize: 12.5,
                              cursor: 'pointer',
                            }}
                          >
                            Done
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Needed by | Event date | Delivery window */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                      gap: 12,
                      alignItems: 'end',
                    }}
                  >
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-dim)' }}>
                        Needed by
                      </span>
                      <input
                        type="date"
                        min={todayMinDate}
                        className="inp"
                        value={requiredDeliveryDate}
                        onChange={(e) => setRequiredDeliveryDate(e.target.value)}
                      />
                    </label>

                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-dim)' }}>
                        Event date <span style={{ fontWeight: 500 }}>(optional)</span>
                      </span>
                      <input
                        type="date"
                        min={todayMinDate}
                        className="inp"
                        value={eventDate}
                        onChange={(e) => setEventDate(e.target.value)}
                      />
                    </label>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-dim)' }}>
                        Delivery window
                      </span>
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(3, 1fr)',
                          border: '1px solid var(--border)',
                          borderRadius: 10,
                          overflow: 'hidden',
                          background: 'var(--surface-2)',
                          padding: 2,
                          height: 40,
                          boxSizing: 'border-box',
                        }}
                      >
                        {DELIVERY_WINDOWS.map((win) => (
                          <button
                            key={win}
                            type="button"
                            onClick={() => setPreferredDeliveryTime(win)}
                            style={{
                              border: 'none',
                              borderRadius: 8,
                              fontSize: 12,
                              fontWeight: preferredDeliveryTime === win ? 700 : 600,
                              background: preferredDeliveryTime === win ? '#fff' : 'transparent',
                              color: preferredDeliveryTime === win ? 'var(--text)' : 'var(--text-dim)',
                              boxShadow: preferredDeliveryTime === win ? 'var(--shadow-sm)' : 'none',
                              cursor: 'pointer',
                            }}
                          >
                            {win}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* RIGHT STICKY SIDEBAR COLUMN */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, position: 'sticky', top: 18 }}>
                {/* Card 1: Quote by shop */}
                <div
                  style={{
                    background: '#fff',
                    border: '1px solid var(--border)',
                    borderRadius: 16,
                    padding: 16,
                    boxShadow: 'var(--shadow-sm)',
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)' }}>
                    Quote by shop
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-dim)', marginBottom: 12 }}>
                    How the PDF quote will group your items
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {shopGroupingSummary.map((grp, i) => (
                      <div
                        key={`${grp.shopLabel}-${i}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          fontSize: 13,
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {grp.shopLabel}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-dim)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {grp.firstProduct}
                          </div>
                        </div>
                        <span style={{ fontWeight: 700, fontSize: 12.5, color: 'var(--text)', flexShrink: 0 }}>
                          {grp.itemCount} {grp.itemCount === 1 ? 'item' : 'items'}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginTop: 14,
                      paddingTop: 12,
                      borderTop: '1px solid var(--border-soft)',
                      fontSize: 13.5,
                    }}
                  >
                    <span style={{ color: 'var(--text-dim)', fontWeight: 600 }}>Payment today</span>
                    <strong style={{ color: '#059669', fontSize: 15 }}>₹0</strong>
                  </div>
                </div>

                {/* Card 2: What happens next */}
                <div
                  style={{
                    background: '#fff',
                    border: '1px solid var(--border)',
                    borderRadius: 16,
                    padding: 16,
                    boxShadow: 'var(--shadow-sm)',
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)', marginBottom: 12 }}>
                    What happens next
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {[
                      {
                        step: 1,
                        title: 'We review each product',
                        sub: 'Shop, price and details are checked.',
                      },
                      {
                        step: 2,
                        title: 'You get one PDF quote',
                        sub: 'View breakdown and delivery estimate.',
                      },
                      {
                        step: 3,
                        title: 'Pay 100% after you approve',
                        sub: 'Nothing is charged before that.',
                      },
                    ].map((row) => (
                      <div key={row.step} style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                        <span
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: 999,
                            background: '#EFF6FF',
                            color: 'var(--gold)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 11.5,
                            fontWeight: 800,
                            flexShrink: 0,
                          }}
                        >
                          {row.step}
                        </span>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text)' }}>
                            {row.title}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-dim)' }}>{row.sub}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Action Strip */}
            <div
              style={{
                marginTop: 20,
                background: '#fff',
                border: '1px solid var(--border)',
                borderRadius: 14,
                padding: '12px 18px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <div style={{ fontSize: 13, color: 'var(--text-dim)' }}>
                <strong style={{ color: 'var(--text)' }}>
                  {products.length} {products.length === 1 ? 'product' : 'products'} · {shopGroupingSummary.length}{' '}
                  {shopGroupingSummary.length === 1 ? 'shop' : 'shops'}
                </strong>{' '}
                · No payment until you approve the quote
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  style={{
                    padding: '10px 16px',
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: '#fff',
                    color: 'var(--text)',
                    fontWeight: 700,
                    fontSize: 13.5,
                    cursor: 'pointer',
                  }}
                >
                  Save draft
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: '10px 20px',
                    borderRadius: 10,
                    border: 'none',
                    background: 'var(--gold)',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: 13.5,
                    cursor: submitting ? 'not-allowed' : 'pointer',
                    opacity: submitting ? 0.7 : 1,
                  }}
                >
                  {submitting ? 'Submitting...' : 'Request PDF quote'}
                </button>
              </div>
            </div>
          </form>

          {/* Responsive grid helper */}
          <style>{`
            .custom-sourcing-grid {
              display: grid;
              grid-template-columns: minmax(0, 1fr) 300px !important;
            }
            .custom-sourcing-grid .cs-left-col {
              grid-column: span 1 !important;
            }
            @media (max-width: 880px) {
              .custom-sourcing-grid {
                grid-template-columns: 1fr !important;
              }
            }
          `}</style>
        </>
      )}

      {/* ==================== VIEW 2: MY REQUESTS LIST ==================== */}
      {subView === 'requests' && !selectedOrder && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {!isLoggedIn ? (
            <div
              style={{
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                borderRadius: 16,
                padding: 28,
                textAlign: 'center',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)', marginBottom: 8 }}>
                Sign in to view your Custom Requests &amp; Quotations
              </div>
              <button
                type="button"
                onClick={onRequireLogin}
                style={{
                  padding: '10px 22px',
                  borderRadius: 10,
                  border: 'none',
                  background: 'var(--gold)',
                  color: '#fff',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                Sign In
              </button>
            </div>
          ) : loadingOrders ? (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-dim)', fontWeight: 700 }}>
              Loading your custom requests...
            </div>
          ) : customOrders.length === 0 ? (
            <div
              style={{
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                borderRadius: 16,
                padding: 32,
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)', marginBottom: 6 }}>
                No custom requests yet
              </div>
              <div style={{ fontSize: 13.5, color: 'var(--text-dim)', marginBottom: 14 }}>
                Submit your custom product specs or preferred shop items to receive an official PDF quotation.
              </div>
              <button
                type="button"
                onClick={() => setSubView('form')}
                style={{
                  padding: '10px 20px',
                  borderRadius: 10,
                  border: 'none',
                  background: 'var(--gold)',
                  color: '#fff',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                + Create First Request
              </button>
            </div>
          ) : (
            customOrders.map((co) => {
              const badge = getStatusBadge(co.status, co.paymentStatus);
              const isQuotedUnpaid = co.status === 'quoted' && co.paymentStatus !== 'paid' && Number(co.totalQuotedAmount) > 0;

              return (
                <div
                  key={co.id}
                  onClick={() => setSelectedOrderId(co.id)}
                  style={{
                    background: 'var(--surface)',
                    border: `1.5px solid ${isQuotedUnpaid ? '#F59E0B' : 'var(--border)'}`,
                    borderRadius: 16,
                    padding: 16,
                    cursor: 'pointer',
                    boxShadow: 'var(--shadow-sm)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      flexWrap: 'wrap',
                      marginBottom: 10,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 15, color: 'var(--text)' }}>#{co.orderNumber}</strong>
                      <span
                        style={{
                          padding: '3px 10px',
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 800,
                          background: badge.bg,
                          color: badge.color,
                          border: `1px solid ${badge.border}`,
                        }}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <div style={{ fontSize: 12, color: 'var(--text-dim)', fontWeight: 600 }}>
                      Submitted {new Date(co.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      {co.items.slice(0, 3).map((it) => (
                        <div key={it.id} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--surface-2)', padding: '6px 10px', borderRadius: 10 }}>
                          <img
                            src={it.referenceImage}
                            alt={it.productName}
                            style={{ width: 38, height: 38, borderRadius: 8, objectFit: 'cover' }}
                          />
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text)' }}>{it.productName}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-dim)' }}>Qty: {it.quantity}</div>
                          </div>
                        </div>
                      ))}
                      {co.items.length > 3 && (
                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gold)' }}>
                          +{co.items.length - 3} more
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {Number(co.totalQuotedAmount) > 0 && (
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: 11, color: 'var(--text-dim)', fontWeight: 700 }}>Quoted Total</div>
                          <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--gold)' }}>
                            ₹{Number(co.totalQuotedAmount).toLocaleString('en-IN')}
                          </div>
                        </div>
                      )}
                      <span
                        style={{
                          padding: '8px 14px',
                          borderRadius: 10,
                          background: isQuotedUnpaid ? 'var(--gold)' : 'var(--surface-2)',
                          color: isQuotedUnpaid ? '#fff' : 'var(--gold)',
                          fontWeight: 800,
                          fontSize: 12.5,
                        }}
                      >
                        {isQuotedUnpaid ? 'View Quote & Pay 100% →' : 'View Details →'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ==================== VIEW 3: QUOTATION & 100% PAYMENT SCREEN ==================== */}
      {subView === 'requests' && selectedOrder && (() => {
        const co = selectedOrder;
        const badge = getStatusBadge(co.status, co.paymentStatus);
        const total = Number(co.totalQuotedAmount || 0);
        const walletBal = Number(user.walletBalance || 0);
        const shortfall = Math.max(0, Math.ceil(total - walletBal));
        const canPayNow = total > 0 && co.paymentStatus !== 'paid' && co.status !== 'declined' && co.status !== 'cancelled';

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div
              style={{
                background: 'var(--surface-2)',
                border: '1px solid var(--border)',
                borderRadius: 16,
                padding: 16,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--gold)' }}>
                  Your Custom Request Quotation
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 2 }}>
                  {co.paymentStatus === 'paid'
                    ? '100% paid and confirmed. Our team is sourcing, customising, packing, and dispatching your order.'
                    : total > 0
                      ? 'Please review the PDF quotation, cost breakdown, and estimated delivery date before paying 100%.'
                      : 'Request received at ₹0. Our team is sourcing vendor quotes and preparing your official PDF quotation.'}
                </div>
              </div>
              <span
                style={{
                  padding: '6px 14px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 800,
                  background: badge.bg,
                  color: badge.color,
                  border: `1px solid ${badge.border}`,
                }}
              >
                {badge.label}
              </span>
            </div>

            {/* Official Quotation PDF Box */}
            {co.quotationPdfUrl && (
              <div
                style={{
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 16,
                  padding: 16,
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                    marginBottom: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ color: 'var(--gold)' }}>
                      <IconFileText size={20} />
                    </span>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 14.5, color: 'var(--text)' }}>
                        Official Quotation PDF
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
                        {co.quotationPdfName || `Quotation-${co.orderNumber}.pdf`}
                      </div>
                    </div>
                  </div>
                  <a
                    href={co.quotationPdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      padding: '8px 14px',
                      borderRadius: 10,
                      background: 'var(--gold)',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: 12.5,
                      textDecoration: 'none',
                    }}
                  >
                    Open / Download PDF ↗
                  </a>
                </div>
                <div className="custom-pdf-desktop">
                  <iframe
                    src={co.quotationPdfUrl}
                    title={`Quotation ${co.orderNumber}`}
                    style={{
                      width: '100%',
                      height: 460,
                      border: '1px solid var(--border)',
                      borderRadius: 12,
                      background: 'var(--surface-2)',
                      display: 'block',
                    }}
                  />
                </div>
                <div className="custom-pdf-mobile">
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      background: 'var(--surface-2)',
                      border: '1px solid var(--border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ fontSize: 12.5, color: 'var(--text-dim)', lineHeight: 1.45 }}>
                      Tap below to open the full-page PDF quotation cleanly on your phone screen.
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <a
                        href={co.quotationPdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          textAlign: 'center',
                          padding: '10px 12px',
                          borderRadius: 10,
                          background: 'var(--gold)',
                          color: '#fff',
                          fontWeight: 700,
                          fontSize: 12.5,
                          textDecoration: 'none',
                        }}
                      >
                        View Full PDF ↗
                      </a>
                      <a
                        href={co.quotationPdfUrl}
                        download={co.quotationPdfName || `Quotation-${co.orderNumber}.pdf`}
                        style={{
                          textAlign: 'center',
                          padding: '10px 12px',
                          borderRadius: 10,
                          background: '#fff',
                          border: '1px solid var(--border)',
                          color: 'var(--gold)',
                          fontWeight: 700,
                          fontSize: 12.5,
                          textDecoration: 'none',
                        }}
                      >
                        Download PDF
                      </a>
                    </div>
                  </div>
                </div>
                <style>{`
                  .custom-pdf-desktop { display: block; }
                  .custom-pdf-mobile { display: none; }
                  @media (max-width: 719px) {
                    .custom-pdf-desktop { display: none; }
                    .custom-pdf-mobile { display: block; }
                  }
                `}</style>
              </div>
            )}

            {/* Itemized 5-Line Quotation Details */}
            {total > 0 && (
              <div
                style={{
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 16,
                  padding: 18,
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 12,
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)' }}>
                    Quotation Details
                  </div>
                  <span
                    style={{
                      padding: '4px 12px',
                      borderRadius: 999,
                      background: '#EFF6FF',
                      color: 'var(--gold)',
                      fontWeight: 800,
                      fontSize: 12,
                    }}
                  >
                    Custom Order #{co.orderNumber}
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--border-soft)' }}>
                    <span style={{ color: 'var(--text-dim)' }}>Product Cost</span>
                    <strong style={{ color: 'var(--text)' }}>₹{Number(co.productCost).toLocaleString('en-IN')}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--border-soft)' }}>
                    <span style={{ color: 'var(--text-dim)' }}>Customisation Charges</span>
                    <strong style={{ color: 'var(--text)' }}>₹{Number(co.customisationCharges).toLocaleString('en-IN')}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--border-soft)' }}>
                    <span style={{ color: 'var(--text-dim)' }}>Packaging Charges</span>
                    <strong style={{ color: 'var(--text)' }}>₹{Number(co.packagingCharges).toLocaleString('en-IN')}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--border-soft)' }}>
                    <span style={{ color: 'var(--text-dim)' }}>Delivery Charges</span>
                    <strong style={{ color: 'var(--text)' }}>₹{Number(co.deliveryCharges).toLocaleString('en-IN')}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 8, borderBottom: '1px solid var(--border-soft)' }}>
                    <span style={{ color: 'var(--text-dim)' }}>Service / Handling Fee</span>
                    <strong style={{ color: 'var(--text)' }}>₹{Number(co.serviceFee).toLocaleString('en-IN')}</strong>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      background: '#EFF6FF',
                      padding: '12px 14px',
                      borderRadius: 12,
                      fontSize: 17,
                      fontWeight: 800,
                      color: 'var(--gold)',
                    }}
                  >
                    <span>Total Amount (100% Payable)</span>
                    <span>₹{total.toLocaleString('en-IN')}</span>
                  </div>
                </div>

                {co.adminQuoteNote && (
                  <div
                    style={{
                      marginTop: 12,
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'var(--surface-2)',
                      fontSize: 12.5,
                      color: 'var(--text)',
                    }}
                  >
                    <strong>Note from Visasra:</strong> {co.adminQuoteNote}
                  </div>
                )}
              </div>
            )}

            {/* Estimated Delivery Date */}
            {co.estimatedDeliveryDate && (
              <div
                style={{
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 16,
                  padding: '14px 18px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ color: 'var(--gold)' }}>
                    <IconCalendar size={18} />
                  </span>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 14.5, color: 'var(--text)' }}>
                      Estimated Delivery Date
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>
                      Based on your current vendor quotation
                    </div>
                  </div>
                </div>
                <span
                  style={{
                    padding: '7px 14px',
                    borderRadius: 10,
                    background: 'var(--surface-2)',
                    border: '1px solid var(--border)',
                    fontWeight: 800,
                    fontSize: 13.5,
                    color: 'var(--gold)',
                  }}
                >
                  On or before {co.estimatedDeliveryDate}
                </span>
              </div>
            )}

            {/* 100% Wallet Payment Action Card */}
            {canPayNow && (
              <div
                style={{
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 16,
                  padding: 18,
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 15.5, color: 'var(--text)', marginBottom: 4 }}>
                  <IconWallet size={18} />
                  <span>Confirm &amp; Pay 100% from Wallet</span>
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-dim)', marginBottom: 14 }}>
                  To confirm and begin sourcing/customisation, <strong>100% (₹{total.toLocaleString('en-IN')})</strong> is deducted from your Visasra Wallet.
                  {shortfall > 0
                    ? ` Your current balance is ₹${walletBal.toLocaleString('en-IN')} — top up ₹${shortfall.toLocaleString('en-IN')} shortfall to confirm.`
                    : ` Your Visasra Wallet (₹${walletBal.toLocaleString('en-IN')}) covers the full amount.`}
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr auto 1fr auto 1fr',
                    alignItems: 'center',
                    gap: 8,
                    background: 'var(--surface-2)',
                    borderRadius: 12,
                    padding: 12,
                    marginBottom: 14,
                    textAlign: 'center',
                    fontSize: 12,
                    fontWeight: 700,
                    color: 'var(--text)',
                  }}
                >
                  <div>
                    <div>{shortfall > 0 ? `Add ₹${shortfall.toLocaleString('en-IN')}` : 'Wallet Ready'}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                      Bal: ₹{walletBal.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <span>→</span>
                  <div>
                    <div>100% Deduction</div>
                    <div style={{ fontSize: 11, color: 'var(--gold)' }}>
                      ₹{total.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <span>→</span>
                  <div>
                    <div>Order Confirmed</div>
                    <div style={{ fontSize: 11, color: '#047857' }}>Processing Begins</div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <button
                    type="button"
                    disabled={payingOrderId === co.id}
                    onClick={() => handleConfirmAndPay100(co)}
                    style={{
                      width: '100%',
                      padding: '14px 20px',
                      borderRadius: 12,
                      border: 'none',
                      background: 'linear-gradient(135deg, var(--gold), var(--gold-soft))',
                      color: '#fff',
                      fontWeight: 800,
                      fontSize: 15,
                      cursor: payingOrderId === co.id ? 'not-allowed' : 'pointer',
                      opacity: payingOrderId === co.id ? 0.7 : 1,
                    }}
                  >
                    {payingOrderId === co.id
                      ? 'Processing Payment...'
                      : shortfall > 0
                        ? `Add ₹${shortfall.toLocaleString('en-IN')} to Wallet & Pay 100% (₹${total.toLocaleString('en-IN')})`
                        : `Confirm & Pay 100% (₹${total.toLocaleString('en-IN')})`}
                  </button>

                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => setRevisionOpenId(revisionOpenId === co.id ? null : co.id)}
                      style={{
                        flex: 1,
                        padding: '10px 14px',
                        borderRadius: 10,
                        border: '1px solid var(--border)',
                        background: '#fff',
                        color: 'var(--gold)',
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: 'pointer',
                      }}
                    >
                      Request Changes
                    </button>
                    <button
                      type="button"
                      disabled={actionBusyId === co.id}
                      onClick={() => handleQuoteAction(co.id, 'decline')}
                      style={{
                        padding: '10px 14px',
                        borderRadius: 10,
                        border: '1px solid #FECACA',
                        background: 'var(--danger-bg)',
                        color: '#B91C1C',
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: 'pointer',
                      }}
                    >
                      Decline Quote
                    </button>
                  </div>

                  {revisionOpenId === co.id && (
                    <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                      <input
                        type="text"
                        className="inp"
                        placeholder="Describe changes you want in the quotation..."
                        value={revisionNote}
                        onChange={(e) => setRevisionNote(e.target.value)}
                      />
                      <button
                        type="button"
                        disabled={actionBusyId === co.id}
                        onClick={() => handleQuoteAction(co.id, 'request_changes')}
                        style={{
                          padding: '0 16px',
                          borderRadius: 10,
                          border: 'none',
                          background: 'var(--gold)',
                          color: '#fff',
                          fontWeight: 800,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        Send Note
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Production Photos & Dispatch Tracking */}
            {co.paymentStatus === 'paid' && (
              <div
                style={{
                  background: '#ECFDF5',
                  border: '1px solid #A7F3D0',
                  borderRadius: 16,
                  padding: 16,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 15, color: '#065F46', marginBottom: 4 }}>
                  <IconCheckCircle size={18} />
                  <span>100% Paid (₹{Number(co.paidAmount || total).toLocaleString('en-IN')})</span>
                </div>
                <div style={{ fontSize: 13, color: '#047857' }}>
                  Current Stage: <strong>{badge.label}</strong>
                </div>

                {Array.isArray(co.finishedPhotos) && co.finishedPhotos.length > 0 && (
                  <div style={{ marginTop: 12 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: '#065F46', marginBottom: 6 }}>
                      Finished Product &amp; Parcel Photos
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {co.finishedPhotos.map((img, i) => (
                        <a key={`${img}-${i}`} href={img} target="_blank" rel="noopener noreferrer">
                          <img
                            src={img}
                            alt={`Finished ${i + 1}`}
                            style={{ width: 78, height: 78, objectFit: 'cover', borderRadius: 10, border: '1px solid #6EE7B7' }}
                          />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {(co.carrier || co.trackingNumber) && (
                  <div
                    style={{
                      marginTop: 12,
                      background: '#fff',
                      borderRadius: 12,
                      padding: 12,
                      border: '1px solid #A7F3D0',
                      fontSize: 13,
                    }}
                  >
                    <div><strong>Courier:</strong> {co.carrier || '—'}</div>
                    <div><strong>Tracking AWB:</strong> {co.trackingNumber || '—'}</div>
                    {co.parcelWeightKg && (
                      <div><strong>Parcel:</strong> {co.parcelWeightKg} kg {co.parcelDimensions ? `(${co.parcelDimensions})` : ''}</div>
                    )}
                    {co.trackingUrl && (
                      <a
                        href={co.trackingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ display: 'inline-block', marginTop: 6, color: '#047857', fontWeight: 800 }}
                      >
                        Track Shipment ↗
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Requested Products Summary */}
            <div
              style={{
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                borderRadius: 16,
                padding: 16,
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 14.5, color: 'var(--text)', marginBottom: 10 }}>
                Requested Products ({co.items.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {co.items.map((it, i) => (
                  <div
                    key={it.id}
                    style={{
                      display: 'flex',
                      gap: 12,
                      padding: 12,
                      borderRadius: 12,
                      background: 'var(--surface-2)',
                      alignItems: 'flex-start',
                    }}
                  >
                    <img
                      src={it.referenceImage}
                      alt={it.productName}
                      style={{ width: 64, height: 64, borderRadius: 10, objectFit: 'cover' }}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--text)' }}>
                        {i + 1}. {it.productName} (Qty: {it.quantity})
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-dim)', marginTop: 2 }}>
                        {it.productDescription}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 4 }}>
                        Category: {it.productCategory}
                        {it.brand ? ` · Brand: ${it.brand}` : ''}
                        {Number(it.approxBudget) > 0
                          ? ` · Budget: ₹${Number(it.approxBudget).toLocaleString('en-IN')} (${it.budgetType === 'total' ? 'Total' : 'Per Piece'})`
                          : ''}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--gold)', marginTop: 4, fontWeight: 700 }}>
                        Store:{' '}
                        {it.vendorMode === 'find_for_me'
                          ? 'Visasra to find vendor'
                          : `${it.vendorName || 'Specified'}${it.shopLocation ? ` (${it.shopLocation})` : ''}`}
                      </div>
                      {Array.isArray(it.customisationTypes) && it.customisationTypes.length > 0 && (
                        <div style={{ fontSize: 11.5, color: 'var(--gold-soft)', marginTop: 4, fontWeight: 700 }}>
                          Requirements: {it.customisationTypes.join(', ')}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
}
