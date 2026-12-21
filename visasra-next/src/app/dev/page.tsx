'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import type { Metadata } from 'next';
import { ImageCropModal, CROP_SPECS, type CropSpec } from '@/components/dev/ImageCropModal';
import { invalidateCatalogCache } from '@/lib/catalogCache';

interface Banner {
  id: string;
  title: string;
  desktopImage: string;
  tabletImage?: string | null;
  mobileImage?: string | null;
  linkUrl?: string | null;
  isActive: boolean;
  sortOrder: number;
  tag?: string | null;
  createdAt: string;
}

interface Category {
  id: string;
  name: string;
  slug: string;
  image: string;
  bannerImage?: string | null;
  bannerMobileImage?: string | null;
  group?: string | null;
  sort: number;
  productCount: number;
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
  categoryIds?: string[];
  assignedCategories?: {
    id: string;
    name: string;
    slug: string;
    image?: string;
    productCount: number;
  }[];
}

interface Product {
  id: string;
  name: string;
  categoryId: string;
  categoryIds?: string[];
  category?: { name: string; slug: string; group?: string };
  categories?: Array<{ id: string; name: string; slug: string; group?: string | null }>;
  price: number;
  estMin: number;
  estMax: number;
  image: string;
  description?: string | null;
  tag?: string | null;
  unit?: string | null;
  types?: Array<{ name: string; mid?: number; high?: number; image?: string }> | null;
}

interface MediaItem {
  url: string;
  type: 'banner' | 'category' | 'product';
  title: string;
  id: string;
  extra?: string;
}

