'use client';

import React from 'react';
import type { CartItem } from '@/types/customer';
import { resolveItemImage } from '@/lib/placeholders';

interface StoreLinkTabProps {
  cart: CartItem[];
  onlinePlatform: string;
  setOnlinePlatform: (val: string) => void;
  onlineUrl: string;
  setOnlineUrl: (val: string) => void;
  onlineTitle: string;
  setOnlineTitle: (val: string) => void;
  onlinePrice: string;
  setOnlinePrice: (val: string) => void;
  onlineImgs: string[];
  setOnlineImgs: (urls: string[]) => void;
  onlineNotes: string;
  setOnlineNotes: (val: string) => void;
  onlineAddedFeedback: boolean;
  onSubmitOnlineItem: (e: React.FormEvent) => void;
  onRemoveItem: (id: string) => void;
  onProceedToBookSlot: () => void;
  onBack: () => void;
  renderMultiImageUploadBox: (
    images: string[],
    onImagesChange: (urls: string[]) => void,
    label?: string,
    sublabel?: string
  ) => React.ReactNode;
}

export function StoreLinkTab({
  cart,
  onlinePlatform,
  setOnlinePlatform,
  onlineUrl,
  setOnlineUrl,
  onlineTitle,
  setOnlineTitle,
  onlinePrice,
  setOnlinePrice,
  onlineImgs,
  setOnlineImgs,
  onlineNotes,
  setOnlineNotes,
  onlineAddedFeedback,
  onSubmitOnlineItem,
  onRemoveItem,
  onProceedToBookSlot,
  onBack,
  renderMultiImageUploadBox,
}: StoreLinkTabProps) {
  return (
    <section className="screen active" data-screen="webpick" style={{ maxWidth: 960, margin: '0 auto', paddingBottom: 80 }}>
      <button type="button" className="back-row" onClick={onBack} aria-label="Back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 18l-6-6 6-6" />
        </svg>
        <span>Back</span>
      </button>

      <div className="page-title">Store link</div>
      <div className="page-sub" style={{ marginBottom: 18 }}>
        Paste any product link from Amazon, Flipkart, Myntra, Nykaa, or any Indian store — we&apos;ll order, verify, and ship it to you.
      </div>

      <form
        onSubmit={onSubmitOnlineItem}
        style={{ background: '#FFFBEB', border: '1.5px solid #FDE68A', borderRadius: 16, padding: 18, marginBottom: 22 }}
      >
        <div style={{ fontWeight: 800, fontSize: 14, color: '#92400E', marginBottom: 12 }}>
          Order From Any Online Indian Platform:
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10, marginBottom: 10 }}>
          <label>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>Platform</span>
            <select
              className="inp"
              value={onlinePlatform}
              onChange={(e) => setOnlinePlatform(e.target.value)}
            >
              <option>Amazon.in</option>
              <option>Flipkart</option>
              <option>Myntra</option>
              <option>Nykaa</option>
              <option>Ajio</option>
              <option>GRT Jewellers</option>
              <option>Tanishq</option>
              <option>Nalli Silks</option>
              <option>Other Online Store</option>
            </select>
          </label>
          <label>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>Product Web Link / URL *</span>
            <input
              type="url"
              className="inp"
              placeholder="https://www.amazon.in/dp/..."
              value={onlineUrl}
              onChange={(e) => setOnlineUrl(e.target.value)}
              required
            />
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10, marginBottom: 10 }}>
          <label>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>Product Title / Description</span>
            <input
              type="text"
              className="inp"
              placeholder="e.g. Copper Water Dispenser 5L"
              value={onlineTitle}
              onChange={(e) => setOnlineTitle(e.target.value)}
            />
          </label>
          <label>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>Listed Price (₹)</span>
            <input
              type="text"
              inputMode="numeric"
              className="inp"
              placeholder="0"
              value={onlinePrice}
              onChange={(e) => {
                const val = e.target.value.replace(/\D/g, '');
                setOnlinePrice(val.replace(/^0+(?=\d)/, ''));
              }}
            />
          </label>
        </div>

        {renderMultiImageUploadBox(
          onlineImgs,
          setOnlineImgs,
          'Product Photos / Screenshots (Up to 4 Pics)',
          'Upload up to 4 screenshots or photos of this online product from your device'
        )}

        <label style={{ display: 'block', marginBottom: 14 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>Special Instructions (Size, Variant, Color)</span>
          <input
            type="text"
            className="inp"
            placeholder="e.g. Size L, Maroon color, or delivery speed preference"
            value={onlineNotes}
            onChange={(e) => setOnlineNotes(e.target.value)}
          />
        </label>

        <button
          type="submit"
          className="btn-concierge-primary"
          style={{
            width: '100%',
            justifyContent: 'center',
            transition: 'all 0.2s ease',
            ...(onlineAddedFeedback ? { background: '#0B4F9C', borderColor: '#071D3A', color: '#fff', transform: 'scale(0.99)', boxShadow: '0 2px 10px rgba(11, 79, 156, 0.35)' } : {}),
          }}
        >
          {onlineAddedFeedback ? '✓ Added to Cart!' : '+ Add to Cart'}
        </button>
      </form>

      {/* Current Basket Summary + Direct Proceed to Book Slot */}
      {cart.length > 0 && (
        <div style={{ background: '#FFFFFF', borderRadius: 16, border: '1.5px solid #CBD5E1', padding: 18, boxShadow: '0 4px 16px rgba(0, 0, 0, 0.03)' }}>
          <div style={{ fontWeight: 800, fontSize: 14, color: '#071D3A', marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span>Your Sourcing Basket ({cart.length} item{cart.length > 1 ? 's' : ''})</span>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={onProceedToBookSlot}
              style={{ borderRadius: 999, padding: '7px 14px', fontSize: 12.5, fontWeight: 700 }}
            >
              View Cart &amp; Book Slot →
            </button>
          </div>
          {cart.map((item) => (
            <div key={item.id} className="basket-item-row" style={{ padding: '10px 0', borderBottom: '1px solid #F1F5F9' }}>
              <img
                src={resolveItemImage(item.image, item.sourceType)}
                alt=""
                className="basket-item-thumb"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/images/placeholders/placeholder-item.svg';
                }}
              />
              <div className="basket-item-info">
                <span className={`basket-source-tag ${item.sourceType === 'online' ? 'tag-online' : item.sourceType === 'mind' ? 'tag-mind' : 'tag-catalog'}`}>
                  {item.sourceType === 'online' ? 'Online Store' : item.sourceType === 'mind' ? 'Customized Product' : 'Catalog'}
                </span>
                <div className="basket-item-title">{item.name}</div>
                <div className="basket-item-meta">
                  Est. ₹{item.priceMin.toLocaleString('en-IN')} – ₹{item.priceMax.toLocaleString('en-IN')} · Qty: {item.qty}
                </div>
              </div>
              <button
                type="button"
                className="basket-del-btn"
                onClick={() => onRemoveItem(item.id)}
                title="Remove item"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
