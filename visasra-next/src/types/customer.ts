export interface LiveOption {
  id: string;
  image: string;
  images?: string[];
  colorName?: string | null;
  colorHex?: string | null;
  price: number;
  description: string;
  status: string;
  createdAt?: string | null;
}

export interface LiveProductItem {
  itemId: string;
  name: string;
  category?: string | null;
  qty: number;
  estMin: number;
  estMax: number;
  image?: string | null;
  notes?: string | null;
  sourceType?: string;
  sourceUrl?: string | null;
  onlinePlatform?: string | null;
  onlineOrderStatus?: string | null;
  onlineOrderNumber?: string | null;
  onlineTrackingNumber?: string | null;
  workerNote?: string | null;
  rejectionReason?: string | null;
  rejectedAt?: string | null;
  replacedItemId?: string | null;
  status: string;
  approvedAmount?: number;
  shopPaymentStatus?: string;
  shopPaymentProof?: string;
  shopPaymentAmount?: number;
  qrSentAt?: string | null;
  paymentNudgeAt?: string | null;
  collectedAt?: string | null;
  billImage?: string | null;
  options: LiveOption[];
}

export interface LiveSessionDetails {
  slotKey: string;
  status: string;
  stage: string;
  slotTier?: string;
  slotDurationHours?: number;
  onlineStartedAt?: string | null;
  windowEndsAt?: string | null;
  lateMinutes?: number;
  locationSharingEnabled?: boolean;
  handoverRequestedAt?: string | null;
  handoverCompletedAt?: string | null;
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

export interface TrackingStageItem {
  key: string;
  title: string;
  status: string;
  expected?: string;
  note?: string;
  updatedAt?: string;
}

export interface OrderItem {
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
  shopPaymentStatus?: string;
  options: Array<{
    id: string;
    image: string;
    price: number;
    description: string;
    status: string;
  }>;
}

export interface TrackingDetails {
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

export interface User {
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

export interface ProductType {
  name: string;
  mid?: number;
  high?: number;
  image?: string;
}

export interface Product {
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

export interface Category {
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

export interface SpecialCategory {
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

export interface CartItem {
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

export interface Address {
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

export interface Order {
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
  shippingAddress?: Partial<Address> | null;
  items: OrderItem[];
  liveSession?: {
    id: string;
    status: string;
    stage: string;
    onlineStartedAt?: string | null;
    windowEndsAt?: string | null;
    slotDurationHours?: number;
    worker?: {
      id?: string;
      name: string;
      phone: string;
      rating?: number;
    };
  };
}

export interface WalletTransaction {
  id: string;
  type: string;
  amount: number;
  note: string;
  date: string;
  razorpayPaymentId?: string | null;
}

export interface ReferralSummary {
  referralCode: string;
  invitedCount: number;
  invitedFriends: Array<{
    id: string;
    name: string;
    joinedAt: string;
    hasOrdered: boolean;
  }>;
  referredBy: {
    name: string;
    code: string;
  } | null;
  ordersCount: number;
}

export interface CustomOrderItem {
  id: string;
  customOrderId: string;
  sortOrder: number;
  productName: string;
  referenceImage: string;
  productDescription: string;
  productCategory: string;
  brand?: string | null;
  quantity: number;
  budgetType: 'per_piece' | 'total' | string;
  approxBudget: number;
  vendorMode: 'specific' | 'same_as_first' | 'find_for_me' | string;
  vendorName?: string | null;
  shopLocation?: string | null;
  vendorPhone?: string | null;
  productLink?: string | null;
  productScreenshot?: string | null;
  customisationTypes?: string[] | null;
  specialInstructions?: string | null;
  designFiles?: Array<{ url: string; name?: string }> | string[] | null;
}

export interface CustomOrder {
  id: string;
  orderNumber: string;
  userId: string;
  mode: 'customization' | 'go_to_shop' | string;
  status: string;
  requiredDeliveryDate?: string | null;
  eventDate?: string | null;
  deliveryAddress?: Partial<Address> | null;
  cityArea?: string | null;
  preferredDeliveryTime?: string | null;
  contactNumber?: string | null;
  customerNotes?: string | null;
  quotationPdfUrl?: string | null;
  quotationPdfName?: string | null;
  productCost: number;
  customisationCharges: number;
  packagingCharges: number;
  deliveryCharges: number;
  serviceFee: number;
  totalQuotedAmount: number;
  estimatedDeliveryDate?: string | null;
  adminQuoteNote?: string | null;
  customerRevisionNote?: string | null;
  quotedAt?: string | null;
  paymentStatus: 'unpaid' | 'paid' | string;
  paidAmount: number;
  paidAt?: string | null;
  finishedPhotos?: string[] | null;
  parcelWeightKg?: number | null;
  parcelDimensions?: string | null;
  carrier?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  packedAt?: string | null;
  shippedAt?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
  updatedAt: string;
  user?: {
    id: string;
    name: string;
    email: string;
    phone?: string | null;
  };
  items: CustomOrderItem[];
}

export type CustomerTab = 'home' | 'categories' | 'webpick' | 'bookslot' | 'customisation' | 'orders' | 'cart' | 'profile' | 'wallet' | 'addresses' | 'referrals' | 'live-shopping';