export default function DevPortalPage() {
  // Authentication State
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [founderEmail, setFounderEmail] = useState('');
  const [loginStep, setLoginStep] = useState<'email' | 'otp'>('email');
  const [otpInput, setOtpInput] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // Active Studio Tab
  const [activeTab, setActiveTab] = useState<'banners' | 'special' | 'categories' | 'products' | 'media'>('banners');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Data States
  const [banners, setBanners] = useState<Banner[]>([]);
  const [specialCategories, setSpecialCategories] = useState<SpecialCategory[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  // Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCatFilter, setSelectedCatFilter] = useState<string>('all');
  const [mediaTypeFilter, setMediaTypeFilter] = useState<'all' | 'banner' | 'category' | 'product'>('all');

  // Modals
  const [bannerModalOpen, setBannerModalOpen] = useState(false);
  const [editingBanner, setEditingBanner] = useState<Banner | null>(null);
  const [bannerForm, setBannerForm] = useState({
    title: '',
    desktopImage: '',
    tabletImage: '',
    mobileImage: '',
    linkUrl: '',
    isActive: true,
    sortOrder: 0,
    tag: '',
  });

  // Special Categories State
  const [specialModalOpen, setSpecialModalOpen] = useState(false);
  const [editingSpecial, setEditingSpecial] = useState<SpecialCategory | null>(null);
  const [specialForm, setSpecialForm] = useState<{
    title: string;
    slug: string;
    tagline: string;
    buttonText: string;
    linkUrl: string;
    image: string;
    mobileImage: string;
    bannerImage: string;
    bannerMobileImage: string;
    bgGradient: string;
    sort: number;
    isActive: boolean;
    categoryIds: string[];
  }>({
    title: '',
    slug: '',
    tagline: '',
    buttonText: 'Explore →',
    linkUrl: '',
    image: '',
    mobileImage: '',
    bannerImage: '',
    bannerMobileImage: '',
    bgGradient: 'linear-gradient(135deg, #F59E0B 0%, #D97706 50%, #B45309 100%)',
    sort: 0,
    isActive: true,
    categoryIds: [],
  });
  const [specialCategorySearch, setSpecialCategorySearch] = useState('');
  const [specialPreviewDevice, setSpecialPreviewDevice] = useState<'laptop' | 'tablet' | 'mobile'>('laptop');

  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [categoryForm, setCategoryForm] = useState({
    name: '',
    slug: '',
    image: '',
    bannerImage: '',
    bannerMobileImage: '',
    group: 'general',
    sort: 0,
  });

  // Modal Device Preview States
  const [modalPreviewDevice, setModalPreviewDevice] = useState<'laptop' | 'tablet' | 'mobile'>('laptop');
  const [categoryPreviewView, setCategoryPreviewView] = useState<'both' | 'header' | 'card'>('both');
  const [studioCategoryView, setStudioCategoryView] = useState<'both' | 'cards' | 'banners'>('both');
  const [theaterCategoryView, setTheaterCategoryView] = useState<'both' | 'header' | 'card'>('both');

  // Standalone Device Theater Modal
  const [theaterModal, setTheaterModal] = useState<{
    open: boolean;
    title: string;
    type: 'category' | 'banner';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data: any;
  } | null>(null);
  const [theaterDevice, setTheaterDevice] = useState<'laptop' | 'tablet' | 'mobile'>('laptop');

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productForm, setProductForm] = useState<{
    name: string;
    categoryId: string;
    categoryIds: string[];
    estMin: number;
    estMax: number;
    price: number;
    unit: string;
    image: string;
    tag: string;
    description: string;
    types: Array<{ name: string; mid: number; high: number; image?: string }>;
  }>({
    name: '',
    categoryId: '',
    categoryIds: [],
    estMin: 500,
    estMax: 1500,
    price: 500,
    unit: 'piece',
    image: '',
    tag: '',
    description: '',
    types: [],
  });
  const [productCategorySearch, setProductCategorySearch] = useState('');
  const [expandedSpecialHierarchy, setExpandedSpecialHierarchy] = useState<string | null>(null);
  const [categoryGroupFilter, setCategoryGroupFilter] = useState<string>('all');

  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);

  type UploadTarget =
    | 'banner_desktop'
    | 'banner_tablet'
    | 'banner_mobile'
    | 'special_desktop'
    | 'special_mobile'
    | 'special_banner'
    | 'special_banner_mobile'
    | 'category'
    | 'category_banner'
    | 'category_banner_mobile'
    | 'product'
    | 'variety'
    | 'raw';

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadTargetField, setUploadTargetField] = useState<UploadTarget | null>(null);
  const [uploadVarietyIdx, setUploadVarietyIdx] = useState<number | null>(null);

  const [cropState, setCropState] = useState<{
    open: boolean;
    targetField: UploadTarget;
    varietyIndex: number | null;
    sourceFile: File | null;
    sourceUrl: string | null;
    spec: CropSpec;
  } | null>(null);

  // Toast Helper
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  // Restore session
  useEffect(() => {
    try {
      const savedToken = localStorage.getItem('visasra_dev_token');
      const savedEmail = localStorage.getItem('visasra_dev_email');
      if (savedToken && savedEmail) {
        setAuthToken(savedToken);
        setFounderEmail(savedEmail);
      }
    } catch {}
  }, []);

  // Fetch Core Data when logged in
  const loadAllData = async () => {
    invalidateCatalogCache();
    setDataLoading(true);
    try {
      const headers = { Authorization: `Bearer ${authToken}` };

      const [resBanners, resSpecial, resCategories, resProducts, resMedia] = await Promise.all([
        fetch('/api/dev/banners', { headers }),
        fetch('/api/dev/special-categories', { headers }),
        fetch('/api/dev/categories', { headers }),
        fetch('/api/dev/products', { headers }),
        fetch('/api/dev/media', { headers }),
      ]);

      if (resBanners.ok) {
        const d = await resBanners.json();
        setBanners(d.banners || []);
      }
      if (resSpecial.ok) {
        const d = await resSpecial.json();
        setSpecialCategories(d.specialCategories || []);
      }
      if (resCategories.ok) {
        const d = await resCategories.json();
        setCategories(d.categories || []);
      }
      if (resProducts.ok) {
        const d = await resProducts.json();
        setProducts(d.products || []);
      }
      if (resMedia.ok) {
        const d = await resMedia.json();
        setMedia(d.media || []);
      }
    } catch {
      showToast('Failed to load portal data. Check connection.', 'error');
    } finally {
      setDataLoading(false);
    }
  };

  useEffect(() => {
    if (authToken) {
      loadAllData();
    }
  }, [authToken]);

  // Auth Handlers
  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!founderEmail.trim()) {
      setAuthError('Please enter your founder email');
      return;
    }
    setAuthLoading(true);
    setAuthError('');
    try {
      const res = await fetch('/api/dev/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_otp', email: founderEmail.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Failed to send access code');
        return;
      }
      setLoginStep('otp');
      showToast(data.message || 'Verification code sent to your email!');
    } catch {
      setAuthError('Network error. Check connection.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpInput.trim()) {
      setAuthError('Please enter the 6-digit access code');
      return;
    }
    setAuthLoading(true);
    setAuthError('');
    try {
      const res = await fetch('/api/dev/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify_otp', email: founderEmail.trim(), otp: otpInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Invalid or expired code');
        return;
      }
      setAuthToken(data.token);
      localStorage.setItem('visasra_dev_token', data.token);
      localStorage.setItem('visasra_dev_email', data.email);
      showToast('Welcome to Visasra Master Dev Studio!');
    } catch {
      setAuthError('Verification failed. Try again.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    setAuthToken(null);
    localStorage.removeItem('visasra_dev_token');
    localStorage.removeItem('visasra_dev_email');
    setLoginStep('email');
    setOtpInput('');
  };

  const getCropSpecForTarget = (target: UploadTarget): CropSpec => {
    if (target === 'banner_desktop' || target === 'category_banner' || target === 'special_banner') {
      return CROP_SPECS.banner_desktop;
    }
    if (target === 'banner_tablet') {
      return CROP_SPECS.banner_tablet;
    }
    if (target === 'banner_mobile' || target === 'category_banner_mobile' || target === 'special_banner_mobile') {
      return CROP_SPECS.banner_mobile;
    }
    return CROP_SPECS.card;
  };

  const applyUploadedUrl = (target: UploadTarget, uploadedUrl: string, vIdx?: number | null) => {
    if (target === 'banner_desktop') {
      setBannerForm(prev => ({ ...prev, desktopImage: uploadedUrl }));
    } else if (target === 'banner_tablet') {
      setBannerForm(prev => ({ ...prev, tabletImage: uploadedUrl }));
    } else if (target === 'banner_mobile') {
      setBannerForm(prev => ({ ...prev, mobileImage: uploadedUrl }));
    } else if (target === 'special_desktop') {
      setSpecialForm(prev => ({ ...prev, image: uploadedUrl }));
    } else if (target === 'special_mobile') {
      setSpecialForm(prev => ({ ...prev, mobileImage: uploadedUrl }));
    } else if (target === 'special_banner') {
      setSpecialForm(prev => ({ ...prev, bannerImage: uploadedUrl }));
    } else if (target === 'special_banner_mobile') {
      setSpecialForm(prev => ({ ...prev, bannerMobileImage: uploadedUrl }));
    } else if (target === 'category') {
      setCategoryForm(prev => ({ ...prev, image: uploadedUrl }));
    } else if (target === 'category_banner') {
      setCategoryForm(prev => ({ ...prev, bannerImage: uploadedUrl }));
    } else if (target === 'category_banner_mobile') {
      setCategoryForm(prev => ({ ...prev, bannerMobileImage: uploadedUrl }));
    } else if (target === 'product') {
      setProductForm(prev => ({ ...prev, image: uploadedUrl }));
    } else if (target === 'variety' && typeof vIdx === 'number') {
      setProductForm(prev => {
        const updated = [...prev.types];
        if (updated[vIdx]) {
          updated[vIdx] = { ...updated[vIdx], image: uploadedUrl };
        }
        return { ...prev, types: updated };
      });
    } else if (target === 'raw') {
      navigator.clipboard.writeText(uploadedUrl);
      showToast('✓ Image cropped, uploaded & URL copied!');
      loadAllData();
      return;
    }
    showToast('✓ Image cropped & saved!');
  };

  // File Selection -> Opens Interactive Crop & Drag Studio
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !uploadTargetField) return;

    setCropState({
      open: true,
      targetField: uploadTargetField,
      varietyIndex: uploadVarietyIdx,
      sourceFile: file,
      sourceUrl: null,
      spec: getCropSpecForTarget(uploadTargetField),
    });

    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const triggerUploadFor = (target: UploadTarget, varietyIndex?: number) => {
    setUploadTargetField(target);
    setUploadVarietyIdx(typeof varietyIndex === 'number' ? varietyIndex : null);
    fileInputRef.current?.click();
  };

  const openCropForExistingUrl = (target: UploadTarget, url: string, varietyIndex?: number) => {
    if (!url || !url.trim()) {
      showToast('Enter or upload an image first to crop/reposition', 'error');
      return;
    }
    setCropState({
      open: true,
      targetField: target,
      varietyIndex: typeof varietyIndex === 'number' ? varietyIndex : null,
      sourceFile: null,
      sourceUrl: url.trim(),
      spec: getCropSpecForTarget(target),
    });
  };

  // Special Category Operations
  const handleOpenSpecialModal = (special?: SpecialCategory) => {
    if (special) {
      setEditingSpecial(special);
      // Determine initial categoryIds
      const initialCatIds = special.categoryIds || categories.filter(c => {
        if (!c.group) return false;
        const groups = c.group.split(',').map(g => g.trim().toLowerCase());
        return groups.includes(special.slug.toLowerCase());
      }).map(c => c.id);

      setSpecialForm({
        title: special.title,
        slug: special.slug,
        tagline: special.tagline,
        buttonText: special.buttonText || 'Explore →',
        linkUrl: special.linkUrl || `/categories?filter=${special.slug}`,
        image: special.image,
        mobileImage: special.mobileImage || '',
        bannerImage: special.bannerImage || '',
        bannerMobileImage: special.bannerMobileImage || '',
        bgGradient: special.bgGradient || 'linear-gradient(135deg, #F59E0B 0%, #D97706 50%, #B45309 100%)',
        sort: special.sort,
        isActive: special.isActive,
        categoryIds: initialCatIds,
      });
    } else {
      setEditingSpecial(null);
      setSpecialForm({
        title: '',
        slug: '',
        tagline: '',
        buttonText: 'Explore →',
        linkUrl: '',
        image: '',
        mobileImage: '',
        bannerImage: '',
        bannerMobileImage: '',
        bgGradient: 'linear-gradient(135deg, #F59E0B 0%, #D97706 50%, #B45309 100%)',
        sort: specialCategories.length + 1,
        isActive: true,
        categoryIds: [],
      });
    }
    setSpecialCategorySearch('');
    setSpecialModalOpen(true);
  };

  const handleSaveSpecial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!specialForm.title.trim() || !specialForm.image.trim()) {
      showToast('Title and desktop image are required', 'error');
      return;
    }

    try {
      const method = editingSpecial ? 'PUT' : 'POST';
      const body = editingSpecial ? { id: editingSpecial.id, ...specialForm } : specialForm;

      const res = await fetch('/api/dev/special-categories', {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const d = await res.json();
        showToast(d.error || 'Failed to save special category', 'error');
        return;
      }

      showToast(editingSpecial ? '✓ Special category updated live!' : '✓ Special category created live!');
      setSpecialModalOpen(false);
      setEditingSpecial(null);
      loadAllData();
    } catch {
      showToast('Network error saving special category', 'error');
    }
  };

  const handleToggleSpecialActive = async (sc: SpecialCategory) => {
    const nextActive = !sc.isActive;
    // Optimistic UI update
    setSpecialCategories(prev => prev.map(item => item.id === sc.id ? { ...item, isActive: nextActive } : item));
    try {
      const res = await fetch('/api/dev/special-categories', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ id: sc.id, isActive: nextActive }),
      });
      if (res.ok) {
        showToast(`✓ Marked "${sc.title}" as ${nextActive ? 'Active Live' : 'Inactive'}`);
        loadAllData();
      } else {
        const d = await res.json().catch(() => ({}));
        showToast(d.error || 'Failed to update status', 'error');
        loadAllData();
      }
    } catch {
      showToast('Failed to update status', 'error');
      loadAllData();
    }
  };

  const handleDeleteSpecial = async (sc: SpecialCategory) => {
    if (!confirm(`Permanently delete special category "${sc.title}"?\n\nAssigned store categories will be unlinked back to general catalog.`)) return;
    // Optimistic UI update
    setSpecialCategories(prev => prev.filter(item => item.id !== sc.id));
    try {
      const res = await fetch(`/api/dev/special-categories?id=${sc.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        showToast(`✓ Special category "${sc.title}" deleted live`);
        loadAllData();
      } else {
        const d = await res.json().catch(() => ({}));
        showToast(d.error || 'Failed to delete special category', 'error');
        loadAllData();
      }
    } catch {
      showToast('Network error deleting special category', 'error');
      loadAllData();
    }
  };

  // Banner Operations
  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bannerForm.title.trim() || !bannerForm.desktopImage.trim()) {
      showToast('Title and Desktop Image are required', 'error');
      return;
    }

    try {
      const method = editingBanner ? 'PUT' : 'POST';
      const body = editingBanner ? { id: editingBanner.id, ...bannerForm } : bannerForm;

      const res = await fetch('/api/dev/banners', {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const d = await res.json();
        showToast(d.error || 'Failed to save banner', 'error');
        return;
      }

      invalidateCatalogCache();
      showToast(editingBanner ? '✓ Banner updated successfully!' : '✓ New banner created live!');
      setBannerModalOpen(false);
      setEditingBanner(null);
      loadAllData();
    } catch {
      showToast('Network error saving banner', 'error');
    }
  };

  const handleToggleBannerActive = async (banner: Banner) => {
    try {
      const res = await fetch('/api/dev/banners', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ id: banner.id, isActive: !banner.isActive }),
      });
      if (res.ok) {
        invalidateCatalogCache();
        showToast(`Banner marked ${!banner.isActive ? 'Active' : 'Inactive'}`);
        loadAllData();
      }
    } catch {
      showToast('Failed to toggle banner', 'error');
    }
  };

  const handleDeleteBanner = async (id: string, title: string) => {
    if (!confirm(`Permanently delete banner "${title}"?`)) return;
    try {
      const res = await fetch(`/api/dev/banners?id=${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        invalidateCatalogCache();
        showToast('✓ Banner deleted');
        loadAllData();
      }
    } catch {
      showToast('Failed to delete banner', 'error');
    }
  };

  // Category Operations
  const handleOpenCategoryModal = (cat?: Category, defaultGroup?: string) => {
    if (cat) {
      setEditingCategory(cat);
      setCategoryForm({
        name: cat.name,
        slug: cat.slug,
        image: cat.image,
        bannerImage: cat.bannerImage || '',
        bannerMobileImage: cat.bannerMobileImage || '',
        group: cat.group || 'general',
        sort: cat.sort,
      });
    } else {
      setEditingCategory(null);
      setCategoryForm({
        name: '',
        slug: '',
        image: '',
        bannerImage: '',
        bannerMobileImage: '',
        group: defaultGroup || 'general',
        sort: categories.length + 1,
      });
    }
    setCategoryModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryForm.name.trim() || !categoryForm.image.trim()) {
      showToast('Category name and image URL are required', 'error');
      return;
    }

    try {
      const method = editingCategory ? 'PUT' : 'POST';
      const body = editingCategory ? { id: editingCategory.id, ...categoryForm } : categoryForm;

      const res = await fetch('/api/dev/categories', {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const d = await res.json();
        showToast(d.error || 'Failed to save category', 'error');
        return;
      }

      showToast(editingCategory ? '✓ Category updated live!' : '✓ New category created live!');
      setCategoryModalOpen(false);
      setEditingCategory(null);
      loadAllData();
    } catch {
      showToast('Network error saving category', 'error');
    }
  };

  const handleDeleteCategory = async (cat: Category) => {
    if (!confirm(`⚠️ DANGER: Delete category "${cat.name}" and all its products? This cannot be undone.`)) return;
    try {
      const res = await fetch(`/api/dev/categories?id=${cat.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        showToast('✓ Category deleted');
        loadAllData();
      }
    } catch {
      showToast('Failed to delete category', 'error');
    }
  };

  // Product Operations
  const handleOpenProductModal = (prod?: Product, defaultCategoryId?: string) => {
    setProductCategorySearch('');
    if (prod) {
      setEditingProduct(prod);
      const linkedIds = Array.isArray(prod.categoryIds) && prod.categoryIds.length > 0
        ? Array.from(new Set([prod.categoryId, ...prod.categoryIds].filter(Boolean)))
        : [prod.categoryId];
      setProductForm({
        name: prod.name,
        categoryId: prod.categoryId,
        categoryIds: linkedIds,
        estMin: prod.estMin,
        estMax: prod.estMax,
        price: prod.price || prod.estMin,
        unit: prod.unit || 'piece',
        image: prod.image,
        tag: prod.tag || '',
        description: prod.description || '',
        types: Array.isArray(prod.types) ? prod.types.map(t => ({
          name: t.name || '',
          mid: Number(t.mid) || prod.estMin,
          high: Number(t.high) || prod.estMax,
          image: t.image || '',
        })) : [],
      });
    } else {
      setEditingProduct(null);
      const initCatId = defaultCategoryId || (categories[0]?.id || '');
      setProductForm({
        name: '',
        categoryId: initCatId,
        categoryIds: initCatId ? [initCatId] : [],
        estMin: 500,
        estMax: 1500,
        price: 500,
        unit: 'piece',
        image: '',
        tag: '',
        description: '',
        types: [],
      });
    }
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productForm.name.trim() || !productForm.categoryId || !productForm.image.trim()) {
      showToast('Product name, primary category, and image are required', 'error');
      return;
    }

    try {
      const mergedCategoryIds = Array.from(
        new Set([productForm.categoryId, ...productForm.categoryIds].filter(Boolean))
      );
      const payload = { ...productForm, categoryIds: mergedCategoryIds };
      const method = editingProduct ? 'PUT' : 'POST';
      const body = editingProduct ? { id: editingProduct.id, ...payload } : payload;

      const res = await fetch('/api/dev/products', {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const d = await res.json();
        showToast(d.error || 'Failed to save product', 'error');
        return;
      }

      showToast(editingProduct ? '✓ Product updated live across all selected categories!' : '✓ Product created live!');
      setProductModalOpen(false);
      setEditingProduct(null);
      loadAllData();
    } catch {
      showToast('Network error saving product', 'error');
    }
  };

  const handleDeleteProduct = async (prod: Product) => {
    if (!confirm(`Delete product "${prod.name}"?`)) return;
    try {
      const res = await fetch(`/api/dev/products?id=${prod.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        showToast('✓ Product deleted');
        loadAllData();
      }
    } catch {
      showToast('Failed to delete product', 'error');
    }
  };

  // Filtered Products (matches primary OR any cross-linked category)
  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      const matchCat =
        selectedCatFilter === 'all' ||
        p.categoryId === selectedCatFilter ||
        (Array.isArray(p.categoryIds) && p.categoryIds.includes(selectedCatFilter));
      const matchSearch = !searchQuery || p.name.toLowerCase().includes(searchQuery.toLowerCase());
      return matchCat && matchSearch;
    });
  }, [products, selectedCatFilter, searchQuery]);

  // Filtered Media
  const filteredMedia = useMemo(() => {
    return media.filter(m => {
      const matchType = mediaTypeFilter === 'all' || m.type === mediaTypeFilter;
      const matchSearch = !searchQuery || m.title.toLowerCase().includes(searchQuery.toLowerCase());
      return matchType && matchSearch;
    });
  }, [media, mediaTypeFilter, searchQuery]);

  // Hidden File Input for All Uploads
  const renderHiddenFileInput = () => (
    <input
      type="file"
      ref={fileInputRef}
      onChange={handleFileUpload}
      accept="image/png,image/jpeg,image/webp,image/gif"
      style={{ display: 'none' }}
    />
  );

  // -------------------------------------------------------------
  // RENDER: LOGIN SCREEN (Founder Email + OTP)
  // -------------------------------------------------------------
  if (!authToken) {
    return (
      <div style={{ minHeight: '100vh', background: '#070F1E', color: '#F8FAFC', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, fontFamily: 'Plus Jakarta Sans, sans-serif' }}>
        <div style={{ width: '100%', maxWidth: 440, background: '#0E1B33', borderRadius: 20, padding: '40px 32px', border: '1px solid #1E3A66', boxShadow: '0 20px 40px rgba(0,0,0,0.5)' }}>
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, background: 'rgba(56, 189, 248, 0.1)', color: '#38BDF8', padding: '6px 14px', borderRadius: 20, fontSize: 12, fontWeight: 700, marginBottom: 12, border: '1px solid rgba(56, 189, 248, 0.2)' }}>
              ⚡ VISASRA DEV STUDIO
            </div>
            <h1 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 6px', color: '#FFFFFF', letterSpacing: '-0.5px' }}>
              Master Studio Access
            </h1>
            <p style={{ fontSize: 13, color: '#94A3B8', margin: 0 }}>
              Founder-only catalog, banner &amp; asset management console
            </p>
          </div>

          {authError && (
            <div style={{ background: 'rgba(239, 68, 68, 0.15)', border: '1px solid #EF4444', color: '#FCA5A5', padding: '10px 14px', borderRadius: 10, fontSize: 13, marginBottom: 20, textAlign: 'center' }}>
              {authError}
            </div>
          )}

          {loginStep === 'email' ? (
            <form onSubmit={handleSendOtp}>
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#94A3B8', marginBottom: 8, textTransform: 'uppercase' }}>
                  Founder Email
                </label>
                <input
                  type="email"
                  value={founderEmail}
                  onChange={(e) => setFounderEmail(e.target.value)}
                  placeholder="hareharannagula@gmail.com"
                  required
                  style={{ width: '100%', padding: '14px 16px', borderRadius: 12, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 15, outline: 'none', boxSizing: 'border-box' }}
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                style={{ width: '100%', padding: '14px', borderRadius: 12, background: 'linear-gradient(135deg, #0284C7 0%, #0369A1 100%)', color: '#FFFFFF', border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer', transition: 'opacity 0.2s' }}
              >
                {authLoading ? 'Sending Security Code...' : 'Send Access Code →'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp}>
              <div style={{ marginBottom: 20 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <label style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase' }}>
                    6-Digit Access Code
                  </label>
                  <button
                    type="button"
                    onClick={() => { setLoginStep('email'); setAuthError(''); }}
                    style={{ background: 'none', border: 'none', color: '#38BDF8', fontSize: 12, cursor: 'pointer', padding: 0 }}
                  >
                    Change Email
                  </button>
                </div>
                <input
                  type="text"
                  maxLength={6}
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="123456"
                  required
                  style={{ width: '100%', padding: '14px 16px', borderRadius: 12, background: '#070F1E', border: '1px solid #38BDF8', color: '#FFFFFF', fontSize: 24, letterSpacing: 8, textAlign: 'center', outline: 'none', boxSizing: 'border-box', fontWeight: 800 }}
                />
                <p style={{ fontSize: 12, color: '#64748B', marginTop: 8, textAlign: 'center' }}>
                  Sent to <b>{founderEmail}</b>
                </p>
              </div>

              <button
                type="submit"
                disabled={authLoading}
                style={{ width: '100%', padding: '14px', borderRadius: 12, background: 'linear-gradient(135deg, #0284C7 0%, #0369A1 100%)', color: '#FFFFFF', border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}
              >
                {authLoading ? 'Verifying...' : 'Unlock Dev Studio 🔓'}
              </button>
            </form>
          )}

          <div style={{ textAlign: 'center', marginTop: 24, fontSize: 11, color: '#475569' }}>
            🔒 Confidential Master Console &bull; Visasra Technologies
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // RENDER: MASTER STUDIO COCKPIT (AUTHENTICATED)
  // -------------------------------------------------------------
  return (
    <div style={{ minHeight: '100vh', background: '#070F1E', color: '#F8FAFC', fontFamily: 'Plus Jakarta Sans, sans-serif' }}>
      {renderHiddenFileInput()}

      {/* Studio Header Bar */}
      <header style={{ background: '#0B1528', borderBottom: '1px solid #1E3A66', padding: '14px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, position: 'sticky', top: 0, zIndex: 40 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#22C55E', boxShadow: '0 0 10px #22C55E' }} />
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#FFFFFF', letterSpacing: '-0.3px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>VISASRA MASTER STUDIO</span>
              <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 12, background: 'rgba(56, 189, 248, 0.15)', color: '#38BDF8', fontWeight: 800 }}>
                /dev console
              </span>
            </div>
            <div style={{ fontSize: 11, color: '#64748B' }}>
              Connected as <b>{founderEmail}</b> &bull; Live Database Mode
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            onClick={() => triggerUploadFor('raw')}
            disabled={uploadingImage}
            style={{ padding: '8px 14px', borderRadius: 8, background: '#1E3A66', color: '#FFFFFF', border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            {uploadingImage ? 'Uploading...' : '☁️ Quick Upload Media'}
          </button>
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            style={{ padding: '8px 14px', borderRadius: 8, background: 'rgba(255,255,255,0.06)', color: '#BAE6FD', textDecoration: 'none', fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            Open Store ↗
          </a>
          <button
            onClick={handleLogout}
            style={{ padding: '8px 14px', borderRadius: 8, background: 'rgba(239, 68, 68, 0.15)', color: '#FCA5A5', border: '1px solid rgba(239, 68, 68, 0.3)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
          >
            Exit Studio
          </button>
        </div>
      </header>

      {/* Studio Navigation Tabs */}
      <nav style={{ background: '#0E1B33', borderBottom: '1px solid #1E3A66', padding: '0 24px', display: 'flex', gap: 6, overflowX: 'auto' }}>
        {[
          { id: 'banners', label: `🖼️ Banners & Promos (${banners.length})` },
          { id: 'special', label: `🌟 Special Collections (${specialCategories.length})` },
          { id: 'categories', label: `📂 Standard Categories (${categories.length})` },
          { id: 'products', label: `🛍️ Products (${products.length})` },
          { id: 'media', label: `📸 All Images Gallery (${media.length})` },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            style={{
              padding: '16px 20px',
              background: 'none',
              border: 'none',
              borderBottom: activeTab === tab.id ? '3px solid #38BDF8' : '3px solid transparent',
              color: activeTab === tab.id ? '#38BDF8' : '#94A3B8',
              fontSize: 13.5,
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'all 0.15s ease',
            }}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {/* Main Studio Body */}
      <main style={{ padding: '24px', maxWidth: 1400, margin: '0 auto' }}>
        {dataLoading && (
          <div style={{ textAlign: 'center', padding: '20px', color: '#38BDF8', fontSize: 14, fontWeight: 700 }}>
            Syncing live database with Supabase...
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* TAB 1: BANNERS & HERO PROMOS (LAPTOP & MOBILE DUAL PREVIEW) */}
        {/* ------------------------------------------------------------- */}
        {activeTab === 'banners' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 4px', color: '#FFFFFF' }}>
                  Homepage Banners &amp; Visual Promos
                </h2>
                <p style={{ fontSize: 13, color: '#94A3B8', margin: 0 }}>
                  Configure Laptop, Tablet, and Mobile crops separately so nothing clips across screen sizes.
                </p>
              </div>
              <button
                onClick={() => {
                  setEditingBanner(null);
                  setBannerForm({ title: '', desktopImage: '', tabletImage: '', mobileImage: '', linkUrl: '', isActive: true, sortOrder: banners.length, tag: '' });
                  setBannerModalOpen(true);
                }}
                style={{ padding: '10px 18px', borderRadius: 10, background: '#0284C7', color: '#FFFFFF', border: 'none', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8 }}
              >
                + Add New Banner
              </button>
            </div>

            {/* Quick Reference Banner Ratios & Dimensions Bar */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 20 }}>
              <div style={{ background: '#0E1B33', border: '1px solid #1E3A66', borderRadius: 12, padding: '12px 14px' }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>💻 Laptop / Desktop (≥ 1280px)</div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#FFFFFF', marginTop: 3 }}>16:5 Ratio · 1600 × 500 px</div>
                <div style={{ fontSize: 11.5, color: '#94A3B8', marginTop: 2 }}>Rendered height: 290px (widescreen hero)</div>
              </div>
              <div style={{ background: '#0E1B33', border: '1px solid #1E3A66', borderRadius: 12, padding: '12px 14px' }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: '#FBBF24', textTransform: 'uppercase' }}>📱 Tablet / iPad (720px – 1279px)</div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#FFFFFF', marginTop: 3 }}>13:5 (2.6:1) Ratio · 1200 × 460 px</div>
                <div style={{ fontSize: 11.5, color: '#94A3B8', marginTop: 2 }}>Rendered height: 275px on tablet layout</div>
              </div>
              <div style={{ background: '#0E1B33', border: '1px solid #1E3A66', borderRadius: 12, padding: '12px 14px' }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: '#34D399', textTransform: 'uppercase' }}>📲 Mobile Phone (≤ 719px)</div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#FFFFFF', marginTop: 3 }}>2:1 Ratio · 900 × 450 px</div>
                <div style={{ fontSize: 11.5, color: '#94A3B8', marginTop: 2 }}>Rendered height: 255–270px on phones</div>
              </div>
            </div>

            {banners.length === 0 ? (
              <div style={{ background: '#0E1B33', borderRadius: 16, padding: '60px 20px', textAlign: 'center', border: '1px solid #1E3A66' }}>
                <div style={{ fontSize: 40, marginBottom: 12 }}>🖼️</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#FFFFFF', marginBottom: 6 }}>No Dynamic Banners Configured Yet</div>
                <p style={{ fontSize: 13, color: '#94A3B8', maxWidth: 440, margin: '0 auto 20px' }}>
                  Click &quot;Add New Banner&quot; above to upload your first widescreen laptop and mobile banners.
                </p>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(460px, 1fr))', gap: 24 }}>
                {banners.map((b) => (
                  <div key={b.id} style={{ background: '#0E1B33', borderRadius: 16, border: b.isActive ? '1px solid #1E3A66' : '1px dashed #334155', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                    {/* Dual Preview Box: Laptop Top, Mobile Beside */}
                    <div style={{ position: 'relative', background: '#070F1E', borderBottom: '1px solid #1E3A66', height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                      <img
                        src={b.desktopImage}
                        alt={b.title}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                      <div style={{ position: 'absolute', top: 12, left: 12, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <span style={{ background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(4px)', color: '#38BDF8', fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 6 }}>
                          💻 16:5 Laptop
                        </span>
                        {b.tabletImage && (
                          <span style={{ background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(4px)', color: '#FBBF24', fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 6 }}>
                            ✓ Tablet 13:5
                          </span>
                        )}
                        {b.mobileImage && (
                          <span style={{ background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(4px)', color: '#34D399', fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 6 }}>
                            ✓ Mobile 2:1
                          </span>
                        )}
                      </div>
                      <div style={{ position: 'absolute', top: 12, right: 12, display: 'flex', gap: 6 }}>
                        {b.tag && (
                          <span style={{ background: '#F59E0B', color: '#000', fontSize: 10, fontWeight: 800, padding: '3px 8px', borderRadius: 6, textTransform: 'uppercase' }}>
                            {b.tag}
                          </span>
                        )}
                        <span style={{ background: b.isActive ? '#22C55E' : '#64748B', color: '#fff', fontSize: 10, fontWeight: 800, padding: '3px 8px', borderRadius: 6 }}>
                          {b.isActive ? 'ACTIVE' : 'OFFLINE'}
                        </span>
                      </div>

                      {/* Small mobile preview overlay */}
                      {b.mobileImage && (
                        <div style={{ position: 'absolute', bottom: 10, right: 10, width: 60, height: 90, borderRadius: 8, overflow: 'hidden', border: '2px solid #38BDF8', boxShadow: '0 4px 10px rgba(0,0,0,0.6)' }} title="Mobile Crop Preview">
                          <img src={b.mobileImage} alt="Mobile preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        </div>
                      )}
                    </div>

                    {/* Banner Info & Actions */}
                    <div style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div>
                          <h3 style={{ fontSize: 16, fontWeight: 800, color: '#FFFFFF', margin: '0 0 4px' }}>{b.title}</h3>
                          <div style={{ fontSize: 12, color: '#94A3B8' }}>
                            Link: <code style={{ color: '#38BDF8' }}>{b.linkUrl || 'None'}</code>
                          </div>
                        </div>
                        <span style={{ fontSize: 12, color: '#64748B', fontWeight: 600 }}>#{b.sortOrder}</span>
                      </div>

                      <div style={{ marginTop: 'auto', paddingTop: 14, borderTop: '1px solid #1E3A66', display: 'flex', gap: 8, justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            onClick={() => handleToggleBannerActive(b)}
                            style={{ padding: '6px 12px', borderRadius: 8, background: b.isActive ? 'rgba(239, 68, 68, 0.15)' : 'rgba(34, 197, 94, 0.15)', color: b.isActive ? '#FCA5A5' : '#86EFAC', border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                          >
                            {b.isActive ? 'Pause' : 'Activate'}
                          </button>
                          <button
                            onClick={() => {
                              setTheaterDevice('laptop');
                              setTheaterModal({ open: true, title: b.title, type: 'banner', data: b });
                            }}
                            style={{ padding: '6px 10px', borderRadius: 8, background: '#0369A1', color: '#FFFFFF', border: 'none', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            👁️ Preview
                          </button>
                        </div>

                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            onClick={() => {
                              setEditingBanner(b);
                              setBannerForm({
                                title: b.title,
                                desktopImage: b.desktopImage,
                                tabletImage: b.tabletImage || '',
                                mobileImage: b.mobileImage || '',
                                linkUrl: b.linkUrl || '',
                                isActive: b.isActive,
                                sortOrder: b.sortOrder,
                                tag: b.tag || '',
                              });
                              setBannerModalOpen(true);
                            }}
                            style={{ padding: '6px 12px', borderRadius: 8, background: '#1E3A66', color: '#FFFFFF', border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDeleteBanner(b.id, b.title)}
                            style={{ padding: '6px 12px', borderRadius: 8, background: 'rgba(239, 68, 68, 0.2)', color: '#EF4444', border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* TAB: SPECIAL CATEGORIES (FESTIVALS, EVENTS, CUSTOMIZATION) */}
        {/* ------------------------------------------------------------- */}
        {activeTab === 'special' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 4px', color: '#FFFFFF' }}>
                  🌟 Special Collections & Categories (Festivals, Events & Customization)
                </h2>
                <p style={{ fontSize: 13, color: '#94A3B8', margin: 0 }}>
                  Manage top banner cards featured above the category catalog with live multi-device preview.
                </p>
              </div>

              <button
                onClick={() => handleOpenSpecialModal()}
                style={{ padding: '10px 18px', borderRadius: 10, background: '#0284C7', color: '#FFFFFF', border: 'none', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8 }}
              >
                + Create Special Collection
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 20 }}>
              {specialCategories.map((sc) => (
                <div key={sc.id} style={{ background: '#0E1B33', borderRadius: 16, border: '1px solid #1E3A66', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                  {/* Proportional Collection Previews: 16:5 Header Banner + 4:4.4 Card */}
                  <div style={{ padding: '12px 14px 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ position: 'relative', width: '100%', aspectRatio: '16 / 5', borderRadius: 10, overflow: 'hidden', background: '#070F1E', border: '1px solid #1E3A66' }}>
                      <img
                        src={sc.bannerImage || sc.image || '/images/placeholders/placeholder-category.svg'}
                        alt={`${sc.title} header banner`}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (!target.src.includes('placeholder-category.svg')) {
                            target.src = '/images/placeholders/placeholder-category.svg';
                          }
                        }}
                      />
                      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 52%, rgba(5,15,30,0.78) 100%)' }} />
                      <div style={{ position: 'absolute', left: 10, bottom: 7, fontSize: 13, fontWeight: 800, color: '#fff', textShadow: '0 2px 6px rgba(0,0,0,0.7)' }}>
                        {sc.title}
                      </div>
                      <span style={{
                        position: 'absolute',
                        top: 6,
                        right: 6,
                        padding: '2px 7px',
                        borderRadius: 5,
                        fontSize: 9.5,
                        fontWeight: 800,
                        background: sc.isActive ? 'rgba(16, 185, 129, 0.92)' : 'rgba(239, 68, 68, 0.92)',
                        color: '#FFFFFF',
                      }}>
                        {sc.isActive ? '● Active' : '○ Inactive'}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ position: 'relative', width: 88, flexShrink: 0, aspectRatio: '4 / 4.4', borderRadius: 12, overflow: 'hidden', background: '#050B16', border: '1px solid #1E3A66' }}>
                        <img
                          src={sc.image || '/images/placeholders/placeholder-category.svg'}
                          alt={sc.title}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(0,0,0,0) 48%, rgba(10,25,47,0.72) 82%, rgba(5,15,30,0.92) 100%)' }} />
                        <div style={{ position: 'absolute', left: 7, right: 7, bottom: 6, fontSize: 10.5, fontWeight: 800, color: '#fff', lineHeight: 1.15 }}>
                          {sc.title}
                        </div>
                      </div>
                      <div style={{ fontSize: 11, color: '#94A3B8', lineHeight: 1.5 }}>
                        <div><strong style={{ color: '#38BDF8' }}>Banner (16:5):</strong> {sc.bannerImage ? 'Custom' : 'Card Fallback'}</div>
                        <div><strong style={{ color: '#34D399' }}>Card (4:4.4):</strong> Active</div>
                        <div><strong style={{ color: '#CBD5E1' }}>Mobile:</strong> {sc.mobileImage ? 'Custom' : 'Auto'}</div>
                      </div>
                    </div>
                  </div>

                  {/* Metadata & Controls */}
                  <div style={{ padding: 16, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                      <h3 style={{ fontSize: 16, fontWeight: 800, color: '#FFFFFF', margin: '0 0 6px' }}>{sc.title}</h3>
                      <div style={{ fontSize: 12, color: '#94A3B8', marginBottom: 4 }}>
                        Slug: <code style={{ color: '#38BDF8' }}>/categories?filter={sc.slug}</code>
                      </div>
                      <div style={{ fontSize: 12, color: '#94A3B8', marginBottom: 10 }}>
                        Sort Order: <span style={{ color: '#F1F5F9', fontWeight: 700 }}>#{sc.sort}</span>
                      </div>

                      {/* Linked Categories Pill Box */}
                      {(() => {
                        const linked = sc.assignedCategories && sc.assignedCategories.length > 0
                          ? sc.assignedCategories
                          : categories.filter(c => {
                              if (!c.group) return false;
                              const groups = c.group.split(',').map(g => g.trim().toLowerCase());
                              return groups.includes(sc.slug.toLowerCase());
                            });

                        return (
                          <div style={{ background: '#070F1E', padding: '8px 10px', borderRadius: 8, border: '1px solid #1E3A66', marginBottom: 12 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: linked.length > 0 ? 6 : 0 }}>
                              <span style={{ fontSize: 11, fontWeight: 700, color: '#38BDF8', textTransform: 'uppercase' }}>
                                📂 Linked Categories
                              </span>
                              <span style={{ fontSize: 10.5, fontWeight: 700, color: linked.length > 0 ? '#34D399' : '#F59E0B' }}>
                                {linked.length} linked
                              </span>
                            </div>
                            {linked.length > 0 ? (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                {linked.map(c => (
                                  <span
                                    key={c.id}
                                    style={{
                                      fontSize: 11,
                                      padding: '2px 7px',
                                      borderRadius: 5,
                                      background: '#1E3A66',
                                      color: '#E2E8F0',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 4,
                                    }}
                                  >
                                    <span>{c.name}</span>
                                    <span style={{ color: '#38BDF8', fontSize: 10 }}>({c.productCount || 0})</span>
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <div style={{ fontSize: 11, color: '#64748B', fontStyle: 'italic' }}>
                                No categories assigned yet. Click Edit to assign categories.
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', borderTop: '1px solid #1E3A66', paddingTop: 12 }}>
                      <button
                        onClick={() => handleOpenSpecialModal(sc)}
                        style={{ flex: 1, padding: '7px 12px', borderRadius: 8, background: '#0284C7', color: '#FFFFFF', border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                      >
                        ✏️ Edit &amp; Preview
                      </button>
                      <button
                        onClick={() => handleToggleSpecialActive(sc)}
                        style={{ padding: '7px 12px', borderRadius: 8, background: '#1E3A66', color: '#94A3B8', border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                      >
                        {sc.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        onClick={() => handleDeleteSpecial(sc)}
                        style={{ padding: '7px 12px', borderRadius: 8, background: 'rgba(239, 68, 68, 0.2)', color: '#EF4444', border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Delete
                      </button>
                    </div>

                    {/* Expand Hierarchy Manager Button */}
                    <button
                      type="button"
                      onClick={() => setExpandedSpecialHierarchy(expandedSpecialHierarchy === sc.id ? null : sc.id)}
                      style={{
                        marginTop: 10,
                        padding: '8px 12px',
                        borderRadius: 8,
                        background: expandedSpecialHierarchy === sc.id ? 'rgba(56, 189, 248, 0.2)' : '#070F1E',
                        border: expandedSpecialHierarchy === sc.id ? '1px solid #38BDF8' : '1px solid #1E3A66',
                        color: expandedSpecialHierarchy === sc.id ? '#38BDF8' : '#94A3B8',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span>🌲 Manage Subcategories &amp; Sub-Products</span>
                      </span>
                      <span>{expandedSpecialHierarchy === sc.id ? '▲ Close' : '▼ Manage'}</span>
                    </button>
                  </div>

                  {/* Expandable Hierarchy Section */}
                  {expandedSpecialHierarchy === sc.id && (() => {
                    const linkedCats = categories.filter(c => {
                      if (!c.group) return false;
                      const groups = c.group.split(',').map(g => g.trim().toLowerCase());
                      return groups.includes(sc.slug.toLowerCase());
                    });

                    return (
                      <div style={{ background: '#050B14', borderTop: '2px solid #38BDF8', padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, borderBottom: '1px solid #1E3A66', paddingBottom: 8 }}>
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 800, color: '#FFFFFF' }}>
                              Categories in {sc.title} ({linkedCats.length})
                            </div>
                            <div style={{ fontSize: 10.5, color: '#94A3B8' }}>
                              Separate from normal general catalog
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleOpenCategoryModal(undefined, sc.slug)}
                            style={{ padding: '5px 10px', borderRadius: 6, background: '#0284C7', color: '#FFFFFF', border: 'none', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                          >
                            + Add Category
                          </button>
                        </div>

                        {linkedCats.length === 0 ? (
                          <div style={{ textAlign: 'center', padding: '16px 8px', color: '#64748B' }}>
                            <div style={{ fontSize: 11.5, marginBottom: 8 }}>No categories in this special collection yet.</div>
                            <button
                              type="button"
                              onClick={() => handleOpenCategoryModal(undefined, sc.slug)}
                              style={{ padding: '5px 12px', borderRadius: 6, background: '#1E3A66', color: '#38BDF8', border: 'none', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                            >
                              + Create First Category
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {linkedCats.map(cat => {
                              const catProducts = products.filter(
                                p => p.categoryId === cat.id || (Array.isArray(p.categoryIds) && p.categoryIds.includes(cat.id))
                              );
                              return (
                                <div key={cat.id} style={{ background: '#0E1B33', borderRadius: 8, border: '1px solid #1E3A66', padding: 10 }}>
                                  {/* Category Header */}
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                      <img
                                        src={cat.image || '/images/placeholders/placeholder-category.svg'}
                                        alt={cat.name}
                                        style={{ width: 28, height: 28, borderRadius: 6, objectFit: 'cover' }}
                                      />
                                      <div>
                                        <div style={{ fontSize: 12.5, fontWeight: 800, color: '#FFFFFF' }}>{cat.name}</div>
                                        <div style={{ fontSize: 10, color: '#64748B' }}>
                                          Slug: <code>{cat.slug}</code> · {catProducts.length} sub-items
                                        </div>
                                      </div>
                                    </div>
                                    <div style={{ display: 'flex', gap: 5 }}>
                                      <button
                                        type="button"
                                        onClick={() => handleOpenProductModal(undefined, cat.id)}
                                        style={{ padding: '3px 8px', borderRadius: 5, background: '#0284C7', color: '#FFFFFF', border: 'none', fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}
                                      >
                                        + Add Sub-Item
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleOpenCategoryModal(cat)}
                                        style={{ padding: '3px 6px', borderRadius: 5, background: '#1E3A66', color: '#94A3B8', border: 'none', fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}
                                      >
                                        ✏️
                                      </button>
                                    </div>
                                  </div>

                                  {/* Subcategories / Products inside Category */}
                                  {catProducts.length > 0 ? (
                                    <div style={{ background: '#070F1E', borderRadius: 6, padding: 6, display: 'flex', flexDirection: 'column', gap: 5 }}>
                                      {catProducts.map(prod => {
                                        const prodVarieties = Array.isArray(prod.types) ? prod.types : [];
                                        return (
                                          <div
                                            key={prod.id}
                                            style={{
                                              display: 'flex',
                                              alignItems: 'center',
                                              justifyContent: 'space-between',
                                              padding: '5px 7px',
                                              borderRadius: 5,
                                              background: '#0E1B33',
                                              border: '1px solid #1E3A66',
                                              flexWrap: 'wrap',
                                              gap: 4,
                                            }}
                                          >
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                                              <img
                                                src={prod.image || '/images/placeholders/placeholder-item.svg'}
                                                alt={prod.name}
                                                style={{ width: 24, height: 24, borderRadius: 4, objectFit: 'cover' }}
                                              />
                                              <div>
                                                <div style={{ fontSize: 11.5, fontWeight: 700, color: '#FFFFFF' }}>{prod.name}</div>
                                                <div style={{ fontSize: 10, color: '#94A3B8' }}>
                                                  ₹{prod.estMin} – ₹{prod.estMax}
                                                  {prodVarieties.length > 0 && (
                                                    <span style={{ marginLeft: 6, color: '#38BDF8', fontWeight: 700 }}>
                                                      ({prodVarieties.length} varieties / sub-products)
                                                    </span>
                                                  )}
                                                </div>
                                              </div>
                                            </div>
                                            <div style={{ display: 'flex', gap: 4 }}>
                                              <button
                                                type="button"
                                                onClick={() => handleOpenProductModal(prod)}
                                                style={{ padding: '2px 6px', borderRadius: 4, background: '#1E3A66', color: '#38BDF8', border: 'none', fontSize: 10, fontWeight: 700, cursor: 'pointer' }}
                                              >
                                                ✏️ Varieties
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => handleDeleteProduct(prod)}
                                                style={{ padding: '2px 5px', borderRadius: 4, background: 'rgba(239, 68, 68, 0.2)', color: '#EF4444', border: 'none', fontSize: 10, fontWeight: 700, cursor: 'pointer' }}
                                              >
                                                ✕
                                              </button>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  ) : (
                                    <div style={{ fontSize: 10.5, color: '#64748B', fontStyle: 'italic', padding: '3px 4px' }}>
                                      No subcategories / products yet. Click &quot;+ Add Sub-Item&quot; above.
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* TAB 3: CATEGORIES & COLLECTIONS MANAGER */}
        {/* ------------------------------------------------------------- */}
        {activeTab === 'categories' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 4px', color: '#FFFFFF' }}>
                  Categories &amp; Seasonal Collections
                </h2>
                <p style={{ fontSize: 13, color: '#94A3B8', margin: 0 }}>
                  Manage store category cards and panoramic header banners with live multi-device preview.
                </p>
              </div>

              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                {/* View Filter Pill: Cards vs Banners vs Both */}
                <div style={{ display: 'inline-flex', background: '#0E1B33', borderRadius: 10, padding: 3, border: '1px solid #1E3A66' }}>
                  <button
                    type="button"
                    onClick={() => setStudioCategoryView('both')}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 7,
                      border: 'none',
                      background: studioCategoryView === 'both' ? '#0284C7' : 'none',
                      color: studioCategoryView === 'both' ? '#FFFFFF' : '#94A3B8',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    👁️ Both Views Together
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudioCategoryView('cards')}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 7,
                      border: 'none',
                      background: studioCategoryView === 'cards' ? '#0284C7' : 'none',
                      color: studioCategoryView === 'cards' ? '#FFFFFF' : '#94A3B8',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    🎴 Card Grid View
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudioCategoryView('banners')}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 7,
                      border: 'none',
                      background: studioCategoryView === 'banners' ? '#0284C7' : 'none',
                      color: studioCategoryView === 'banners' ? '#FFFFFF' : '#94A3B8',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    🖼️ Header Banners View
                  </button>
                </div>

                <button
                  onClick={() => handleOpenCategoryModal()}
                  style={{ padding: '10px 18px', borderRadius: 10, background: '#0284C7', color: '#FFFFFF', border: 'none', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8 }}
                >
                  + Create New Category
                </button>
              </div>
            </div>

            {/* Filter Pills for Categories */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setCategoryGroupFilter('all')}
                style={{
                  padding: '6px 14px',
                  borderRadius: 8,
                  border: 'none',
                  background: categoryGroupFilter === 'all' ? '#0284C7' : '#0E1B33',
                  color: categoryGroupFilter === 'all' ? '#FFFFFF' : '#94A3B8',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                All Categories ({categories.length})
              </button>
              <button
                type="button"
                onClick={() => setCategoryGroupFilter('general')}
                style={{
                  padding: '6px 14px',
                  borderRadius: 8,
                  border: 'none',
                  background: categoryGroupFilter === 'general' ? '#0284C7' : '#0E1B33',
                  color: categoryGroupFilter === 'general' ? '#FFFFFF' : '#94A3B8',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                📦 Standard Catalog ({categories.filter(c => !c.group || c.group === 'general').length})
              </button>
              {specialCategories.map(sc => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setCategoryGroupFilter(sc.slug)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 8,
                    border: 'none',
                    background: categoryGroupFilter === sc.slug ? '#0284C7' : '#0E1B33',
                    color: categoryGroupFilter === sc.slug ? '#FFFFFF' : '#94A3B8',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  🌟 {sc.title} ({categories.filter(c => c.group && c.group.split(',').map(s=>s.trim().toLowerCase()).includes(sc.slug.toLowerCase())).length})
                </button>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: studioCategoryView === 'banners' ? 'repeat(auto-fill, minmax(360px, 1fr))' : 'repeat(auto-fill, minmax(290px, 1fr))', gap: 20 }}>
              {categories
                .filter(c => {
                  if (categoryGroupFilter === 'all') return true;
                  if (categoryGroupFilter === 'general') return !c.group || c.group === 'general';
                  return c.group && c.group.split(',').map(s => s.trim().toLowerCase()).includes(categoryGroupFilter.toLowerCase());
                })
                .map((c) => (
                <div key={c.id} style={{ background: '#0E1B33', borderRadius: 16, border: '1px solid #1E3A66', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                  {/* BOTH VIEWS TOGETHER (True 16:5 Header Banner + True 4:4.4 Card Thumbnail) */}
                  {studioCategoryView === 'both' && (
                    <div style={{ padding: '12px 14px 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {/* Top: Header Banner Section (exact 16:5 live ratio) */}
                      <div style={{ position: 'relative', width: '100%', aspectRatio: '16 / 5', background: '#070F1E', borderRadius: 10, overflow: 'hidden', border: '1px solid #1E3A66' }}>
                        <img src={c.bannerImage || c.image} alt={`${c.name} banner`} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 52%, rgba(5,15,30,0.78) 100%)' }} />
                        <div style={{ position: 'absolute', left: 10, bottom: 7, fontSize: 13, fontWeight: 800, color: '#fff', textShadow: '0 2px 6px rgba(0,0,0,0.7)' }}>
                          {c.name}
                        </div>
                        <span style={{ position: 'absolute', top: 6, right: 6, background: c.bannerImage ? 'rgba(16,185,129,0.9)' : 'rgba(100,116,139,0.85)', color: '#fff', fontSize: 9, fontWeight: 800, padding: '2px 6px', borderRadius: 4 }}>
                          {c.bannerImage ? '16:5 Banner' : 'Auto Fallback'}
                        </span>
                      </div>
                      {/* Bottom: Exact 4:4.4 Store Grid Card Thumbnail */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div style={{ position: 'relative', width: 92, flexShrink: 0, aspectRatio: '4 / 4.4', background: '#050B16', borderRadius: 12, overflow: 'hidden', border: '1px solid #1E3A66' }}>
                          <img src={c.image} alt={`${c.name} card`} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(0,0,0,0) 48%, rgba(10,25,47,0.72) 82%, rgba(5,15,30,0.92) 100%)' }} />
                          <div style={{ position: 'absolute', left: 7, right: 7, bottom: 6, fontSize: 10.5, fontWeight: 800, color: '#fff', lineHeight: 1.15 }}>
                            {c.name}
                          </div>
                        </div>
                        <div style={{ fontSize: 11, color: '#94A3B8', lineHeight: 1.55 }}>
                          <div><strong style={{ color: '#34D399' }}>Store Card:</strong> 4 : 4.4 (800×880)</div>
                          <div><strong style={{ color: '#38BDF8' }}>Products:</strong> {c.productCount} items</div>
                          <div><strong style={{ color: '#CBD5E1' }}>Mobile Crop:</strong> {c.bannerMobileImage ? '2:1 Set' : 'Laptop Fallback'}</div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* CARDS VIEW ONLY */}
                  {studioCategoryView === 'cards' && (
                    <div
                      className="cat-tile home-cat"
                      style={{
                        aspectRatio: '4 / 4.4',
                        borderRadius: '16px 16px 0 0',
                        cursor: 'default',
                      }}
                    >
                      <img src={c.image} alt={c.name} className="cat-tile-bg-img" />
                      <div className="cat-tile-body">
                        <div className="name">{c.name}</div>
                      </div>
                    </div>
                  )}

                  {/* BANNERS VIEW ONLY */}
                  {studioCategoryView === 'banners' && (
                    <div style={{ width: '100%', aspectRatio: '16 / 5', background: '#070F1E', position: 'relative', overflow: 'hidden' }}>
                      <img src={c.bannerImage || c.image} alt={c.name} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 52%, rgba(5,15,30,0.78) 100%)' }} />
                      <div style={{ position: 'absolute', left: 14, bottom: 10, fontSize: 15, fontWeight: 800, color: '#fff', textShadow: '0 2px 6px rgba(0,0,0,0.7)' }}>
                        {c.name}
                      </div>
                      <span style={{ position: 'absolute', top: 8, right: 8, background: c.bannerImage ? '#10B981' : '#64748B', color: '#fff', fontSize: 9.5, fontWeight: 800, padding: '2px 7px', borderRadius: 5 }}>
                        {c.bannerImage ? 'CUSTOM 16:5' : 'AUTO FALLBACK'}
                      </span>
                      {c.bannerMobileImage && (
                        <div style={{ position: 'absolute', bottom: 8, right: 8, width: 64, aspectRatio: '2 / 1', borderRadius: 6, overflow: 'hidden', border: '2px solid #38BDF8' }} title="Mobile 2:1 Banner">
                          <img src={c.bannerMobileImage} alt="Mobile crop" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        </div>
                      )}
                    </div>
                  )}

                  <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                    <h3 style={{ fontSize: 16, fontWeight: 800, color: '#FFFFFF', margin: 0 }}>{c.name}</h3>
                    <div style={{ fontSize: 12, color: '#94A3B8' }}>
                      Slug: <code style={{ color: '#38BDF8' }}>/categories?cat={c.slug}</code>
                    </div>

                    <div style={{ marginTop: 2, marginBottom: 4 }}>
                      {(!c.group || c.group === 'general') ? (
                        <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: '#1E3A66', color: '#94A3B8' }}>
                          📦 Standard Catalog Category
                        </span>
                      ) : (
                        <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 4, background: 'rgba(56, 189, 248, 0.2)', color: '#38BDF8', border: '1px solid #0284C7' }}>
                          🌟 Special: {c.group}
                        </span>
                      )}
                    </div>

                    <div style={{ fontSize: 11.5, display: 'flex', flexDirection: 'column', gap: 3, marginTop: 4 }}>
                      <div style={{ color: c.bannerImage ? '#10B981' : '#64748B', display: 'flex', alignItems: 'center', gap: 5 }}>
                        <span>💻 Laptop Banner:</span>
                        <strong style={{ color: c.bannerImage ? '#34D399' : '#94A3B8' }}>{c.bannerImage ? 'Custom Wide' : 'Card Image'}</strong>
                      </div>
                      <div style={{ color: c.bannerMobileImage ? '#10B981' : '#64748B', display: 'flex', alignItems: 'center', gap: 5 }}>
                        <span>📱 Mobile Banner:</span>
                        <strong style={{ color: c.bannerMobileImage ? '#34D399' : '#94A3B8' }}>{c.bannerMobileImage ? 'Custom Mobile' : 'Auto Crop'}</strong>
                      </div>
                    </div>

                    <div style={{ marginTop: 'auto', paddingTop: 14, borderTop: '1px solid #1E3A66', display: 'flex', gap: 6, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          onClick={() => {
                            setTheaterDevice('laptop');
                            setTheaterCategoryView('both');
                            setTheaterModal({ open: true, title: c.name, type: 'category', data: c });
                          }}
                          style={{ padding: '6px 9px', borderRadius: 8, background: '#0369A1', color: '#FFFFFF', border: 'none', fontSize: 11, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          👁️ Preview
                        </button>
                        <button
                          onClick={() => {
                            setSelectedCatFilter(c.id);
                            setActiveTab('products');
                          }}
                          style={{ padding: '6px 9px', borderRadius: 8, background: '#0F766E', color: '#FFFFFF', border: 'none', fontSize: 11, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          📦 Items ({c.productCount})
                        </button>
                      </div>

                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          onClick={() => handleOpenCategoryModal(c)}
                          style={{ padding: '6px 12px', borderRadius: 8, background: '#1E3A66', color: '#FFFFFF', border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleDeleteCategory(c)}
                          style={{ padding: '6px 12px', borderRadius: 8, background: 'rgba(239, 68, 68, 0.2)', color: '#EF4444', border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* TAB 3: PRODUCTS & SOURCING MANAGER */}
        {/* ------------------------------------------------------------- */}
        {activeTab === 'products' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 4px', color: '#FFFFFF' }}>
                  Products &amp; Catalog Items
                </h2>
                <p style={{ fontSize: 13, color: '#94A3B8', margin: 0 }}>
                  Manage individual catalog products, budget ranges, and photos.
                </p>
              </div>
              <button
                onClick={() => handleOpenProductModal()}
                style={{ padding: '10px 18px', borderRadius: 10, background: '#0284C7', color: '#FFFFFF', border: 'none', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8 }}
              >
                + Add Product
              </button>
            </div>

            {/* Filters Bar */}
            <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
              <select
                value={selectedCatFilter}
                onChange={(e) => setSelectedCatFilter(e.target.value)}
                style={{ padding: '10px 14px', borderRadius: 10, background: '#0E1B33', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13, fontWeight: 600, outline: 'none' }}
              >
                <option value="all">All Categories ({products.length})</option>
                {categories.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>

              <input
                type="text"
                placeholder="Search products..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ padding: '10px 14px', borderRadius: 10, background: '#0E1B33', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13, minWidth: 260, outline: 'none' }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 20 }}>
              {filteredProducts.map((p) => (
                <div key={p.id} style={{ background: '#0E1B33', borderRadius: 16, border: '1px solid #1E3A66', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                  <div style={{ width: '100%', aspectRatio: '4 / 4.4', background: '#070F1E', position: 'relative' }}>
                    <img src={p.image} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    {p.tag && (
                      <span style={{ position: 'absolute', top: 10, left: 10, background: '#F59E0B', color: '#000', fontSize: 10, fontWeight: 800, padding: '3px 8px', borderRadius: 6, textTransform: 'uppercase' }}>
                        {p.tag}
                      </span>
                    )}
                  </div>

                  <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 2 }}>
                      {(p.categories && p.categories.length > 0
                        ? p.categories
                        : [{ id: p.categoryId, name: p.category?.name || 'Category', slug: p.category?.slug || '', group: p.category?.group || 'general' }]
                      ).map((catItem, idx) => (
                        <span
                          key={catItem.id}
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: 6,
                            background: idx === 0 ? 'rgba(56, 189, 248, 0.14)' : 'rgba(16, 185, 129, 0.14)',
                            border: idx === 0 ? '1px solid rgba(56, 189, 248, 0.35)' : '1px solid rgba(52, 211, 153, 0.35)',
                            color: idx === 0 ? '#38BDF8' : '#34D399',
                          }}
                        >
                          {catItem.name}
                        </span>
                      ))}
                    </div>
                    <h4 style={{ fontSize: 14, fontWeight: 700, color: '#FFFFFF', margin: 0 }}>
                      {p.name}
                    </h4>
                    <div style={{ fontSize: 13, color: '#22C55E', fontWeight: 800, marginTop: 4 }}>
                      ₹{p.estMin.toLocaleString('en-IN')} – ₹{p.estMax.toLocaleString('en-IN')}
                    </div>

                    <div style={{ marginTop: 'auto', paddingTop: 12, borderTop: '1px solid #1E3A66', display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      <button
                        onClick={() => handleOpenProductModal(p)}
                        style={{ padding: '5px 10px', borderRadius: 6, background: '#1E3A66', color: '#FFFFFF', border: 'none', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleDeleteProduct(p)}
                        style={{ padding: '5px 10px', borderRadius: 6, background: 'rgba(239, 68, 68, 0.2)', color: '#EF4444', border: 'none', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* TAB 4: ALL IMAGES & MEDIA ASSET GALLERY */}
        {/* ------------------------------------------------------------- */}
        {activeTab === 'media' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 4px', color: '#FFFFFF' }}>
                  Platform Media Library &amp; Asset Viewer
                </h2>
                <p style={{ fontSize: 13, color: '#94A3B8', margin: 0 }}>
                  Every banner, category cover, and product image in one master gallery.
                </p>
              </div>

              <div style={{ display: 'flex', gap: 10 }}>
                <select
                  value={mediaTypeFilter}
                  onChange={(e) => setMediaTypeFilter(e.target.value as any)}
                  style={{ padding: '10px 14px', borderRadius: 10, background: '#0E1B33', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13, fontWeight: 600, outline: 'none' }}
                >
                  <option value="all">All Image Assets ({media.length})</option>
                  <option value="banner">Banners Only</option>
                  <option value="category">Category Covers Only</option>
                  <option value="product">Product Photos Only</option>
                </select>

                <button
                  onClick={() => triggerUploadFor('raw')}
                  disabled={uploadingImage}
                  style={{ padding: '10px 18px', borderRadius: 10, background: '#0284C7', color: '#FFFFFF', border: 'none', fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}
                >
                  {uploadingImage ? 'Uploading...' : '☁️ Upload New Image'}
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 16 }}>
              {filteredMedia.map((m, idx) => (
                <div key={idx} style={{ background: '#0E1B33', borderRadius: 12, border: '1px solid #1E3A66', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                  <div
                    onClick={() => setImagePreviewUrl(m.url)}
                    style={{ height: 140, background: '#070F1E', cursor: 'pointer', position: 'relative' }}
                    title="Click to view full resolution"
                  >
                    <img src={m.url} alt={m.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    <span style={{ position: 'absolute', top: 6, left: 6, background: 'rgba(0,0,0,0.7)', color: '#fff', fontSize: 9.5, fontWeight: 800, padding: '2px 6px', borderRadius: 4, textTransform: 'uppercase' }}>
                      {m.type}
                    </span>
                  </div>

                  <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#FFFFFF', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {m.title}
                    </div>
                    {m.extra && (
                      <div style={{ fontSize: 10.5, color: '#64748B' }}>{m.extra}</div>
                    )}
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(m.url);
                        showToast('✓ CDN Link copied to clipboard!');
                      }}
                      style={{ marginTop: 6, padding: '6px', borderRadius: 6, background: '#1E3A66', color: '#38BDF8', border: 'none', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                    >
                      Copy Link 📋
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* ------------------------------------------------------------- */}
      {/* MODAL: BANNER CREATOR / EDITOR (WITH MULTI-DEVICE PREVIEW) */}
      {/* ------------------------------------------------------------- */}
      {bannerModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60, padding: 20 }}>
          <div style={{ width: '100%', maxWidth: 1040, background: '#0E1B33', borderRadius: 24, padding: '28px', border: '1px solid #1E3A66', maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 25px 60px rgba(0,0,0,0.8)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, borderBottom: '1px solid #1E3A66', paddingBottom: 14 }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 4px', color: '#FFFFFF' }}>
                  {editingBanner ? 'Edit Hero Banner' : 'Create New Hero Banner'}
                </h2>
                <div style={{ fontSize: 12.5, color: '#94A3B8' }}>
                  Configure responsive images and preview live on Laptop, Tablet, and Mobile.
                </div>
              </div>
              <button
                onClick={() => setBannerModalOpen(false)}
                style={{ background: 'none', border: 'none', color: '#94A3B8', fontSize: 20, cursor: 'pointer', padding: 6 }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(340px, 460px) 1fr', gap: 26, alignItems: 'start' }}>
              {/* Left Column: Form Inputs */}
              <form onSubmit={handleSaveBanner}>
                <div style={{ marginBottom: 14 }}>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                    Banner Title
                  </label>
                  <input
                    type="text"
                    value={bannerForm.title}
                    onChange={(e) => setBannerForm({ ...bannerForm, title: e.target.value })}
                    placeholder="e.g. Diwali Handloom Special"
                    required
                    style={{ width: '100%', padding: '10px 14px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13.5, outline: 'none', boxSizing: 'border-box' }}
                  />
                </div>

                {/* Desktop Image Upload & URL */}
                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 6 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: '#38BDF8', textTransform: 'uppercase' }}>
                      💻 1. Laptop / Desktop Banner Image
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {bannerForm.desktopImage && (
                        <button
                          type="button"
                          onClick={() => openCropForExistingUrl('banner_desktop', bannerForm.desktopImage)}
                          style={{ background: '#1E3A66', color: '#38BDF8', border: '1px solid #0284C7', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                        >
                          ✂️ Crop / Drag
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => triggerUploadFor('banner_desktop')}
                        disabled={uploadingImage}
                        style={{ background: '#0284C7', color: '#fff', border: 'none', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Upload File
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={bannerForm.desktopImage}
                    onChange={(e) => setBannerForm({ ...bannerForm, desktopImage: e.target.value })}
                    placeholder="https://... or upload above"
                    required
                    style={{ width: '100%', padding: '10px 14px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
                  />
                  <div style={{ fontSize: 11, color: '#38BDF8', background: 'rgba(2,132,199,0.1)', border: '1px solid rgba(56,189,248,0.22)', borderRadius: 6, padding: '4px 8px', marginTop: 5, fontWeight: 700 }}>
                    📐 Ratio: 16:6 Widescreen · Recommended Size: 1600 × 600 px
                  </div>
                  {bannerForm.desktopImage && (
                    <div style={{ marginTop: 8, height: 75, borderRadius: 8, overflow: 'hidden', border: '1px solid #1E3A66' }}>
                      <img src={bannerForm.desktopImage} alt="Desktop preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    </div>
                  )}
                </div>

                {/* Tablet Image Upload & URL */}
                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 6 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: '#FBBF24', textTransform: 'uppercase' }}>
                      📱 2. Tablet / iPad Image (Optional for 720–1279px)
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {bannerForm.tabletImage && (
                        <button
                          type="button"
                          onClick={() => openCropForExistingUrl('banner_tablet', bannerForm.tabletImage)}
                          style={{ background: '#1E3A66', color: '#FBBF24', border: '1px solid #D97706', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                        >
                          ✂️ Crop / Drag
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => triggerUploadFor('banner_tablet')}
                        disabled={uploadingImage}
                        style={{ background: '#0284C7', color: '#fff', border: 'none', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Upload File
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={bannerForm.tabletImage}
                    onChange={(e) => setBannerForm({ ...bannerForm, tabletImage: e.target.value })}
                    placeholder="Defaults to desktop image if left empty"
                    style={{ width: '100%', padding: '10px 14px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
                  />
                  <div style={{ fontSize: 11, color: '#FBBF24', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(251,191,36,0.22)', borderRadius: 6, padding: '4px 8px', marginTop: 5, fontWeight: 700 }}>
                    📐 Ratio: 13:5 · Recommended Size: 1300 × 500 px
                  </div>
                  {bannerForm.tabletImage && (
                    <div style={{ marginTop: 8, height: 64, width: 166, borderRadius: 8, overflow: 'hidden', border: '1px solid #1E3A66' }}>
                      <img src={bannerForm.tabletImage} alt="Tablet preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    </div>
                  )}
                </div>

                {/* Mobile Image Upload & URL */}
                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 6 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: '#34D399', textTransform: 'uppercase' }}>
                      📲 3. Mobile Crop Image (Optional for Phones ≤719px)
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {bannerForm.mobileImage && (
                        <button
                          type="button"
                          onClick={() => openCropForExistingUrl('banner_mobile', bannerForm.mobileImage)}
                          style={{ background: '#1E3A66', color: '#34D399', border: '1px solid #059669', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                        >
                          ✂️ Crop / Drag
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => triggerUploadFor('banner_mobile')}
                        disabled={uploadingImage}
                        style={{ background: '#0284C7', color: '#fff', border: 'none', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Upload File
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={bannerForm.mobileImage}
                    onChange={(e) => setBannerForm({ ...bannerForm, mobileImage: e.target.value })}
                    placeholder="Defaults to desktop image if left empty"
                    style={{ width: '100%', padding: '10px 14px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
                  />
                  <div style={{ fontSize: 11, color: '#34D399', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(52,211,153,0.22)', borderRadius: 6, padding: '4px 8px', marginTop: 5, fontWeight: 700 }}>
                    📐 Ratio: 2:1 · Recommended Size: 900 × 450 px
                  </div>
                  {bannerForm.mobileImage && (
                    <div style={{ marginTop: 8, height: 70, width: 120, borderRadius: 8, overflow: 'hidden', border: '1px solid #1E3A66' }}>
                      <img src={bannerForm.mobileImage} alt="Mobile preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    </div>
                  )}
                </div>

                {/* Destination URL & Badge */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                      Destination Link
                    </label>
                    <input
                      type="text"
                      value={bannerForm.linkUrl}
                      onChange={(e) => setBannerForm({ ...bannerForm, linkUrl: e.target.value })}
                      placeholder="/categories?cat=cookware"
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                      Badge Tag
                    </label>
                    <input
                      type="text"
                      value={bannerForm.tag}
                      onChange={(e) => setBannerForm({ ...bannerForm, tag: e.target.value })}
                      placeholder="e.g. Exclusive"
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18, borderTop: '1px solid #1E3A66', paddingTop: 14 }}>
                  <button
                    type="button"
                    onClick={() => setBannerModalOpen(false)}
                    style={{ padding: '9px 16px', borderRadius: 8, background: 'none', border: '1px solid #334155', color: '#94A3B8', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    style={{ padding: '9px 20px', borderRadius: 8, background: '#0284C7', color: '#FFFFFF', border: 'none', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                  >
                    {editingBanner ? 'Save Changes' : 'Create Banner Live'}
                  </button>
                </div>
              </form>

              {/* Right Column: Live Responsive Device Preview */}
              <div style={{ background: '#070F1E', borderRadius: 16, border: '1px solid #1E3A66', padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.6, color: '#94A3B8' }}>
                    Live Customer Preview
                  </div>
                  <div style={{ display: 'inline-flex', background: '#0E1B33', borderRadius: 10, padding: 3, border: '1px solid #1E3A66' }}>
                    <button
                      type="button"
                      onClick={() => setModalPreviewDevice('laptop')}
                      style={{
                        padding: '5px 11px',
                        borderRadius: 7,
                        border: 'none',
                        background: modalPreviewDevice === 'laptop' ? '#0284C7' : 'none',
                        color: modalPreviewDevice === 'laptop' ? '#FFFFFF' : '#94A3B8',
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      💻 Laptop
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalPreviewDevice('tablet')}
                      style={{
                        padding: '5px 11px',
                        borderRadius: 7,
                        border: 'none',
                        background: modalPreviewDevice === 'tablet' ? '#0284C7' : 'none',
                        color: modalPreviewDevice === 'tablet' ? '#FFFFFF' : '#94A3B8',
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      📱 Tablet
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalPreviewDevice('mobile')}
                      style={{
                        padding: '5px 11px',
                        borderRadius: 7,
                        border: 'none',
                        background: modalPreviewDevice === 'mobile' ? '#0284C7' : 'none',
                        color: modalPreviewDevice === 'mobile' ? '#FFFFFF' : '#94A3B8',
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      📱 Mobile
                    </button>
                  </div>
                </div>

                {/* Simulated Screen Container */}
                <div style={{
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  minHeight: 280,
                  background: 'radial-gradient(ellipse at top, #0D1C38 0%, #050B16 100%)',
                  borderRadius: 12,
                  padding: 16,
                  overflow: 'hidden',
                }}>
                  {/* Laptop View (Exact 16:5 Live Hero Banner) */}
                  {modalPreviewDevice === 'laptop' && (
                    <div style={{ width: '100%', maxWidth: 460, background: '#000', borderRadius: 12, overflow: 'hidden', border: '1px solid #334155', boxShadow: '0 12px 30px rgba(0,0,0,0.6)' }}>
                      <div style={{ height: 16, background: '#1E293B', display: 'flex', alignItems: 'center', padding: '0 8px', gap: 5 }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#EF4444' }} />
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#F59E0B' }} />
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10B981' }} />
                        <span style={{ fontSize: 9, color: '#64748B', marginLeft: 6 }}>Visasra Home · Laptop (16:5)</span>
                      </div>
                      <div style={{ position: 'relative', width: '100%', aspectRatio: '16 / 5', background: '#070F1E', overflow: 'hidden' }}>
                        <img
                          src={bannerForm.desktopImage || '/images/banner/home-banner.jpg'}
                          alt="Banner preview"
                          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '82% center', display: 'block' }}
                        />
                        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(6, 32, 78, 0.82) 0%, rgba(6, 32, 78, 0.55) 45%, rgba(6, 32, 78, 0) 78%)', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '12px 18px', color: '#FFFFFF' }}>
                          <div style={{ fontSize: 8.5, fontWeight: 800, textTransform: 'uppercase', color: '#BAE6FD', letterSpacing: 0.6, marginBottom: 2 }}>
                            Authentic Indian Products
                          </div>
                          <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.15, marginBottom: 4, maxWidth: '56%' }}>
                            {bannerForm.title || 'Bringing India to the World'}
                          </div>
                          <button type="button" style={{ width: 'fit-content', padding: '4px 10px', background: '#FFFFFF', color: '#092B55', border: 'none', borderRadius: 14, fontSize: 9.5, fontWeight: 800 }}>
                            Shop Now →
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Tablet View */}
                  {modalPreviewDevice === 'tablet' && (
                    <div style={{ width: 380, background: '#000', borderRadius: 16, overflow: 'hidden', border: '2px solid #334155', boxShadow: '0 12px 30px rgba(0,0,0,0.6)' }}>
                      <div style={{ height: 14, background: '#1E293B', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <span style={{ fontSize: 8.5, color: '#94A3B8' }}>iPad · Tablet (13:5 / 2.6:1)</span>
                      </div>
                      <div style={{ position: 'relative', width: '100%', aspectRatio: '2.6 / 1', background: '#070F1E', overflow: 'hidden' }}>
                        <img
                          src={bannerForm.tabletImage || bannerForm.desktopImage || '/images/banner/home-banner.jpg'}
                          alt="Banner preview"
                          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '82% center', display: 'block' }}
                        />
                        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(6, 32, 78, 0.82) 0%, rgba(6, 32, 78, 0.55) 45%, rgba(6, 32, 78, 0) 78%)', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '12px 14px', color: '#FFFFFF' }}>
                          <div style={{ fontSize: 8.5, fontWeight: 800, textTransform: 'uppercase', color: '#BAE6FD', letterSpacing: 0.5, marginBottom: 2 }}>
                            Authentic Indian Products
                          </div>
                          <div style={{ fontSize: 13.5, fontWeight: 800, lineHeight: 1.2, marginBottom: 4, maxWidth: '58%' }}>
                            {bannerForm.title || 'Bringing India to the World'}
                          </div>
                          <button type="button" style={{ width: 'fit-content', padding: '3px 9px', background: '#FFFFFF', color: '#092B55', border: 'none', borderRadius: 12, fontSize: 9, fontWeight: 800 }}>
                            Shop Now →
                          </button>
                        </div>
                      </div>
                      <div style={{ fontSize: 9.5, color: '#FBBF24', textAlign: 'center', padding: '4px 0 2px', background: '#070F1E' }}>
                        {bannerForm.tabletImage ? '✓ Tablet 13:5 Crop active' : '○ Falling back to Desktop Banner'}
                      </div>
                    </div>
                  )}

                  {/* Mobile View (Exact 2:1 Ratio) */}
                  {modalPreviewDevice === 'mobile' && (
                    <div style={{ width: 250, background: '#000', borderRadius: 26, overflow: 'hidden', border: '3px solid #334155', boxShadow: '0 15px 35px rgba(0,0,0,0.8)', padding: 4 }}>
                      <div style={{ height: 18, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                        <div style={{ width: 60, height: 10, background: '#1E293B', borderRadius: 6 }} />
                      </div>
                      <div style={{ padding: '4px 6px 8px', background: '#070F1E', borderRadius: 20 }}>
                        <div style={{ position: 'relative', width: '100%', aspectRatio: '2 / 1', background: '#070F1E', borderRadius: 14, overflow: 'hidden' }}>
                          <img
                            src={bannerForm.mobileImage || bannerForm.desktopImage || '/images/banner/home-banner.jpg'}
                            alt="Banner preview"
                            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                          />
                          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(6, 32, 78, 0.84) 0%, rgba(6, 32, 78, 0.5) 55%, rgba(6, 32, 78, 0) 85%)', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '10px 12px', color: '#FFFFFF' }}>
                            <div style={{ fontSize: 7.5, fontWeight: 800, textTransform: 'uppercase', color: '#BAE6FD', marginBottom: 2 }}>
                              Authentic Indian Products
                            </div>
                            <div style={{ fontSize: 12, fontWeight: 800, lineHeight: 1.15, marginBottom: 6, maxWidth: '68%' }}>
                              {bannerForm.title || 'Bringing India to the World'}
                            </div>
                            <button type="button" style={{ width: 'fit-content', padding: '3px 9px', background: '#FFFFFF', color: '#092B55', border: 'none', borderRadius: 10, fontSize: 8.5, fontWeight: 800 }}>
                              Shop Now →
                            </button>
                          </div>
                        </div>
                      </div>
                      <div style={{ fontSize: 9.5, color: '#38BDF8', textAlign: 'center', padding: '4px 0 2px' }}>
                        {bannerForm.mobileImage ? '✓ Mobile 2:1 Crop active' : '○ Falling back to Desktop Banner'}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: CATEGORY CREATOR / EDITOR (WITH MULTI-DEVICE PREVIEW) */}
      {/* ------------------------------------------------------------- */}
      {categoryModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60, padding: 20 }}>
          <div style={{ width: '100%', maxWidth: 1060, background: '#0E1B33', borderRadius: 24, padding: '28px', border: '1px solid #1E3A66', maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 25px 60px rgba(0,0,0,0.8)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, borderBottom: '1px solid #1E3A66', paddingBottom: 14 }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 4px', color: '#FFFFFF' }}>
                  {editingCategory ? 'Edit Category' : 'Create New Category'}
                </h2>
                <div style={{ fontSize: 12.5, color: '#94A3B8' }}>
                  Manage Card thumbnail, Laptop banner, and Mobile banner with interactive responsive preview.
                </div>
              </div>
              <button
                onClick={() => setCategoryModalOpen(false)}
                style={{ background: 'none', border: 'none', color: '#94A3B8', fontSize: 20, cursor: 'pointer', padding: 6 }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(350px, 480px) 1fr', gap: 26, alignItems: 'start' }}>
              {/* Left Column: Category Inputs */}
              <form onSubmit={handleSaveCategory}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 10, marginBottom: 14 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                      Category Name
                    </label>
                    <input
                      type="text"
                      value={categoryForm.name}
                      onChange={(e) => setCategoryForm({ ...categoryForm, name: e.target.value })}
                      placeholder="e.g. Pooja &amp; Festive Essentials"
                      required
                      style={{ width: '100%', padding: '10px 14px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13.5, outline: 'none', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                      Sort Order
                    </label>
                    <input
                      type="number"
                      value={categoryForm.sort}
                      onChange={(e) => setCategoryForm({ ...categoryForm, sort: Number(e.target.value) || 0 })}
                      style={{ width: '100%', padding: '10px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13.5, outline: 'none', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                <div style={{ marginBottom: 14 }}>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                    Category URL Slug (Editable)
                  </label>
                  <input
                    type="text"
                    value={categoryForm.slug}
                    onChange={(e) => setCategoryForm({ ...categoryForm, slug: e.target.value })}
                    placeholder="Auto-generated if left blank (e.g. housewarming-ceremony)"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#38BDF8', fontSize: 12.5, outline: 'none', boxSizing: 'border-box' }}
                  />
                </div>

                <div style={{ marginBottom: 14 }}>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                    Category Group / Special Collection
                  </label>
                  <select
                    value={categoryForm.group || 'general'}
                    onChange={(e) => setCategoryForm({ ...categoryForm, group: e.target.value })}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
                  >
                    <option value="general">📦 General Store Category (Standard Catalog)</option>
                    {specialCategories.map(sc => (
                      <option key={sc.id} value={sc.slug}>
                        🌟 {sc.title} ({sc.slug})
                      </option>
                    ))}
                  </select>
                  <div style={{ fontSize: 10.5, color: '#64748B', marginTop: 3 }}>
                    Assigns this category to a Special Collection banner &amp; filter chip.
                  </div>
                </div>

                {/* 1. Card Thumbnail (Grid View) */}
                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 6 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase' }}>
                      🎴 1. Card Thumbnail (Grid Cards &amp; Carousels)
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {categoryForm.image && (
                        <button
                          type="button"
                          onClick={() => openCropForExistingUrl('category', categoryForm.image)}
                          style={{ background: '#1E3A66', color: '#38BDF8', border: '1px solid #0284C7', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                        >
                          ✂️ Crop / Drag
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => triggerUploadFor('category')}
                        disabled={uploadingImage}
                        style={{ background: '#0284C7', color: '#fff', border: 'none', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Upload Thumbnail
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={categoryForm.image}
                    onChange={(e) => setCategoryForm({ ...categoryForm, image: e.target.value })}
                    placeholder="https://... or upload above"
                    required
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 12.5, outline: 'none', boxSizing: 'border-box' }}
                  />
                  <div style={{ fontSize: 11, color: '#38BDF8', background: 'rgba(2,132,199,0.1)', border: '1px solid rgba(56,189,248,0.22)', borderRadius: 6, padding: '4px 8px', marginTop: 5, fontWeight: 700 }}>
                    📐 Unified Card Ratio: 10:11 (4 / 4.4) · Recommended Size: 800 × 880 px
                  </div>
                </div>

                {/* 2. Laptop / Desktop Header Banner */}
                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 6 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: '#38BDF8', textTransform: 'uppercase' }}>
                      💻 2. Laptop / Desktop Header Banner (Panoramic)
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {categoryForm.bannerImage && (
                        <button
                          type="button"
                          onClick={() => openCropForExistingUrl('category_banner', categoryForm.bannerImage)}
                          style={{ background: '#1E3A66', color: '#38BDF8', border: '1px solid #0284C7', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                        >
                          ✂️ Crop / Drag
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => triggerUploadFor('category_banner')}
                        disabled={uploadingImage}
                        style={{ background: '#0284C7', color: '#fff', border: 'none', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Upload Laptop Banner
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={categoryForm.bannerImage}
                    onChange={(e) => setCategoryForm({ ...categoryForm, bannerImage: e.target.value })}
                    placeholder="https://... (Widescreen panoramic header banner)"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 12.5, outline: 'none', boxSizing: 'border-box' }}
                  />
                  <div style={{ fontSize: 11, color: '#38BDF8', background: 'rgba(2,132,199,0.1)', border: '1px solid rgba(56,189,248,0.22)', borderRadius: 6, padding: '4px 8px', marginTop: 5, fontWeight: 700 }}>
                    📐 Ratio: 16:6 Widescreen · Recommended Size: 1600 × 600 px
                  </div>
                </div>

                {/* 3. Mobile Header Banner */}
                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 6 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: '#34D399', textTransform: 'uppercase' }}>
                      📱 3. Mobile Header Banner (Optional for Phones)
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {categoryForm.bannerMobileImage && (
                        <button
                          type="button"
                          onClick={() => openCropForExistingUrl('category_banner_mobile', categoryForm.bannerMobileImage)}
                          style={{ background: '#1E3A66', color: '#34D399', border: '1px solid #059669', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                        >
                          ✂️ Crop / Drag
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => triggerUploadFor('category_banner_mobile')}
                        disabled={uploadingImage}
                        style={{ background: '#0284C7', color: '#fff', border: 'none', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Upload Mobile Banner
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={categoryForm.bannerMobileImage}
                    onChange={(e) => setCategoryForm({ ...categoryForm, bannerMobileImage: e.target.value })}
                    placeholder="https://... (Optimized crop for smartphone screens)"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 12.5, outline: 'none', boxSizing: 'border-box' }}
                  />
                  <div style={{ fontSize: 11, color: '#34D399', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(52,211,153,0.22)', borderRadius: 6, padding: '4px 8px', marginTop: 5, fontWeight: 700 }}>
                    📐 Ratio: 2:1 Mobile Header · Recommended Size: 900 × 450 px
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18, borderTop: '1px solid #1E3A66', paddingTop: 14 }}>
                  <button
                    type="button"
                    onClick={() => setCategoryModalOpen(false)}
                    style={{ padding: '9px 16px', borderRadius: 8, background: 'none', border: '1px solid #334155', color: '#94A3B8', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    style={{ padding: '9px 20px', borderRadius: 8, background: '#0284C7', color: '#FFFFFF', border: 'none', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                  >
                    {editingCategory ? 'Save Changes' : 'Create Category Live'}
                  </button>
                </div>
              </form>

              {/* Right Column: Live Responsive Device Preview */}
              <div style={{ background: '#070F1E', borderRadius: 16, border: '1px solid #1E3A66', padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
                {/* Switchers Row */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'inline-flex', background: '#0E1B33', borderRadius: 8, padding: 3, border: '1px solid #1E3A66' }}>
                    <button
                      type="button"
                      onClick={() => setCategoryPreviewView('both')}
                      style={{
                        padding: '4px 9px',
                        borderRadius: 6,
                        border: 'none',
                        background: categoryPreviewView === 'both' ? '#0284C7' : 'none',
                        color: categoryPreviewView === 'both' ? '#FFFFFF' : '#94A3B8',
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      👁️ Show Both Separately
                    </button>
                    <button
                      type="button"
                      onClick={() => setCategoryPreviewView('header')}
                      style={{
                        padding: '4px 9px',
                        borderRadius: 6,
                        border: 'none',
                        background: categoryPreviewView === 'header' ? '#1E3A66' : 'none',
                        color: categoryPreviewView === 'header' ? '#38BDF8' : '#94A3B8',
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      🖼️ Category Header View
                    </button>
                    <button
                      type="button"
                      onClick={() => setCategoryPreviewView('card')}
                      style={{
                        padding: '4px 9px',
                        borderRadius: 6,
                        border: 'none',
                        background: categoryPreviewView === 'card' ? '#1E3A66' : 'none',
                        color: categoryPreviewView === 'card' ? '#38BDF8' : '#94A3B8',
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      🎴 Card in Grid View
                    </button>
                  </div>

                  <div style={{ display: 'inline-flex', background: '#0E1B33', borderRadius: 8, padding: 3, border: '1px solid #1E3A66' }}>
                    <button
                      type="button"
                      onClick={() => setModalPreviewDevice('laptop')}
                      style={{
                        padding: '4px 9px',
                        borderRadius: 6,
                        border: 'none',
                        background: modalPreviewDevice === 'laptop' ? '#0284C7' : 'none',
                        color: modalPreviewDevice === 'laptop' ? '#FFFFFF' : '#94A3B8',
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      💻 Laptop
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalPreviewDevice('tablet')}
                      style={{
                        padding: '4px 9px',
                        borderRadius: 6,
                        border: 'none',
                        background: modalPreviewDevice === 'tablet' ? '#0284C7' : 'none',
                        color: modalPreviewDevice === 'tablet' ? '#FFFFFF' : '#94A3B8',
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      📱 Tablet
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalPreviewDevice('mobile')}
                      style={{
                        padding: '4px 9px',
                        borderRadius: 6,
                        border: 'none',
                        background: modalPreviewDevice === 'mobile' ? '#0284C7' : 'none',
                        color: modalPreviewDevice === 'mobile' ? '#FFFFFF' : '#94A3B8',
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      📱 Mobile
                    </button>
                  </div>
                </div>

                {/* Simulated Screen Canvas */}
                <div style={{
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  minHeight: 330,
                  background: 'radial-gradient(ellipse at top, #0D1C38 0%, #050B16 100%)',
                  borderRadius: 12,
                  padding: 16,
                  overflow: 'hidden',
                }}>
                  {/* BOTH VIEWS DISPLAYED SEPARATELY AT EXACT LIVE RATIOS */}
                  {categoryPreviewView === 'both' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%', maxWidth: modalPreviewDevice === 'mobile' ? 260 : (modalPreviewDevice === 'tablet' ? 380 : 460) }}>
                      {/* 1. EXACT HEADER BANNER CONTAINER (16:5 Laptop/Tablet, 2:1 Mobile — Title Only) */}
                      <div style={{ background: '#0F172A', borderRadius: 14, border: '1px solid #1E3A66', overflow: 'hidden', padding: 10 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                          <span style={{ fontSize: 10.5, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                            🖼️ 1. Category Header Banner ({modalPreviewDevice === 'mobile' ? '2 : 1' : '16 : 5'})
                          </span>
                          <span style={{ fontSize: 9.5, color: '#64748B' }}>{modalPreviewDevice.toUpperCase()} VIEW</span>
                        </div>
                        <div style={{
                          position: 'relative',
                          width: '100%',
                          aspectRatio: modalPreviewDevice === 'mobile' ? '2 / 1' : '16 / 5',
                          borderRadius: modalPreviewDevice === 'mobile' ? 14 : 16,
                          overflow: 'hidden',
                          display: 'flex',
                          alignItems: 'flex-end',
                          background: '#061A38',
                        }}>
                          <img
                            src={(modalPreviewDevice === 'mobile' && categoryForm.bannerMobileImage) ? categoryForm.bannerMobileImage : (categoryForm.bannerImage || categoryForm.image || '/images/categories/cookware.jpg')}
                            alt={categoryForm.name || 'Category Banner'}
                            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                          />
                          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 52%, rgba(5, 15, 30, 0.78) 100%)' }} />
                          <div style={{ position: 'relative', zIndex: 2, padding: modalPreviewDevice === 'mobile' ? '10px 12px' : '14px 18px', color: '#fff' }}>
                            <div style={{ fontFamily: 'var(--font-display, Georgia, serif)', fontSize: modalPreviewDevice === 'mobile' ? 15 : 18, fontWeight: 800, lineHeight: 1.15, textShadow: '0 2px 10px rgba(0,0,0,0.4)' }}>
                              {categoryForm.name || 'Category Name'}
                            </div>
                          </div>
                        </div>
                        <div style={{ fontSize: 9.5, color: '#94A3B8', marginTop: 5, textAlign: 'right' }}>
                          {modalPreviewDevice === 'mobile'
                            ? (categoryForm.bannerMobileImage ? '✓ Mobile 2:1 Banner Active' : '○ Falling back to Laptop Banner')
                            : (categoryForm.bannerImage ? '✓ Custom 16:5 Banner Active' : '○ Falling back to Card Image')}
                        </div>
                      </div>

                      {/* 2. EXACT STORE GRID CARD (.cat-tile.home-cat — Always 4:4.4 with Bottom Gradient & Title Only) */}
                      <div style={{ background: '#0F172A', borderRadius: 14, border: '1px solid #1E3A66', overflow: 'hidden', padding: 10 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                          <span style={{ fontSize: 10.5, fontWeight: 800, color: '#34D399', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                            🎴 2. Card in Store Grid (4 : 4.4)
                          </span>
                          <span style={{ fontSize: 9.5, color: '#64748B' }}>
                            {modalPreviewDevice === 'mobile' ? '2-COL GRID' : modalPreviewDevice === 'tablet' ? '4-COL GRID' : '4-COL GRID'}
                          </span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'center', padding: '6px 0' }}>
                          <div style={{
                            position: 'relative',
                            width: modalPreviewDevice === 'mobile' ? 128 : modalPreviewDevice === 'tablet' ? 148 : 168,
                            aspectRatio: '4 / 4.4',
                            borderRadius: modalPreviewDevice === 'mobile' ? 14 : modalPreviewDevice === 'tablet' ? 16 : 18,
                            overflow: 'hidden',
                            background: '#050B16',
                            boxShadow: '0 8px 22px rgba(0,0,0,0.45)',
                          }}>
                            <img
                              src={categoryForm.image || '/images/categories/cookware.jpg'}
                              alt={categoryForm.name || 'Category'}
                              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                            />
                            <div style={{
                              position: 'absolute',
                              inset: 0,
                              background: 'linear-gradient(180deg, rgba(0,0,0,0) 48%, rgba(10,25,47,0.72) 82%, rgba(5,15,30,0.92) 100%)',
                            }} />
                            <div style={{
                              position: 'absolute',
                              bottom: 0,
                              left: 0,
                              right: 0,
                              padding: modalPreviewDevice === 'mobile' ? '12px 11px 10px' : modalPreviewDevice === 'tablet' ? '15px 14px 13px' : '18px 16px 15px',
                            }}>
                              <div style={{
                                fontFamily: 'var(--font-display, Georgia, serif)',
                                fontSize: modalPreviewDevice === 'mobile' ? 13.5 : modalPreviewDevice === 'tablet' ? 15.5 : 17.5,
                                fontWeight: 800,
                                color: '#FFFFFF',
                                lineHeight: 1.2,
                                textShadow: '0 2px 6px rgba(0,0,0,0.8)',
                              }}>
                                {categoryForm.name || 'Category Name'}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* PREVIEW: HEADER VIEW ONLY */}
                  {categoryPreviewView === 'header' && (
                    <>
                      {/* Laptop */}
                      {modalPreviewDevice === 'laptop' && (
                        <div style={{ width: '100%', maxWidth: 460, background: '#0F172A', borderRadius: 12, overflow: 'hidden', border: '1px solid #334155', boxShadow: '0 12px 30px rgba(0,0,0,0.6)' }}>
                          <div style={{ height: 16, background: '#1E293B', display: 'flex', alignItems: 'center', padding: '0 8px', gap: 5 }}>
                            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#EF4444' }} />
                            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#F59E0B' }} />
                            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10B981' }} />
                            <span style={{ fontSize: 9, color: '#64748B', marginLeft: 6 }}>/categories?cat={categoryForm.slug || 'category'} · Laptop (16:5)</span>
                          </div>
                          <div style={{ padding: 12 }}>
                            <div style={{
                              position: 'relative',
                              width: '100%',
                              aspectRatio: '16 / 5',
                              borderRadius: 16,
                              overflow: 'hidden',
                              display: 'flex',
                              alignItems: 'flex-end',
                              background: '#061A38',
                            }}>
                              <img
                                src={categoryForm.bannerImage || categoryForm.image || '/images/categories/cookware.jpg'}
                                alt={categoryForm.name || 'Category'}
                                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                              />
                              <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 52%, rgba(5, 15, 30, 0.78) 100%)' }} />
                              <div style={{ position: 'relative', zIndex: 2, padding: '14px 18px', color: '#fff' }}>
                                <div style={{ fontFamily: 'var(--font-display, Georgia, serif)', fontSize: 19, fontWeight: 800, lineHeight: 1.15 }}>
                                  {categoryForm.name || 'Category Name'}
                                </div>
                              </div>
                            </div>
                            <div style={{ marginTop: 10, background: '#070F1E', borderRadius: 8, padding: '6px 10px', display: 'flex', alignItems: 'center', gap: 6, border: '1px solid #1E3A66' }}>
                              <span style={{ fontSize: 11, color: '#64748B' }}>🔍 Search within {categoryForm.name || 'this category'}...</span>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Tablet */}
                      {modalPreviewDevice === 'tablet' && (
                        <div style={{ width: 380, background: '#0F172A', borderRadius: 16, overflow: 'hidden', border: '2px solid #334155', boxShadow: '0 12px 30px rgba(0,0,0,0.6)' }}>
                          <div style={{ height: 14, background: '#1E293B', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <span style={{ fontSize: 8.5, color: '#94A3B8' }}>iPad / Tablet (16:5)</span>
                          </div>
                          <div style={{ padding: 10 }}>
                            <div style={{
                              position: 'relative',
                              width: '100%',
                              aspectRatio: '16 / 5',
                              borderRadius: 14,
                              overflow: 'hidden',
                              display: 'flex',
                              alignItems: 'flex-end',
                              background: '#061A38',
                            }}>
                              <img
                                src={categoryForm.bannerImage || categoryForm.image || '/images/categories/cookware.jpg'}
                                alt={categoryForm.name || 'Category'}
                                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                              />
                              <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 52%, rgba(5, 15, 30, 0.78) 100%)' }} />
                              <div style={{ position: 'relative', zIndex: 2, padding: '12px 14px', color: '#fff' }}>
                                <div style={{ fontFamily: 'var(--font-display, Georgia, serif)', fontSize: 17, fontWeight: 800, lineHeight: 1.15 }}>
                                  {categoryForm.name || 'Category Name'}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Mobile */}
                      {modalPreviewDevice === 'mobile' && (
                        <div style={{ width: 250, background: '#000', borderRadius: 26, overflow: 'hidden', border: '3px solid #334155', boxShadow: '0 15px 35px rgba(0,0,0,0.8)', padding: 4 }}>
                          <div style={{ height: 18, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                            <div style={{ width: 60, height: 10, background: '#1E293B', borderRadius: 6 }} />
                          </div>
                          <div style={{ background: '#070F1E', borderRadius: 18, padding: 8, minHeight: 200 }}>
                            <div style={{
                              position: 'relative',
                              width: '100%',
                              aspectRatio: '2 / 1',
                              borderRadius: 14,
                              overflow: 'hidden',
                              display: 'flex',
                              alignItems: 'flex-end',
                              background: '#061A38',
                            }}>
                              <img
                                src={categoryForm.bannerMobileImage || categoryForm.bannerImage || categoryForm.image || '/images/categories/cookware.jpg'}
                                alt={categoryForm.name || 'Category'}
                                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                              />
                              <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 52%, rgba(5, 15, 30, 0.78) 100%)' }} />
                              <div style={{ position: 'relative', zIndex: 2, padding: '10px 12px', color: '#fff' }}>
                                <div style={{ fontFamily: 'var(--font-display, Georgia, serif)', fontSize: 15, fontWeight: 800, lineHeight: 1.15 }}>
                                  {categoryForm.name || 'Category Name'}
                                </div>
                              </div>
                            </div>
                            <div style={{ fontSize: 9.5, color: '#38BDF8', textAlign: 'center', padding: '8px 0 2px' }}>
                              {categoryForm.bannerMobileImage ? '✓ Mobile 2:1 Banner active' : '○ Fallback to Laptop banner'}
                            </div>
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {/* PREVIEW: CARD IN GRID VIEW ONLY */}
                  {categoryPreviewView === 'card' && (
                    <div style={{
                      width: '100%',
                      maxWidth: modalPreviewDevice === 'mobile' ? 140 : (modalPreviewDevice === 'tablet' ? 165 : 195),
                    }}>
                      <div
                        className="cat-tile home-cat"
                        style={{
                          aspectRatio: '4 / 4.4',
                          borderRadius: modalPreviewDevice === 'mobile' ? 14 : modalPreviewDevice === 'tablet' ? 16 : 18,
                          cursor: 'default',
                        }}
                      >
                        <img
                          src={categoryForm.image || '/images/categories/cookware.jpg'}
                          alt={categoryForm.name || 'Category'}
                          className="cat-tile-bg-img"
                        />
                        <div className="cat-tile-body">
                          <div
                            className="name"
                            style={{ fontSize: modalPreviewDevice === 'mobile' ? 13.5 : modalPreviewDevice === 'tablet' ? 15.5 : 17.5 }}
                          >
                            {categoryForm.name || 'Category Name'}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: SPECIAL CATEGORY CREATOR / EDITOR (MULTI-DEVICE PREVIEW) */}
      {/* ------------------------------------------------------------- */}
      {specialModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.82)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60, padding: 20 }}>
          <div style={{ width: '100%', maxWidth: 1040, background: '#0E1B33', borderRadius: 24, padding: '28px', border: '1px solid #1E3A66', maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 25px 60px rgba(0,0,0,0.85)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, borderBottom: '1px solid #1E3A66', paddingBottom: 14 }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 4px', color: '#FFFFFF' }}>
                  {editingSpecial ? `Edit Special Collection: ${editingSpecial.title}` : 'Create New Special Collection'}
                </h2>
                <div style={{ fontSize: 12.5, color: '#94A3B8' }}>
                  Featured top card with festive gradient themes, artwork, action button, and live multi-device preview.
                </div>
              </div>
              <button
                onClick={() => setSpecialModalOpen(false)}
                style={{ background: 'none', border: 'none', color: '#94A3B8', fontSize: 20, cursor: 'pointer', padding: 6 }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(360px, 490px) 1fr', gap: 28, alignItems: 'start' }}>
              {/* Left Column: Form Fields */}
              <form onSubmit={handleSaveSpecial}>
                <div style={{ marginBottom: 14 }}>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                    Title
                  </label>
                  <input
                    type="text"
                    value={specialForm.title}
                    onChange={(e) => setSpecialForm({ ...specialForm, title: e.target.value })}
                    placeholder="e.g. Festivals, Events, Customization"
                    required
                    style={{ width: '100%', padding: '10px 14px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13.5, outline: 'none', boxSizing: 'border-box' }}
                  />
                </div>

                <div style={{ marginBottom: 14 }}>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                    Tagline / Subtitle
                  </label>
                  <input
                    type="text"
                    value={specialForm.tagline}
                    onChange={(e) => setSpecialForm({ ...specialForm, tagline: e.target.value })}
                    placeholder="e.g. Shop for Indian festivals and special occasions."
                    style={{ width: '100%', padding: '10px 14px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                      Button Text
                    </label>
                    <input
                      type="text"
                      value={specialForm.buttonText}
                      onChange={(e) => setSpecialForm({ ...specialForm, buttonText: e.target.value })}
                      placeholder="e.g. Explore Festivals →"
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 12.5, outline: 'none', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                      Link / Filter Target
                    </label>
                    <input
                      type="text"
                      value={specialForm.linkUrl}
                      onChange={(e) => setSpecialForm({ ...specialForm, linkUrl: e.target.value })}
                      placeholder="/categories?filter=festivals"
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 12.5, outline: 'none', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                {/* Gradient Theme Picker */}
                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 8, textTransform: 'uppercase' }}>
                    🎨 Background Festive Gradient Theme
                  </label>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                    {[
                      { name: '🪔 Golden Amber', grad: 'linear-gradient(135deg, #F59E0B 0%, #D97706 50%, #B45309 100%)' },
                      { name: '🌸 Royal Events', grad: 'linear-gradient(135deg, #A855F7 0%, #7E22CE 50%, #581C87 100%)' },
                      { name: '✂️ Ocean Tailor', grad: 'linear-gradient(135deg, #0284C7 0%, #0369A1 50%, #075985 100%)' },
                      { name: '🌺 Rose Festive', grad: 'linear-gradient(135deg, #FB7185 0%, #E11D48 50%, #9F1239 100%)' },
                      { name: '🌿 Emerald Green', grad: 'linear-gradient(135deg, #34D399 0%, #059669 50%, #064E3B 100%)' },
                    ].map(preset => (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => setSpecialForm({ ...specialForm, bgGradient: preset.grad })}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 8,
                          border: specialForm.bgGradient === preset.grad ? '2px solid #FFFFFF' : '1px solid rgba(255,255,255,0.2)',
                          background: preset.grad,
                          color: '#FFFFFF',
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'pointer',
                          textShadow: '0 1px 2px rgba(0,0,0,0.5)',
                        }}
                      >
                        {preset.name}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={specialForm.bgGradient}
                    onChange={(e) => setSpecialForm({ ...specialForm, bgGradient: e.target.value })}
                    placeholder="Custom CSS linear-gradient(...)"
                    style={{ width: '100%', padding: '8px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#94A3B8', fontSize: 11.5, outline: 'none', boxSizing: 'border-box' }}
                  />
                </div>

                {/* Artwork Images (Desktop & Mobile) */}
                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 6 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: '#38BDF8', textTransform: 'uppercase' }}>
                      🖼️ Desktop Artwork Image
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {specialForm.image && (
                        <button
                          type="button"
                          onClick={() => openCropForExistingUrl('special_desktop', specialForm.image)}
                          style={{ background: '#1E3A66', color: '#38BDF8', border: '1px solid #0284C7', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                        >
                          ✂️ Crop / Drag
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => triggerUploadFor('special_desktop')}
                        disabled={uploadingImage}
                        style={{ background: '#0284C7', color: '#fff', border: 'none', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Upload Artwork
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={specialForm.image}
                    onChange={(e) => setSpecialForm({ ...specialForm, image: e.target.value })}
                    placeholder="https://... or /images/..."
                    required
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 12.5, outline: 'none', boxSizing: 'border-box' }}
                  />
                  <div style={{ fontSize: 11, color: '#38BDF8', background: 'rgba(2,132,199,0.1)', border: '1px solid rgba(56,189,248,0.22)', borderRadius: 6, padding: '4px 8px', marginTop: 5, fontWeight: 700 }}>
                    📐 Unified Card Ratio: 10:11 (4 / 4.4) · Recommended Size: 800 × 880 px
                  </div>
                </div>

                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 6 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: '#34D399', textTransform: 'uppercase' }}>
                      📱 Mobile Artwork Crop (Optional)
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {specialForm.mobileImage && (
                        <button
                          type="button"
                          onClick={() => openCropForExistingUrl('special_mobile', specialForm.mobileImage)}
                          style={{ background: '#1E3A66', color: '#34D399', border: '1px solid #059669', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                        >
                          ✂️ Crop / Drag
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => triggerUploadFor('special_mobile')}
                        disabled={uploadingImage}
                        style={{ background: '#0284C7', color: '#fff', border: 'none', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Upload Mobile Crop
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={specialForm.mobileImage}
                    onChange={(e) => setSpecialForm({ ...specialForm, mobileImage: e.target.value })}
                    placeholder="Optional smartphone crop image"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 12.5, outline: 'none', boxSizing: 'border-box' }}
                  />
                  <div style={{ fontSize: 11, color: '#34D399', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(52,211,153,0.22)', borderRadius: 6, padding: '4px 8px', marginTop: 5, fontWeight: 700 }}>
                    📐 Unified Card Ratio: 10:11 (4 / 4.4) · Recommended Size: 800 × 880 px
                  </div>
                </div>

                {/* Collection Header Banners (Optional 16:5 Desktop & 2:1 Mobile) */}
                <div style={{ marginBottom: 14, paddingTop: 10, borderTop: '1px dashed #1E3A66' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 6 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: '#38BDF8', textTransform: 'uppercase' }}>
                      🖼️ Collection Header Banner (Laptop / Tablet 16:5)
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {specialForm.bannerImage && (
                        <button
                          type="button"
                          onClick={() => openCropForExistingUrl('special_banner', specialForm.bannerImage)}
                          style={{ background: '#1E3A66', color: '#38BDF8', border: '1px solid #0284C7', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                        >
                          ✂️ Crop / Drag
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => triggerUploadFor('special_banner')}
                        disabled={uploadingImage}
                        style={{ background: '#0284C7', color: '#fff', border: 'none', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Upload Banner
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={specialForm.bannerImage}
                    onChange={(e) => setSpecialForm({ ...specialForm, bannerImage: e.target.value })}
                    placeholder="Optional 16:5 header banner (defaults to card image)"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 12.5, outline: 'none', boxSizing: 'border-box' }}
                  />
                  <div style={{ fontSize: 11, color: '#38BDF8', background: 'rgba(2,132,199,0.1)', border: '1px solid rgba(56,189,248,0.22)', borderRadius: 6, padding: '4px 8px', marginTop: 5, fontWeight: 700 }}>
                    📐 Desktop Header Ratio: 16:5 · Recommended Size: 1600 × 500 px
                  </div>
                </div>

                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 6 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: '#34D399', textTransform: 'uppercase' }}>
                      📱 Mobile Header Banner (2:1 Optional)
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {specialForm.bannerMobileImage && (
                        <button
                          type="button"
                          onClick={() => openCropForExistingUrl('special_banner_mobile', specialForm.bannerMobileImage)}
                          style={{ background: '#1E3A66', color: '#34D399', border: '1px solid #059669', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                        >
                          ✂️ Crop / Drag
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => triggerUploadFor('special_banner_mobile')}
                        disabled={uploadingImage}
                        style={{ background: '#0284C7', color: '#fff', border: 'none', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Upload Mobile Banner
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={specialForm.bannerMobileImage}
                    onChange={(e) => setSpecialForm({ ...specialForm, bannerMobileImage: e.target.value })}
                    placeholder="Optional 2:1 mobile header banner"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 12.5, outline: 'none', boxSizing: 'border-box' }}
                  />
                  <div style={{ fontSize: 11, color: '#34D399', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(52,211,153,0.22)', borderRadius: 6, padding: '4px 8px', marginTop: 5, fontWeight: 700 }}>
                    📐 Mobile Header Ratio: 2:1 · Recommended Size: 900 × 450 px
                  </div>
                </div>

                {/* ================= ASSIGN STORE CATEGORIES & SUB-PRODUCTS ================= */}
                <div style={{ marginBottom: 18, background: '#070F1E', padding: 14, borderRadius: 12, border: '1px solid #1E3A66' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
                    <div>
                      <label style={{ fontSize: 11, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                        📂 Assign Categories &amp; Sub-Products
                      </label>
                      <span style={{ marginLeft: 8, fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 6, background: '#0284C7', color: '#FFFFFF' }}>
                        {specialForm.categoryIds.length} selected
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => setSpecialForm(prev => ({ ...prev, categoryIds: categories.map(c => c.id) }))}
                        style={{ background: '#1E3A66', color: '#94A3B8', border: 'none', padding: '3px 8px', borderRadius: 5, fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSpecialForm(prev => ({ ...prev, categoryIds: [] }))}
                        style={{ background: '#1E3A66', color: '#94A3B8', border: 'none', padding: '3px 8px', borderRadius: 5, fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}
                      >
                        Clear All
                      </button>
                    </div>
                  </div>

                  <p style={{ fontSize: 11, color: '#94A3B8', margin: '0 0 10px', lineHeight: 1.4 }}>
                    Choose which categories (and all their products) belong to this collection. Customers clicking this banner will browse these categories.
                  </p>

                  <div style={{ marginBottom: 8 }}>
                    <input
                      type="text"
                      value={specialCategorySearch}
                      onChange={(e) => setSpecialCategorySearch(e.target.value)}
                      placeholder="Search store categories to link..."
                      style={{
                        width: '100%',
                        padding: '7px 10px',
                        borderRadius: 7,
                        background: '#0E1B33',
                        border: '1px solid #1E3A66',
                        color: '#FFFFFF',
                        fontSize: 12,
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  <div style={{ maxHeight: 200, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, paddingRight: 4 }}>
                    {categories
                      .filter(cat => !specialCategorySearch || cat.name.toLowerCase().includes(specialCategorySearch.toLowerCase()) || cat.slug.toLowerCase().includes(specialCategorySearch.toLowerCase()))
                      .map(cat => {
                        const isSelected = specialForm.categoryIds.includes(cat.id);
                        return (
                          <label
                            key={cat.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '7px 9px',
                              borderRadius: 8,
                              background: isSelected ? 'rgba(2, 132, 199, 0.18)' : '#0E1B33',
                              border: isSelected ? '1px solid #0284C7' : '1px solid #1E3A66',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSpecialForm(prev => ({ ...prev, categoryIds: [...prev.categoryIds, cat.id] }));
                                  } else {
                                    setSpecialForm(prev => ({ ...prev, categoryIds: prev.categoryIds.filter(id => id !== cat.id) }));
                                  }
                                }}
                                style={{ width: 15, height: 15, accentColor: '#0284C7', cursor: 'pointer' }}
                              />
                              <img
                                src={cat.image || '/images/placeholders/placeholder-category.svg'}
                                alt={cat.name}
                                style={{ width: 30, height: 30, borderRadius: 6, objectFit: 'cover' }}
                                onError={(e) => {
                                  const target = e.currentTarget;
                                  if (!target.src.includes('placeholder-category.svg')) {
                                    target.src = '/images/placeholders/placeholder-category.svg';
                                  }
                                }}
                              />
                              <div>
                                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#FFFFFF' }}>{cat.name}</div>
                                <div style={{ fontSize: 10.5, color: '#64748B' }}>
                                  slug: <code style={{ color: '#38BDF8' }}>{cat.slug}</code>
                                </div>
                              </div>
                            </div>
                            <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 5, background: '#1E3A66', color: '#38BDF8' }}>
                              {cat.productCount || 0} items
                            </span>
                          </label>
                        );
                      })}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 18, alignItems: 'center' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                      Sort Order
                    </label>
                    <input
                      type="number"
                      value={specialForm.sort}
                      onChange={(e) => setSpecialForm({ ...specialForm, sort: Number(e.target.value) || 0 })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 12.5, outline: 'none', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div style={{ paddingTop: 18 }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#FFFFFF', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={specialForm.isActive}
                        onChange={(e) => setSpecialForm({ ...specialForm, isActive: e.target.checked })}
                        style={{ width: 16, height: 16 }}
                      />
                      Active Live on Store
                    </label>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', borderTop: '1px solid #1E3A66', paddingTop: 14 }}>
                  <button
                    type="button"
                    onClick={() => setSpecialModalOpen(false)}
                    style={{ padding: '9px 16px', borderRadius: 8, background: 'none', border: '1px solid #334155', color: '#94A3B8', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    style={{ padding: '9px 20px', borderRadius: 8, background: '#0284C7', color: '#FFFFFF', border: 'none', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                  >
                    {editingSpecial ? 'Save Changes' : 'Create Special Category'}
                  </button>
                </div>
              </form>

              {/* Right Column: Live Interactive Multi-Device Preview */}
              <div style={{ background: '#070F1E', borderRadius: 16, border: '1px solid #1E3A66', padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                    📱 Live Device Preview
                  </span>
                  <div style={{ display: 'inline-flex', background: '#0E1B33', borderRadius: 8, padding: 3, border: '1px solid #1E3A66' }}>
                    {(['laptop', 'tablet', 'mobile'] as const).map(dev => (
                      <button
                        key={dev}
                        type="button"
                        onClick={() => setSpecialPreviewDevice(dev)}
                        style={{
                          padding: '4px 9px',
                          borderRadius: 6,
                          border: 'none',
                          background: specialPreviewDevice === dev ? '#0284C7' : 'none',
                          color: specialPreviewDevice === dev ? '#FFFFFF' : '#94A3B8',
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'pointer',
                          textTransform: 'capitalize',
                        }}
                      >
                        {dev === 'laptop' ? '💻 Laptop' : (dev === 'tablet' ? '📱 Tablet' : '📱 Mobile')}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Preview Canvas: Exact Header Banner (16:5 / 2:1) + Store Card (4:4.4) */}
                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  alignItems: 'center',
                  gap: 16,
                  minHeight: 320,
                  background: 'radial-gradient(ellipse at top, #0D1C38 0%, #050B16 100%)',
                  borderRadius: 12,
                  padding: 16,
                  overflow: 'hidden',
                }}>
                  <div style={{
                    width: '100%',
                    maxWidth: specialPreviewDevice === 'mobile' ? 250 : (specialPreviewDevice === 'tablet' ? 370 : 440),
                    background: '#0F172A',
                    borderRadius: 14,
                    border: '1px solid #1E3A66',
                    padding: 10,
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <span style={{ fontSize: 10.5, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
                        🖼️ 1. Collection Header Banner ({specialPreviewDevice === 'mobile' ? '2 : 1' : '16 : 5'})
                      </span>
                      <span style={{ fontSize: 9.5, color: '#64748B' }}>{specialPreviewDevice.toUpperCase()}</span>
                    </div>
                    <div style={{
                      position: 'relative',
                      width: '100%',
                      aspectRatio: specialPreviewDevice === 'mobile' ? '2 / 1' : '16 / 5',
                      borderRadius: specialPreviewDevice === 'mobile' ? 14 : 16,
                      overflow: 'hidden',
                      display: 'flex',
                      alignItems: 'flex-end',
                      background: '#061A38',
                    }}>
                      <img
                        src={
                          specialPreviewDevice === 'mobile'
                            ? (specialForm.bannerMobileImage || specialForm.bannerImage || specialForm.mobileImage || specialForm.image || '/images/placeholders/placeholder-category.svg')
                            : (specialForm.bannerImage || specialForm.image || '/images/placeholders/placeholder-category.svg')
                        }
                        alt={specialForm.title || 'Banner'}
                        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 52%, rgba(5, 15, 30, 0.78) 100%)' }} />
                      <div style={{ position: 'relative', zIndex: 2, padding: specialPreviewDevice === 'mobile' ? '10px 12px' : '14px 18px', color: '#fff' }}>
                        <div style={{ fontFamily: 'var(--font-display, Georgia, serif)', fontSize: specialPreviewDevice === 'mobile' ? 15 : 18, fontWeight: 800, lineHeight: 1.15 }}>
                          {specialForm.title || 'Special Collection'}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div style={{
                    width: '100%',
                    maxWidth: specialPreviewDevice === 'mobile' ? 250 : (specialPreviewDevice === 'tablet' ? 370 : 440),
                    background: '#0F172A',
                    borderRadius: 14,
                    border: '1px solid #1E3A66',
                    padding: 10,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                  }}>
                    <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <span style={{ fontSize: 10.5, fontWeight: 800, color: '#34D399', textTransform: 'uppercase' }}>
                        🎴 2. Card in Store Grid (4 : 4.4)
                      </span>
                      <span style={{ fontSize: 9.5, color: '#64748B' }}>HOME &amp; CATEGORIES</span>
                    </div>
                    <div style={{
                      position: 'relative',
                      width: specialPreviewDevice === 'mobile' ? 128 : (specialPreviewDevice === 'tablet' ? 148 : 168),
                      aspectRatio: '4 / 4.4',
                      borderRadius: specialPreviewDevice === 'mobile' ? 14 : (specialPreviewDevice === 'tablet' ? 16 : 18),
                      overflow: 'hidden',
                      background: '#050B16',
                    }}>
                      <img
                        src={(specialPreviewDevice === 'mobile' && specialForm.mobileImage) ? specialForm.mobileImage : (specialForm.image || '/images/placeholders/placeholder-category.svg')}
                        alt={specialForm.title || 'Artwork'}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (!target.src.includes('placeholder-category.svg')) {
                            target.src = '/images/placeholders/placeholder-category.svg';
                          }
                        }}
                      />
                      <div style={{
                        position: 'absolute',
                        inset: 0,
                        background: 'linear-gradient(180deg, rgba(0,0,0,0) 48%, rgba(10,25,47,0.72) 82%, rgba(5,15,30,0.92) 100%)',
                      }} />
                      <div style={{
                        position: 'absolute',
                        bottom: 0,
                        left: 0,
                        right: 0,
                        padding: specialPreviewDevice === 'mobile' ? '12px 11px 10px' : (specialPreviewDevice === 'tablet' ? '15px 14px 13px' : '18px 16px 15px'),
                      }}>
                        <div style={{
                          fontFamily: 'var(--font-display, Georgia, serif)',
                          fontSize: specialPreviewDevice === 'mobile' ? 13.5 : (specialPreviewDevice === 'tablet' ? 15.5 : 17.5),
                          fontWeight: 800,
                          color: '#FFFFFF',
                          lineHeight: 1.2,
                        }}>
                          {specialForm.title || 'Special Collection'}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: PRODUCT CREATOR / EDITOR (WITH LIVE CARD PREVIEW)      */}
      {/* ------------------------------------------------------------- */}
      {productModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60, padding: 20 }}>
          <div style={{ width: '100%', maxWidth: 960, background: '#0E1B33', borderRadius: 22, padding: '28px', border: '1px solid #1E3A66', maxHeight: '92vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, borderBottom: '1px solid #1E3A66', paddingBottom: 14 }}>
              <div>
                <h2 style={{ fontSize: 19, fontWeight: 800, margin: 0, color: '#FFFFFF' }}>
                  {editingProduct ? 'Edit Product / Subcategory' : 'Add New Product / Subcategory'}
                </h2>
                <div style={{ fontSize: 12, color: '#94A3B8', marginTop: 2 }}>
                  Live preview matches exact customer store product cards (4 : 4.4).
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                style={{ background: 'none', border: 'none', color: '#94A3B8', fontSize: 18, cursor: 'pointer', padding: 4 }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(340px, 500px) 1fr', gap: 26, alignItems: 'start' }}>
            <form onSubmit={handleSaveProduct}>
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                  Product / Subcategory Name
                </label>
                <input
                  type="text"
                  value={productForm.name}
                  onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                  placeholder="e.g. Prestige 3L Pressure Cooker or Brass Diyas"
                  required
                  style={{ width: '100%', padding: '10px 14px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 14, outline: 'none', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 130px', gap: 12, marginBottom: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                    Primary Category
                  </label>
                  <select
                    value={productForm.categoryId}
                    onChange={(e) => {
                      const nextPrimary = e.target.value;
                      setProductForm(prev => ({
                        ...prev,
                        categoryId: nextPrimary,
                        categoryIds: Array.from(new Set([nextPrimary, ...prev.categoryIds].filter(Boolean))),
                      }));
                    }}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
                  >
                    {categories.map(c => {
                      const groupLabel = c.group && c.group !== 'general' ? ` (Collection: ${c.group})` : '';
                      return (
                        <option key={c.id} value={c.id}>{c.name}{groupLabel}</option>
                      );
                    })}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                    Unit
                  </label>
                  <input
                    type="text"
                    value={productForm.unit}
                    onChange={(e) => setProductForm({ ...productForm, unit: e.target.value })}
                    placeholder="piece / set / kg"
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              {/* Multi-Category & Special Collection Subcategory Placement */}
              <div style={{ marginBottom: 14, background: '#070F1E', padding: 12, borderRadius: 12, border: '1px solid #1E3A66' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <label style={{ fontSize: 11, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: 0.4 }}>
                      🔗 Show in Multiple Categories / Collections
                    </label>
                    <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 6, background: '#0284C7', color: '#FFFFFF' }}>
                      {Array.from(new Set([productForm.categoryId, ...productForm.categoryIds].filter(Boolean))).length} active
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => setProductForm(prev => ({
                        ...prev,
                        categoryIds: Array.from(new Set([prev.categoryId, ...categories.map(c => c.id)].filter(Boolean))),
                      }))}
                      style={{ background: '#1E3A66', color: '#94A3B8', border: 'none', padding: '3px 8px', borderRadius: 5, fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setProductForm(prev => ({
                        ...prev,
                        categoryIds: prev.categoryId ? [prev.categoryId] : [],
                      }))}
                      style={{ background: '#1E3A66', color: '#94A3B8', border: 'none', padding: '3px 8px', borderRadius: 5, fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}
                    >
                      Primary Only
                    </button>
                  </div>
                </div>
                <p style={{ fontSize: 11, color: '#94A3B8', margin: '0 0 8px', lineHeight: 1.4 }}>
                  Place this same product card inside additional categories or Special Collection subcategories without duplicating it.
                </p>
                <input
                  type="text"
                  value={productCategorySearch}
                  onChange={(e) => setProductCategorySearch(e.target.value)}
                  placeholder="Search categories or special collections..."
                  style={{
                    width: '100%',
                    padding: '7px 10px',
                    borderRadius: 7,
                    background: '#0E1B33',
                    border: '1px solid #1E3A66',
                    color: '#FFFFFF',
                    fontSize: 12,
                    outline: 'none',
                    boxSizing: 'border-box',
                    marginBottom: 8,
                  }}
                />
                <div style={{ maxHeight: 170, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5, paddingRight: 4 }}>
                  {categories
                    .filter(cat =>
                      !productCategorySearch ||
                      cat.name.toLowerCase().includes(productCategorySearch.toLowerCase()) ||
                      cat.slug.toLowerCase().includes(productCategorySearch.toLowerCase()) ||
                      (cat.group || '').toLowerCase().includes(productCategorySearch.toLowerCase())
                    )
                    .map(cat => {
                      const isPrimary = cat.id === productForm.categoryId;
                      const isSelected = isPrimary || productForm.categoryIds.includes(cat.id);
                      const isSpecialSub = cat.group && cat.group !== 'general';
                      return (
                        <label
                          key={cat.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '6px 9px',
                            borderRadius: 8,
                            background: isSelected ? 'rgba(2, 132, 199, 0.16)' : '#0E1B33',
                            border: isSelected ? '1px solid #0284C7' : '1px solid #1E3A66',
                            cursor: isPrimary ? 'default' : 'pointer',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                            <input
                              type="checkbox"
                              checked={isSelected}
                              disabled={isPrimary}
                              onChange={(e) => {
                                if (isPrimary) return;
                                if (e.target.checked) {
                                  setProductForm(prev => ({
                                    ...prev,
                                    categoryIds: Array.from(new Set([prev.categoryId, ...prev.categoryIds, cat.id].filter(Boolean))),
                                  }));
                                } else {
                                  setProductForm(prev => ({
                                    ...prev,
                                    categoryIds: prev.categoryIds.filter(id => id !== cat.id),
                                  }));
                                }
                              }}
                              style={{ width: 15, height: 15, accentColor: '#0284C7', cursor: isPrimary ? 'default' : 'pointer' }}
                            />
                            <img
                              src={cat.image || '/images/placeholders/placeholder-category.svg'}
                              alt={cat.name}
                              style={{ width: 26, height: 26, borderRadius: 6, objectFit: 'cover', flexShrink: 0 }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 12, fontWeight: 700, color: '#FFFFFF', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {cat.name}
                              </div>
                              <div style={{ fontSize: 10, color: isSpecialSub ? '#34D399' : '#64748B' }}>
                                {isSpecialSub ? `Collection: ${cat.group}` : 'Main Store Category'}
                              </div>
                            </div>
                          </div>
                          {isPrimary && (
                            <span style={{ fontSize: 9.5, fontWeight: 800, padding: '2px 6px', borderRadius: 5, background: '#0284C7', color: '#FFFFFF', flexShrink: 0 }}>
                              PRIMARY
                            </span>
                          )}
                        </label>
                      );
                    })}
                </div>
              </div>

              {/* Price & Range */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                    ₹ Base Price
                  </label>
                  <input
                    type="number"
                    value={productForm.price}
                    onChange={(e) => setProductForm({ ...productForm, price: Number(e.target.value) })}
                    required
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                    ₹ Min Est. Price
                  </label>
                  <input
                    type="number"
                    value={productForm.estMin}
                    onChange={(e) => setProductForm({ ...productForm, estMin: Number(e.target.value) })}
                    required
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                    ₹ Max Est. Price
                  </label>
                  <input
                    type="number"
                    value={productForm.estMax}
                    onChange={(e) => setProductForm({ ...productForm, estMax: Number(e.target.value) })}
                    required
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              {/* Tag & Description */}
              <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr', gap: 12, marginBottom: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                    Badge Tag
                  </label>
                  <input
                    type="text"
                    value={productForm.tag}
                    onChange={(e) => setProductForm({ ...productForm, tag: e.target.value })}
                    placeholder="popular / bestseller"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 12.5, outline: 'none', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94A3B8', marginBottom: 6, textTransform: 'uppercase' }}>
                    Description
                  </label>
                  <input
                    type="text"
                    value={productForm.description}
                    onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                    placeholder="Short sourcing description..."
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 12.5, outline: 'none', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              {/* Product Photo */}
              <div style={{ marginBottom: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 6 }}>
                  <label style={{ fontSize: 11, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase' }}>
                    Product / Subcategory Card Photo
                  </label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {productForm.image && (
                      <button
                        type="button"
                        onClick={() => openCropForExistingUrl('product', productForm.image)}
                        style={{ background: '#1E3A66', color: '#38BDF8', border: '1px solid #0284C7', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                      >
                        ✂️ Crop / Drag
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => triggerUploadFor('product')}
                      disabled={uploadingImage}
                      style={{ background: '#0284C7', color: '#fff', border: 'none', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                    >
                      Upload File
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={productForm.image}
                  onChange={(e) => setProductForm({ ...productForm, image: e.target.value })}
                  placeholder="https://... or upload above"
                  required
                  style={{ width: '100%', padding: '10px 14px', borderRadius: 8, background: '#070F1E', border: '1px solid #1E3A66', color: '#FFFFFF', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}
                />
                <div style={{ fontSize: 11, color: '#38BDF8', background: 'rgba(2,132,199,0.1)', border: '1px solid rgba(56,189,248,0.22)', borderRadius: 6, padding: '4px 8px', marginTop: 5, fontWeight: 700 }}>
                  📐 Unified Card Ratio: 10:11 (4 / 4.4) · Recommended Size: 800 × 880 px
                </div>
                {productForm.image && (
                  <div style={{ marginTop: 8, width: 100, aspectRatio: '4 / 4.4', borderRadius: 10, overflow: 'hidden', border: '1px solid #1E3A66' }}>
                    <img src={productForm.image} alt="Product preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  </div>
                )}
              </div>

              {/* ================= VARIETIES / SUB-PRODUCTS MANAGER ================= */}
              <div style={{ marginBottom: 16, background: '#070F1E', padding: 14, borderRadius: 10, border: '1px solid #1E3A66' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <div>
                    <label style={{ fontSize: 11, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                      ✨ Sub-Products &amp; Varieties ({productForm.types.length})
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProductForm(prev => ({
                        ...prev,
                        types: [
                          ...prev.types,
                          {
                            name: '',
                            mid: prev.estMin || 500,
                            high: prev.estMax || 1000,
                            image: '',
                          },
                        ],
                      }));
                    }}
                    style={{
                      background: '#0284C7',
                      color: '#FFFFFF',
                      border: 'none',
                      padding: '4px 10px',
                      borderRadius: 6,
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    + Add Variety / Sub-Product
                  </button>
                </div>
                <p style={{ fontSize: 11, color: '#94A3B8', margin: '0 0 6px', lineHeight: 1.4 }}>
                  Add specific styles, sizes, or sub-products (e.g. 5-Face Diya, Clay Diya, Frying Pan 24cm).
                </p>
                <div style={{ fontSize: 10.5, color: '#38BDF8', marginBottom: 10, fontWeight: 700 }}>
                  📐 Variety Photo Ratio: 10:11 (4 / 4.4) · 800 × 880 px
                </div>

                {productForm.types.length === 0 ? (
                  <div style={{ fontSize: 11, color: '#64748B', fontStyle: 'italic', padding: '6px 0' }}>
                    No varieties added yet. Tap &quot;+ Add Variety / Sub-Product&quot; to add sub-products.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 260, overflowY: 'auto', paddingRight: 4 }}>
                    {productForm.types.map((v, idx) => (
                      <div
                        key={idx}
                        style={{
                          background: '#0E1B33',
                          border: '1px solid #1E3A66',
                          borderRadius: 8,
                          padding: 8,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px 80px 28px', gap: 6, alignItems: 'center' }}>
                          <input
                            type="text"
                            value={v.name}
                            onChange={(e) => {
                              const val = e.target.value;
                              setProductForm(prev => {
                                const updated = [...prev.types];
                                updated[idx] = { ...updated[idx], name: val };
                                return { ...prev, types: updated };
                              });
                            }}
                            placeholder="Sub-product / Variety Name"
                            required
                            style={{
                              padding: '6px 8px',
                              borderRadius: 6,
                              background: '#070F1E',
                              border: '1px solid #1E3A66',
                              color: '#FFFFFF',
                              fontSize: 12,
                              outline: 'none',
                            }}
                          />
                          <input
                            type="number"
                            value={v.mid}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setProductForm(prev => {
                                const updated = [...prev.types];
                                updated[idx] = { ...updated[idx], mid: val };
                                return { ...prev, types: updated };
                              });
                            }}
                            placeholder="₹ Min"
                            style={{
                              padding: '6px 8px',
                              borderRadius: 6,
                              background: '#070F1E',
                              border: '1px solid #1E3A66',
                              color: '#FFFFFF',
                              fontSize: 12,
                              outline: 'none',
                            }}
                          />
                          <input
                            type="number"
                            value={v.high}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setProductForm(prev => {
                                const updated = [...prev.types];
                                updated[idx] = { ...updated[idx], high: val };
                                return { ...prev, types: updated };
                              });
                            }}
                            placeholder="₹ Max"
                            style={{
                              padding: '6px 8px',
                              borderRadius: 6,
                              background: '#070F1E',
                              border: '1px solid #1E3A66',
                              color: '#FFFFFF',
                              fontSize: 12,
                              outline: 'none',
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setProductForm(prev => ({
                                ...prev,
                                types: prev.types.filter((_, i) => i !== idx),
                              }));
                            }}
                            style={{
                              background: 'rgba(239, 68, 68, 0.2)',
                              color: '#EF4444',
                              border: 'none',
                              borderRadius: 6,
                              padding: '5px',
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            ✕
                          </button>
                        </div>

                        {/* Optional Variety Photo URL + Upload/Crop */}
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          {v.image && (
                            <img src={v.image} alt={v.name} style={{ width: 26, height: 28, borderRadius: 4, objectFit: 'cover', border: '1px solid #1E3A66' }} />
                          )}
                          <input
                            type="text"
                            value={v.image || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setProductForm(prev => {
                                const updated = [...prev.types];
                                updated[idx] = { ...updated[idx], image: val };
                                return { ...prev, types: updated };
                              });
                            }}
                            placeholder="Optional variety photo URL (800×880 px)"
                            style={{
                              flex: 1,
                              padding: '5px 8px',
                              borderRadius: 6,
                              background: '#070F1E',
                              border: '1px solid #1E3A66',
                              color: '#CBD5E1',
                              fontSize: 11,
                              outline: 'none',
                            }}
                          />
                          {v.image && (
                            <button
                              type="button"
                              onClick={() => openCropForExistingUrl('variety', v.image || '', idx)}
                              style={{ padding: '4px 7px', borderRadius: 5, background: '#1E3A66', color: '#38BDF8', border: '1px solid #0284C7', fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}
                            >
                              ✂️
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => triggerUploadFor('variety', idx)}
                            style={{ padding: '4px 8px', borderRadius: 5, background: '#0284C7', color: '#fff', border: 'none', fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}
                          >
                            Upload
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  style={{ padding: '10px 18px', borderRadius: 8, background: 'none', border: '1px solid #334155', color: '#94A3B8', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: '10px 22px', borderRadius: 8, background: '#0284C7', color: '#FFFFFF', border: 'none', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
                >
                  {editingProduct ? 'Save Changes' : 'Create Product Live'}
                </button>
              </div>
            </form>

              {/* Right Column: Live Customer Product Card Preview */}
              <div style={{ background: '#070F1E', borderRadius: 16, border: '1px solid #1E3A66', padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.6, color: '#94A3B8' }}>
                    Live Customer Card Preview
                  </div>
                  <span style={{ fontSize: 10.5, fontWeight: 700, color: '#34D399' }}>4 : 4.4 (800 × 880)</span>
                </div>

                <div style={{
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  minHeight: 340,
                  background: '#EFF5FF',
                  borderRadius: 12,
                  padding: 20,
                }}>
                  <div style={{
                    width: 196,
                    background: '#FFFFFF',
                    border: '1.5px solid #E2E8F0',
                    borderRadius: 16,
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    boxShadow: '0 8px 24px rgba(9, 43, 85, 0.08)',
                  }}>
                    <div style={{ position: 'relative', width: '100%', aspectRatio: '4 / 4.4', background: '#F8FAFC', overflow: 'hidden' }}>
                      <img
                        src={productForm.image || '/images/placeholders/placeholder-item.svg'}
                        alt={productForm.name || 'Product'}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                      {productForm.types.length > 0 && (
                        <span style={{
                          position: 'absolute',
                          top: 8,
                          left: 8,
                          background: '#092B55',
                          color: '#FFFFFF',
                          fontSize: 10,
                          fontWeight: 800,
                          padding: '3px 8px',
                          borderRadius: 999,
                        }}>
                          {productForm.types.length} {productForm.types.length === 1 ? 'Variety' : 'Varieties'}
                        </span>
                      )}
                    </div>
                    <div style={{ padding: '10px 12px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 800, color: '#092B55', lineHeight: 1.25 }}>
                        {productForm.name || 'Product / Subcategory Name'}
                      </div>
                      <div style={{ background: '#F1F5F9', borderRadius: 8, padding: '6px 8px', border: '1px solid #E2E8F0' }}>
                        <div style={{ fontSize: 11.5, fontWeight: 800, color: '#0B4F9C' }}>
                          Est. Budget: ₹{(productForm.estMin || 0).toLocaleString('en-IN')} – ₹{(productForm.estMax || 0).toLocaleString('en-IN')}
                        </div>
                        {productForm.types.length > 0 && (
                          <div style={{ fontSize: 10, color: '#64748B', marginTop: 2 }}>
                            {productForm.types.length} distinct sub-types available
                          </div>
                        )}
                      </div>
                      <div style={{
                        background: '#0B4F9C',
                        color: '#FFFFFF',
                        borderRadius: 8,
                        padding: '8px 10px',
                        fontSize: 11.5,
                        fontWeight: 700,
                        textAlign: 'center',
                      }}>
                        {productForm.types.length > 0 ? 'View Varieties →' : 'Add to Cart'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: STANDALONE DEVICE PREVIEW THEATER */}
      {/* ------------------------------------------------------------- */}
      {theaterModal && theaterModal.open && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 65, padding: 20 }}>
          <div style={{ width: '100%', maxWidth: 1040, background: '#0E1B33', borderRadius: 24, padding: '26px', border: '1px solid #1E3A66', maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 30px 70px rgba(0,0,0,0.85)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, borderBottom: '1px solid #1E3A66', paddingBottom: 16, flexWrap: 'wrap', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ background: '#0284C7', color: '#fff', fontSize: 10.5, fontWeight: 800, padding: '4px 8px', borderRadius: 6, textTransform: 'uppercase' }}>
                  {theaterModal.type === 'category' ? 'Category Preview' : 'Home Banner Preview'}
                </span>
                <h2 style={{ fontSize: 19, fontWeight: 800, margin: 0, color: '#FFFFFF' }}>
                  {theaterModal.title}
                </h2>
              </div>

              {/* Category View Mode Selector (Both vs Banner vs Card) */}
              {theaterModal.type === 'category' && (
                <div style={{ display: 'inline-flex', background: '#070F1E', borderRadius: 10, padding: 3, border: '1px solid #1E3A66' }}>
                  <button
                    type="button"
                    onClick={() => setTheaterCategoryView('both')}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 7,
                      border: 'none',
                      background: theaterCategoryView === 'both' ? '#0284C7' : 'none',
                      color: theaterCategoryView === 'both' ? '#FFFFFF' : '#94A3B8',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    👁️ Both Views
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheaterCategoryView('header')}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 7,
                      border: 'none',
                      background: theaterCategoryView === 'header' ? '#0284C7' : 'none',
                      color: theaterCategoryView === 'header' ? '#FFFFFF' : '#94A3B8',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    🖼️ Banner View
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheaterCategoryView('card')}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 7,
                      border: 'none',
                      background: theaterCategoryView === 'card' ? '#0284C7' : 'none',
                      color: theaterCategoryView === 'card' ? '#FFFFFF' : '#94A3B8',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    🎴 Card Grid View
                  </button>
                </div>
              )}

              {/* Device Selector Controls */}
              <div style={{ display: 'inline-flex', background: '#070F1E', borderRadius: 10, padding: 4, border: '1px solid #1E3A66' }}>
                <button
                  type="button"
                  onClick={() => setTheaterDevice('laptop')}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 7,
                    border: 'none',
                    background: theaterDevice === 'laptop' ? '#0284C7' : 'none',
                    color: theaterDevice === 'laptop' ? '#FFFFFF' : '#94A3B8',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  💻 Laptop (1440px)
                </button>
                <button
                  type="button"
                  onClick={() => setTheaterDevice('tablet')}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 7,
                    border: 'none',
                    background: theaterDevice === 'tablet' ? '#0284C7' : 'none',
                    color: theaterDevice === 'tablet' ? '#FFFFFF' : '#94A3B8',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  📱 Tablet (768px)
                </button>
                <button
                  type="button"
                  onClick={() => setTheaterDevice('mobile')}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 7,
                    border: 'none',
                    background: theaterDevice === 'mobile' ? '#0284C7' : 'none',
                    color: theaterDevice === 'mobile' ? '#FFFFFF' : '#94A3B8',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  📱 Mobile (375px)
                </button>
              </div>

              <button
                onClick={() => setTheaterModal(null)}
                style={{ background: 'none', border: 'none', color: '#94A3B8', fontSize: 22, cursor: 'pointer', padding: 4 }}
              >
                ✕
              </button>
            </div>

            {/* Display Stage */}
            <div style={{
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              minHeight: 380,
              background: 'radial-gradient(ellipse at center, #0B1933 0%, #030712 100%)',
              borderRadius: 16,
              padding: '30px 20px',
              overflow: 'hidden',
              border: '1px solid #1E293B',
            }}>
              {/* CATEGORY PREVIEW STAGE */}
              {theaterModal.type === 'category' && (
                <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20 }}>
                  {/* 1. HEADER BANNER SECTION (Shown if 'both' or 'header') */}
                  {(theaterCategoryView === 'both' || theaterCategoryView === 'header') && (
                    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      {theaterCategoryView === 'both' && (
                        <div style={{ width: '100%', maxWidth: theaterDevice === 'mobile' ? 300 : (theaterDevice === 'tablet' ? 520 : 780), marginBottom: 6, fontSize: 11, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: 0.6 }}>
                          🖼️ 1. Category Top Header Banner View ({theaterDevice.toUpperCase()})
                        </div>
                      )}

                      {/* Laptop */}
                      {theaterDevice === 'laptop' && (
                        <div style={{ width: '100%', maxWidth: 760, background: '#0F172A', borderRadius: 16, overflow: 'hidden', border: '1px solid #334155', boxShadow: '0 20px 50px rgba(0,0,0,0.8)' }}>
                          <div style={{ height: 20, background: '#1E293B', display: 'flex', alignItems: 'center', padding: '0 10px', gap: 6 }}>
                            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#EF4444' }} />
                            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#F59E0B' }} />
                            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10B981' }} />
                            <span style={{ fontSize: 10, color: '#94A3B8', marginLeft: 8 }}>https://visasra.com/categories?cat={theaterModal.data.slug} · Laptop (16:5 Banner)</span>
                          </div>
                          <div style={{ padding: 18 }}>
                            <div style={{
                              position: 'relative',
                              width: '100%',
                              aspectRatio: '16 / 5',
                              borderRadius: 18,
                              overflow: 'hidden',
                              display: 'flex',
                              alignItems: 'flex-end',
                              background: '#061A38',
                            }}>
                              <img
                                src={theaterModal.data.bannerImage || theaterModal.data.image}
                                alt={theaterModal.data.name}
                                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                              />
                              <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 52%, rgba(5, 15, 30, 0.78) 100%)' }} />
                              <div style={{ position: 'relative', zIndex: 2, padding: '18px 24px', color: '#fff' }}>
                                <div style={{ fontFamily: 'var(--font-display, Georgia, serif)', fontSize: 24, fontWeight: 800, lineHeight: 1.15 }}>{theaterModal.data.name}</div>
                              </div>
                            </div>
                            <div style={{ marginTop: 14, background: '#070F1E', borderRadius: 10, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8, border: '1px solid #1E3A66' }}>
                              <span style={{ fontSize: 13, color: '#64748B' }}>🔍 Search within {theaterModal.data.name}...</span>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Tablet */}
                      {theaterDevice === 'tablet' && (
                        <div style={{ width: 520, background: '#0F172A', borderRadius: 20, overflow: 'hidden', border: '3px solid #334155', boxShadow: '0 20px 50px rgba(0,0,0,0.8)' }}>
                          <div style={{ height: 18, background: '#1E293B', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <span style={{ fontSize: 10, color: '#94A3B8' }}>iPad / Tablet (16:5 Banner)</span>
                          </div>
                          <div style={{ padding: 14 }}>
                            <div style={{
                              position: 'relative',
                              width: '100%',
                              aspectRatio: '16 / 5',
                              borderRadius: 16,
                              overflow: 'hidden',
                              display: 'flex',
                              alignItems: 'flex-end',
                              background: '#061A38',
                            }}>
                              <img
                                src={theaterModal.data.bannerImage || theaterModal.data.image}
                                alt={theaterModal.data.name}
                                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                              />
                              <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 52%, rgba(5, 15, 30, 0.78) 100%)' }} />
                              <div style={{ position: 'relative', zIndex: 2, padding: '14px 18px', color: '#fff' }}>
                                <div style={{ fontFamily: 'var(--font-display, Georgia, serif)', fontSize: 20, fontWeight: 800, lineHeight: 1.15 }}>{theaterModal.data.name}</div>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Mobile */}
                      {theaterDevice === 'mobile' && (
                        <div style={{ width: 300, background: '#000', borderRadius: 32, overflow: 'hidden', border: '4px solid #334155', boxShadow: '0 25px 60px rgba(0,0,0,0.9)', padding: 6 }}>
                          <div style={{ height: 22, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                            <div style={{ width: 80, height: 12, background: '#1E293B', borderRadius: 8 }} />
                          </div>
                          <div style={{ background: '#070F1E', borderRadius: 24, padding: 10, minHeight: 230 }}>
                            <div style={{
                              position: 'relative',
                              width: '100%',
                              aspectRatio: '2 / 1',
                              borderRadius: 16,
                              overflow: 'hidden',
                              display: 'flex',
                              alignItems: 'flex-end',
                              background: '#061A38',
                            }}>
                              <img
                                src={theaterModal.data.bannerMobileImage || theaterModal.data.bannerImage || theaterModal.data.image}
                                alt={theaterModal.data.name}
                                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                              />
                              <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 52%, rgba(5, 15, 30, 0.78) 100%)' }} />
                              <div style={{ position: 'relative', zIndex: 2, padding: '12px 14px', color: '#fff' }}>
                                <div style={{ fontFamily: 'var(--font-display, Georgia, serif)', fontSize: 18, fontWeight: 800, lineHeight: 1.15 }}>{theaterModal.data.name}</div>
                              </div>
                            </div>
                            <div style={{ marginTop: 10, background: '#0B1933', borderRadius: 8, padding: '7px 10px', fontSize: 11, color: '#64748B' }}>
                              🔍 Search within {theaterModal.data.name}...
                            </div>
                            <div style={{ fontSize: 10, color: '#38BDF8', textAlign: 'center', marginTop: 10 }}>
                              {theaterModal.data.bannerMobileImage ? '✓ Custom Mobile 2:1 Banner Active' : '○ Fallback to Laptop Banner'}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 2. CARD IN GRID SECTION (Exact 4:4.4 .cat-tile.home-cat Proportions) */}
                  {(theaterCategoryView === 'both' || theaterCategoryView === 'card') && (
                    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      {theaterCategoryView === 'both' && (
                        <div style={{ width: '100%', maxWidth: theaterDevice === 'mobile' ? 300 : (theaterDevice === 'tablet' ? 520 : 760), marginBottom: 8, fontSize: 11, fontWeight: 800, color: '#34D399', textTransform: 'uppercase', letterSpacing: 0.6 }}>
                          🎴 2. Category Card in Store Grid View ({theaterDevice.toUpperCase()} · 4 : 4.4)
                        </div>
                      )}

                      <div style={{
                        position: 'relative',
                        width: theaterDevice === 'mobile' ? 148 : (theaterDevice === 'tablet' ? 175 : 210),
                        aspectRatio: '4 / 4.4',
                        borderRadius: theaterDevice === 'mobile' ? 14 : (theaterDevice === 'tablet' ? 16 : 18),
                        overflow: 'hidden',
                        background: '#050B16',
                        boxShadow: '0 14px 30px rgba(0,0,0,0.6)',
                      }}>
                        <img
                          src={theaterModal.data.image}
                          alt={theaterModal.data.name}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                        <div style={{
                          position: 'absolute',
                          inset: 0,
                          background: 'linear-gradient(180deg, rgba(0,0,0,0) 48%, rgba(10,25,47,0.72) 82%, rgba(5,15,30,0.92) 100%)',
                        }} />
                        <div style={{
                          position: 'absolute',
                          bottom: 0,
                          left: 0,
                          right: 0,
                          padding: theaterDevice === 'mobile' ? '12px 11px 10px' : (theaterDevice === 'tablet' ? '15px 14px 13px' : '18px 16px 15px'),
                        }}>
                          <div style={{
                            fontFamily: 'var(--font-display, Georgia, serif)',
                            fontSize: theaterDevice === 'mobile' ? 13.5 : (theaterDevice === 'tablet' ? 15.5 : 17.5),
                            fontWeight: 800,
                            color: '#FFFFFF',
                            lineHeight: 1.2,
                            textShadow: '0 2px 6px rgba(0,0,0,0.8)',
                          }}>
                            {theaterModal.data.name}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* BANNER PREVIEW STAGE */}
              {theaterModal.type === 'banner' && (
                <>
                  {/* Laptop */}
                  {theaterDevice === 'laptop' && (
                    <div style={{ width: '100%', maxWidth: 760, background: '#000', borderRadius: 16, overflow: 'hidden', border: '1px solid #334155', boxShadow: '0 20px 50px rgba(0,0,0,0.8)' }}>
                      <div style={{ height: 20, background: '#1E293B', display: 'flex', alignItems: 'center', padding: '0 10px', gap: 6 }}>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#EF4444' }} />
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#F59E0B' }} />
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10B981' }} />
                        <span style={{ fontSize: 10, color: '#94A3B8', marginLeft: 8 }}>Visasra Home · Hero Banner (16:6)</span>
                      </div>
                      <div style={{ position: 'relative', width: '100%', aspectRatio: '16 / 6', background: '#070F1E', overflow: 'hidden' }}>
                        <img
                          src={theaterModal.data.desktopImage || '/images/banner/home-banner.jpg'}
                          alt={theaterModal.data.title}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '82% center', display: 'block' }}
                        />
                        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(6, 32, 78, 0.82) 0%, rgba(6, 32, 78, 0.55) 45%, rgba(6, 32, 78, 0) 78%)', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '24px 32px', color: '#FFFFFF' }}>
                          <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: '#BAE6FD', letterSpacing: 0.8, marginBottom: 4 }}>
                            Authentic Indian Products
                          </div>
                          <div style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.15, marginBottom: 6, maxWidth: '55%' }}>
                            {theaterModal.data.title}
                          </div>
                          <div style={{ fontSize: 13, color: '#D6E4F7', marginBottom: 14, maxWidth: 400 }}>
                            Shop from local stores in India with trusted shoppers.
                          </div>
                          <button type="button" style={{ width: 'fit-content', padding: '6px 16px', background: '#FFFFFF', color: '#092B55', border: 'none', borderRadius: 20, fontSize: 12, fontWeight: 800 }}>
                            Shop Now →
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Tablet */}
                  {theaterDevice === 'tablet' && (
                    <div style={{ width: 520, background: '#000', borderRadius: 20, overflow: 'hidden', border: '3px solid #334155', boxShadow: '0 20px 50px rgba(0,0,0,0.8)' }}>
                      <div style={{ height: 18, background: '#1E293B', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <span style={{ fontSize: 10, color: '#94A3B8' }}>iPad / Tablet (13:5 Viewport)</span>
                      </div>
                      <div style={{ position: 'relative', width: '100%', aspectRatio: '13 / 5', background: '#070F1E', overflow: 'hidden' }}>
                        <img
                          src={theaterModal.data.tabletImage || theaterModal.data.desktopImage || '/images/banner/home-banner.jpg'}
                          alt={theaterModal.data.title}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '82% center', display: 'block' }}
                        />
                        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(6, 32, 78, 0.82) 0%, rgba(6, 32, 78, 0.55) 45%, rgba(6, 32, 78, 0) 78%)', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '18px 22px', color: '#FFFFFF' }}>
                          <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', color: '#BAE6FD', marginBottom: 3 }}>
                            Authentic Indian Products
                          </div>
                          <div style={{ fontSize: 19, fontWeight: 800, lineHeight: 1.2, marginBottom: 8, maxWidth: '58%' }}>
                            {theaterModal.data.title}
                          </div>
                          <button type="button" style={{ width: 'fit-content', padding: '5px 12px', background: '#FFFFFF', color: '#092B55', border: 'none', borderRadius: 16, fontSize: 11, fontWeight: 800 }}>
                            Shop Now →
                          </button>
                        </div>
                      </div>
                      <div style={{ fontSize: 10, color: '#FBBF24', textAlign: 'center', padding: '6px 0', background: '#070F1E' }}>
                        {theaterModal.data.tabletImage ? '✓ Tablet 13:5 Image Active' : '○ Fallback to Desktop Image'}
                      </div>
                    </div>
                  )}

                  {/* Mobile */}
                  {theaterDevice === 'mobile' && (
                    <div style={{ width: 300, background: '#000', borderRadius: 32, overflow: 'hidden', border: '4px solid #334155', boxShadow: '0 25px 60px rgba(0,0,0,0.9)', padding: 6 }}>
                      <div style={{ height: 22, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                        <div style={{ width: 80, height: 12, background: '#1E293B', borderRadius: 8 }} />
                      </div>
                      <div style={{ background: '#070F1E', borderRadius: 24, padding: 10 }}>
                        <div style={{ position: 'relative', width: '100%', aspectRatio: '2 / 1', background: '#070F1E', borderRadius: 14, overflow: 'hidden' }}>
                          <img
                            src={theaterModal.data.mobileImage || theaterModal.data.desktopImage || '/images/banner/home-banner.jpg'}
                            alt={theaterModal.data.title}
                            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                          />
                          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(6, 32, 78, 0.84) 0%, rgba(6, 32, 78, 0.5) 55%, rgba(6, 32, 78, 0) 85%)', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '12px 14px', color: '#FFFFFF' }}>
                            <div style={{ fontSize: 8.5, fontWeight: 800, textTransform: 'uppercase', color: '#BAE6FD', marginBottom: 2 }}>
                              Authentic Indian Products
                            </div>
                            <div style={{ fontSize: 13.5, fontWeight: 800, lineHeight: 1.15, marginBottom: 8, maxWidth: '68%' }}>
                              {theaterModal.data.title}
                            </div>
                            <button type="button" style={{ width: 'fit-content', padding: '4px 11px', background: '#FFFFFF', color: '#092B55', border: 'none', borderRadius: 12, fontSize: 9.5, fontWeight: 800 }}>
                              Shop Now →
                            </button>
                          </div>
                        </div>
                        <div style={{ fontSize: 10, color: '#38BDF8', textAlign: 'center', padding: '8px 0 3px' }}>
                          {theaterModal.data.mobileImage ? '✓ Mobile 2:1 Image Active' : '○ Fallback to Desktop Image'}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL: IMAGE PREVIEW FULL SIZE */}
      {/* ------------------------------------------------------------- */}
      {imagePreviewUrl && (
        <div
          onClick={() => setImagePreviewUrl(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 70, padding: 20 }}
        >
          <div style={{ maxWidth: '90vw', maxHeight: '90vh', position: 'relative' }} onClick={(e) => e.stopPropagation()}>
            <img src={imagePreviewUrl} alt="Full resolution" style={{ maxWidth: '100%', maxHeight: '80vh', borderRadius: 12, boxShadow: '0 20px 50px rgba(0,0,0,0.8)' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(imagePreviewUrl);
                  showToast('✓ Link copied to clipboard!');
                }}
                style={{ padding: '8px 16px', borderRadius: 8, background: '#0284C7', color: '#fff', border: 'none', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
              >
                Copy Direct Image URL
              </button>
              <button
                onClick={() => setImagePreviewUrl(null)}
                style={{ padding: '8px 16px', borderRadius: 8, background: '#334155', color: '#fff', border: 'none', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
              >
                Close ✕
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Drag, Zoom & Crop Image Modal */}
      {cropState && cropState.open && (
        <ImageCropModal
          open={cropState.open}
          sourceFile={cropState.sourceFile}
          sourceUrl={cropState.sourceUrl}
          spec={cropState.spec}
          authToken={authToken}
          onClose={() => setCropState(null)}
          onComplete={(uploadedUrl) => {
            applyUploadedUrl(cropState.targetField, uploadedUrl, cropState.varietyIndex);
            setCropState(null);
          }}
          onError={(msg) => {
            showToast(msg, 'error');
          }}
        />
      )}

      {/* Global Toast Notification */}
      {toast && (
        <div style={{
          position: 'fixed',
          bottom: 24,
          right: 24,
          background: toast.type === 'success' ? '#065F46' : '#991B1B',
          color: '#FFFFFF',
          padding: '12px 20px',
          borderRadius: 12,
          fontSize: 13.5,
          fontWeight: 700,
          boxShadow: '0 10px 25px rgba(0,0,0,0.5)',
          zIndex: 80,
          border: '1px solid rgba(255,255,255,0.2)',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}>
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
