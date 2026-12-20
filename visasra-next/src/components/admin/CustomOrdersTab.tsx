'use client';

import React, { useMemo, useState } from 'react';
import type { CustomOrder } from '@/types/customer';
import { LoadingImage, LoadingSpinner } from '@/components/ui/LoadingImage';

interface AdminCustomOrdersTabProps {
  customOrders: CustomOrder[];
  searchQuery: string;
  onRefresh: () => Promise<void> | void;
  onShowToast: (msg: string) => void;
  onZoomImage: (url: string) => void;
}

export function AdminCustomOrdersTab({
  customOrders,
  searchQuery,
  onRefresh,
  onShowToast,
  onZoomImage,
}: AdminCustomOrdersTabProps) {
  const [filter, setFilter] = useState<'all' | 'needs_quote' | 'quoted' | 'paid_active' | 'shipped' | 'delivered'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Quote Form State for Selected CustomOrder
  const [pdfUrl, setPdfUrl] = useState('');
  const [pdfName, setPdfName] = useState('');
  const [productCost, setProductCost] = useState('0');
  const [customisationCharges, setCustomisationCharges] = useState('0');
  const [packagingCharges, setPackagingCharges] = useState('0');
  const [deliveryCharges, setDeliveryCharges] = useState('0');
  const [serviceFee, setServiceFee] = useState('0');
  const [estimatedDeliveryDate, setEstimatedDeliveryDate] = useState('');
  const [adminQuoteNote, setAdminQuoteNote] = useState('');

  // Fulfillment Form State
  const [fulfillStatus, setFulfillStatus] = useState('confirmed');
  const [finishedPhotos, setFinishedPhotos] = useState<string[]>([]);
  const [parcelWeightKg, setParcelWeightKg] = useState('');
  const [parcelDimensions, setParcelDimensions] = useState('');
  const [carrier, setCarrier] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [trackingUrl, setTrackingUrl] = useState('');

  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingQuote, setSavingQuote] = useState(false);
  const [savingFulfillment, setSavingFulfillment] = useState(false);

  const selectedOrder = useMemo(
    () => customOrders.find((o) => o.id === selectedId) || null,
    [customOrders, selectedId]
  );

  const openInspector = (co: CustomOrder) => {
    setSelectedId(co.id);
    setPdfUrl(co.quotationPdfUrl || '');
    setPdfName(co.quotationPdfName || '');
    setProductCost(String(co.productCost ?? 0));
    setCustomisationCharges(String(co.customisationCharges ?? 0));
    setPackagingCharges(String(co.packagingCharges ?? 0));
    setDeliveryCharges(String(co.deliveryCharges ?? 0));
    setServiceFee(String(co.serviceFee ?? 0));
    setEstimatedDeliveryDate(co.estimatedDeliveryDate || co.requiredDeliveryDate || '');
    setAdminQuoteNote(co.adminQuoteNote || '');

    setFulfillStatus(co.status || 'confirmed');
    setFinishedPhotos(Array.isArray(co.finishedPhotos) ? co.finishedPhotos : []);
    setParcelWeightKg(co.parcelWeightKg ? String(co.parcelWeightKg) : '');
    setParcelDimensions(co.parcelDimensions || '');
    setCarrier(co.carrier || '');
    setTrackingNumber(co.trackingNumber || '');
    setTrackingUrl(co.trackingUrl || '');
  };

  const needsQuoteCount = useMemo(
    () => customOrders.filter((o) => o.status === 'quote_requested' || o.status === 'changes_requested').length,
    [customOrders]
  );
  const quotedPendingCount = useMemo(
    () => customOrders.filter((o) => o.status === 'quoted' && o.paymentStatus !== 'paid').length,
    [customOrders]
  );
  const paidToSourceCount = useMemo(
    () =>
      customOrders.filter(
        (o) => o.paymentStatus === 'paid' && ['confirmed', 'in_production', 'packed'].includes(o.status)
      ).length,
    [customOrders]
  );
  const shippedCount = useMemo(
    () => customOrders.filter((o) => o.status === 'shipped').length,
    [customOrders]
  );

  const filtered = useMemo(() => {
    let list = customOrders;
    if (filter === 'needs_quote') {
      list = list.filter((o) => o.status === 'quote_requested' || o.status === 'changes_requested');
    } else if (filter === 'quoted') {
      list = list.filter((o) => o.status === 'quoted' && o.paymentStatus !== 'paid');
    } else if (filter === 'paid_active') {
      list = list.filter(
        (o) => o.paymentStatus === 'paid' && ['confirmed', 'in_production', 'packed'].includes(o.status)
      );
    } else if (filter === 'shipped') {
      list = list.filter((o) => o.status === 'shipped');
    } else if (filter === 'delivered') {
      list = list.filter((o) => o.status === 'delivered');
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(q) ||
          (o.user?.name || '').toLowerCase().includes(q) ||
          (o.cityArea || '').toLowerCase().includes(q) ||
          o.items.some(
            (it) =>
              it.productName.toLowerCase().includes(q) ||
              (it.vendorName || '').toLowerCase().includes(q)
          )
      );
    }
    return list;
  }, [customOrders, filter, searchQuery]);

  const computedTotal =
    (Math.max(0, Number(productCost) || 0) +
      Math.max(0, Number(customisationCharges) || 0) +
      Math.max(0, Number(packagingCharges) || 0) +
      Math.max(0, Number(deliveryCharges) || 0) +
      Math.max(0, Number(serviceFee) || 0));

  const uploadFile = async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/upload', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok || !data?.url) {
      throw new Error(data?.error || 'Upload failed');
    }
    return data.url as string;
  };

  const handleUploadQuotationPdf = async (file?: File | null) => {
    if (!file) return;
    setUploadingPdf(true);
    try {
      const url = await uploadFile(file);
      setPdfUrl(url);
      setPdfName(file.name);
      onShowToast('Quotation PDF uploaded');
    } catch (err: unknown) {
      onShowToast(err instanceof Error ? err.message : 'PDF upload failed');
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleUploadFinishedPhoto = async (file?: File | null) => {
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const url = await uploadFile(file);
      setFinishedPhotos((prev) => [...prev, url]);
      onShowToast('Finished photo uploaded');
    } catch (err: unknown) {
      onShowToast(err instanceof Error ? err.message : 'Photo upload failed');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSendQuote = async () => {
    if (!selectedOrder) return;
    if (!pdfUrl.trim()) {
      onShowToast('Please upload the Quotation PDF before sending');
      return;
    }
    if (computedTotal <= 0) {
      onShowToast('Total quotation amount must be greater than ₹0');
      return;
    }

    const token = localStorage.getItem('visasra_admin_jwt');
    setSavingQuote(true);
    try {
      const res = await fetch(`/api/admin/custom-orders/${encodeURIComponent(selectedOrder.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'send_quote',
          quotationPdfUrl: pdfUrl.trim(),
          quotationPdfName: pdfName.trim() || `Quotation-${selectedOrder.orderNumber}.pdf`,
          productCost: Number(productCost) || 0,
          customisationCharges: Number(customisationCharges) || 0,
          packagingCharges: Number(packagingCharges) || 0,
          deliveryCharges: Number(deliveryCharges) || 0,
          serviceFee: Number(serviceFee) || 0,
          estimatedDeliveryDate: estimatedDeliveryDate.trim() || null,
          adminQuoteNote: adminQuoteNote.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onShowToast(data?.error || 'Failed to send quotation');
        return;
      }
      await onRefresh();
      onShowToast(`PDF Quotation sent to customer for #${selectedOrder.orderNumber}`);
    } catch {
      onShowToast('Network error sending quotation');
    } finally {
      setSavingQuote(false);
    }
  };

  const handleSaveFulfillment = async () => {
    if (!selectedOrder) return;
    const token = localStorage.getItem('visasra_admin_jwt');
    setSavingFulfillment(true);
    try {
      const res = await fetch(`/api/admin/custom-orders/${encodeURIComponent(selectedOrder.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'update_fulfillment',
          status: fulfillStatus,
          finishedPhotos,
          parcelWeightKg: parcelWeightKg ? Number(parcelWeightKg) : null,
          parcelDimensions: parcelDimensions.trim() || null,
          carrier: carrier.trim() || null,
          trackingNumber: trackingNumber.trim() || null,
          trackingUrl: trackingUrl.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onShowToast(data?.error || 'Failed to update fulfillment');
        return;
      }
      await onRefresh();
      onShowToast(`Fulfillment updated for #${selectedOrder.orderNumber}`);
    } catch {
      onShowToast('Network error saving fulfillment');
    } finally {
      setSavingFulfillment(false);
    }
  };

  return (
    <>
      {/* KPI Stats */}
      <div className="grid g4" style={{ marginBottom: 20 }}>
        <div className="kpi" style={{ ['--c' as string]: '#1B5AA6' }}>
          <div className="l">Total Custom &amp; Shop Requests</div>
          <div className="v">{customOrders.length}</div>
          <div className="s">Customisation &amp; Preferred Shop Sourcing</div>
        </div>

        <div className="kpi" style={{ ['--c' as string]: needsQuoteCount > 0 ? '#B3261E' : '#2F7D4A' }}>
          <div className="l">Needs PDF Quotation</div>
          <div className="v">{needsQuoteCount}</div>
          <div className="s">{needsQuoteCount > 0 ? 'Prepare vendor quote & PDF' : 'All requests quoted'}</div>
        </div>

        <div className="kpi" style={{ ['--c' as string]: '#D97706' }}>
          <div className="l">Awaiting Customer 100% Pay</div>
          <div className="v">{quotedPendingCount}</div>
          <div className="s">Quotation sent to customer</div>
        </div>

        <div className="kpi" style={{ ['--c' as string]: '#166534' }}>
          <div className="l">100% Paid · To Buy &amp; Pack</div>
          <div className="v">{paidToSourceCount}</div>
          <div className="s">{shippedCount} shipped in transit</div>
        </div>
      </div>

      {/* Filter Pills */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        {[
          { key: 'all', label: `All (${customOrders.length})` },
          { key: 'needs_quote', label: `Needs Quote (${needsQuoteCount})` },
          { key: 'quoted', label: `Awaiting Pay (${quotedPendingCount})` },
          { key: 'paid_active', label: `Paid · To Source/Pack (${paidToSourceCount})` },
          { key: 'shipped', label: `Shipped (${shippedCount})` },
          { key: 'delivered', label: 'Delivered' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key as typeof filter)}
            className={filter === tab.key ? 'btn' : 'btn o'}
            style={{
              padding: '7px 14px',
              fontSize: 12.5,
              borderRadius: 999,
              background: filter === tab.key ? '#092B55' : '#fff',
              color: filter === tab.key ? '#fff' : '#092B55',
              borderColor: filter === tab.key ? '#092B55' : '#CBDBEE',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Custom Orders Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#F8FAFC', textAlign: 'left', fontSize: 12, color: '#475569' }}>
              <th style={{ padding: '12px 14px' }}>Request #</th>
              <th style={{ padding: '12px 14px' }}>Mode &amp; Customer</th>
              <th style={{ padding: '12px 14px' }}>Products &amp; Stores</th>
              <th style={{ padding: '12px 14px' }}>Delivery Target</th>
              <th style={{ padding: '12px 14px' }}>Quote / 100% Pay</th>
              <th style={{ padding: '12px 14px' }}>Status</th>
              <th style={{ padding: '12px 14px', textAlign: 'right' }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((co) => (
              <tr
                key={co.id}
                style={{ borderTop: '1px solid #E2E8F0', fontSize: 13, cursor: 'pointer' }}
                onClick={() => openInspector(co)}
              >
                <td style={{ padding: '12px 14px', fontWeight: 800, color: '#092B55' }}>
                  #{co.orderNumber}
                </td>
                <td style={{ padding: '12px 14px' }}>
                  <div style={{ fontWeight: 700, color: '#092B55' }}>{co.user?.name || 'Customer'}</div>
                  <div style={{ fontSize: 11.5, color: '#64748B' }}>
                    {co.contactNumber || co.user?.phone || 'Custom Request'}
                  </div>
                </td>
                <td style={{ padding: '12px 14px' }}>
                  <div style={{ fontWeight: 700 }}>
                    {co.items.length} Product{co.items.length > 1 ? 's' : ''}: {co.items[0]?.productName}
                  </div>
                  <div style={{ fontSize: 11.5, color: '#64748B' }}>
                    {Array.from(
                      new Set(
                        co.items.map((it) =>
                          it.vendorMode === 'find_for_me' ? 'Find Vendor' : it.vendorName || 'Store Specified'
                        )
                      )
                    ).join(' | ')}
                  </div>
                </td>
                <td style={{ padding: '12px 14px' }}>
                  <div style={{ fontWeight: 600 }}>{co.requiredDeliveryDate || '—'}</div>
                  <div style={{ fontSize: 11.5, color: '#64748B' }}>{co.cityArea}</div>
                </td>
                <td style={{ padding: '12px 14px' }}>
                  <div style={{ fontWeight: 800, color: '#092B55' }}>
                    {Number(co.totalQuotedAmount) > 0
                      ? `₹${Number(co.totalQuotedAmount).toLocaleString('en-IN')}`
                      : 'Not Quoted Yet'}
                  </div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: co.paymentStatus === 'paid' ? '#166534' : '#D97706' }}>
                    {co.paymentStatus === 'paid' ? '100% Paid' : co.quotationPdfUrl ? 'PDF Attached' : 'Pending PDF'}
                  </div>
                </td>
                <td style={{ padding: '12px 14px' }}>
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '4px 10px',
                      borderRadius: 999,
                      fontSize: 11.5,
                      fontWeight: 800,
                      background: co.paymentStatus === 'paid' ? '#DCFCE7' : '#EFF6FF',
                      color: co.paymentStatus === 'paid' ? '#166534' : '#092B55',
                    }}
                  >
                    {co.status.replace(/_/g, ' ')}
                  </span>
                </td>
                <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                  <button
                    type="button"
                    className="btn o"
                    style={{ padding: '6px 12px', fontSize: 12 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      openInspector(co);
                    }}
                  >
                    Inspect &amp; Quote
                  </button>
                </td>
              </tr>
            ))}

            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} style={{ padding: 32, textAlign: 'center', color: '#64748B' }}>
                  No customisation or go-to-shop requests match this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Detailed Custom Order + Quotation PDF Drawer Modal */}
      {selectedOrder && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            zIndex: 99900,
            display: 'flex',
            justifyContent: 'flex-end',
          }}
          onClick={() => setSelectedId(null)}
        >
          <div
            style={{
              width: 'min(760px, 100vw)',
              height: '100%',
              background: '#fff',
              overflowY: 'auto',
              padding: 24,
              boxShadow: '-12px 0 40px rgba(15, 23, 42, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              gap: 18,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #E2E8F0', paddingBottom: 12 }}>
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 800, color: '#1B5AA6', textTransform: 'uppercase' }}>
                  Customisation &amp; Store Request
                </div>
                <h2 style={{ margin: '2px 0 0', fontSize: 22, color: '#092B55' }}>
                  #{selectedOrder.orderNumber} &middot; {selectedOrder.user?.name || 'Customer'}
                </h2>
                <div style={{ fontSize: 12.5, color: '#64748B' }}>
                  {selectedOrder.user?.email} &middot; Contact: {selectedOrder.contactNumber} &middot; Required by {selectedOrder.requiredDeliveryDate}
                </div>
              </div>
              <button
                type="button"
                className="btn o"
                onClick={() => setSelectedId(null)}
              >
                Close ✕
              </button>
            </div>

            {/* Customer Revision Alert */}
            {selectedOrder.customerRevisionNote && (
              <div style={{ background: '#FFF7ED', border: '1px solid #FED7AA', borderRadius: 12, padding: 12, fontSize: 13, color: '#9A3412' }}>
                <strong>Customer Revision / Note:</strong> {selectedOrder.customerRevisionNote}
              </div>
            )}

            {/* Delivery Destination */}
            <div style={{ background: '#F8FAFC', borderRadius: 12, padding: 12, fontSize: 13 }}>
              <strong style={{ color: '#092B55' }}>Delivery Address &amp; Schedule:</strong>{' '}
              {(selectedOrder.deliveryAddress as { line1?: string } | null)?.line1 || selectedOrder.cityArea} &middot;{' '}
              City: {selectedOrder.cityArea} &middot; Time: {selectedOrder.preferredDeliveryTime || 'Anytime'}
              {selectedOrder.eventDate ? ` · Event Date: ${selectedOrder.eventDate}` : ''}
            </div>

            {/* Requested Products & Per-Product Stores */}
            <div>
              <h3 style={{ margin: '0 0 10px', fontSize: 15, color: '#092B55' }}>
                Products &amp; Store Sourcing Details ({selectedOrder.items.length})
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {selectedOrder.items.map((it, idx) => (
                  <div
                    key={it.id}
                    style={{
                      border: '1px solid #CBD5E1',
                      borderRadius: 12,
                      padding: 12,
                      display: 'flex',
                      gap: 12,
                      alignItems: 'flex-start',
                    }}
                  >
                    <LoadingImage
                      src={it.referenceImage}
                      alt={it.productName}
                      loadingText="Loading..."
                      onClick={() => onZoomImage(it.referenceImage)}
                      style={{ width: 72, height: 72, borderRadius: 10, objectFit: 'cover', cursor: 'zoom-in', border: '1px solid #E2E8F0' }}
                    />
                    <div style={{ flex: 1, fontSize: 13 }}>
                      <div style={{ fontWeight: 800, color: '#0F172A', fontSize: 14 }}>
                        {idx + 1}. {it.productName} &middot; Qty: {it.quantity}
                      </div>
                      <div style={{ color: '#334155', marginTop: 3 }}>{it.productDescription}</div>
                      <div style={{ color: '#64748B', fontSize: 12, marginTop: 4 }}>
                        Category: {it.productCategory} {it.brand ? `· Brand: ${it.brand}` : ''} · Approx Budget: ₹
                        {Number(it.approxBudget).toLocaleString('en-IN')} ({it.budgetType})
                      </div>

                      <div style={{ marginTop: 6, padding: '6px 10px', borderRadius: 8, background: '#F8FAFC', border: '1px solid #E2E8F0', color: '#092B55', fontSize: 12 }}>
                        <strong>Store / Vendor:</strong>{' '}
                        {it.vendorMode === 'find_for_me'
                          ? 'Customer requested Visasra to find vendor'
                          : `${it.vendorName || '—'} ${it.shopLocation ? `(${it.shopLocation})` : ''} ${it.vendorPhone ? `· ${it.vendorPhone}` : ''}`}
                        {it.productLink && (
                          <span>
                            {' '}
                            ·{' '}
                            <a href={it.productLink} target="_blank" rel="noopener noreferrer" style={{ color: '#1B5AA6', fontWeight: 700 }}>
                              Link ↗
                            </a>
                          </span>
                        )}
                      </div>

                      {it.productScreenshot && (
                        <div style={{ marginTop: 6 }}>
                          <button
                            type="button"
                            onClick={() => onZoomImage(it.productScreenshot!)}
                            style={{ fontSize: 11.5, color: '#1B5AA6', fontWeight: 700, border: 'none', background: 'none', padding: 0, cursor: 'pointer' }}
                          >
                            View Store/Product Screenshot ↗
                          </button>
                        </div>
                      )}

                      {Array.isArray(it.customisationTypes) && it.customisationTypes.length > 0 && (
                        <div style={{ marginTop: 6, fontSize: 12, color: '#1B5AA6', fontWeight: 700 }}>
                          Customisation: {it.customisationTypes.join(', ')}
                        </div>
                      )}
                      {it.specialInstructions && (
                        <div style={{ marginTop: 4, fontSize: 12, color: '#475569' }}>
                          <strong>Special Instructions:</strong> {it.specialInstructions}
                        </div>
                      )}
                      {Array.isArray(it.designFiles) && it.designFiles.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                          {it.designFiles.map((df, fIdx) => {
                            const fileObj = typeof df === 'string' ? { url: df, name: `Design ${fIdx + 1}` } : df;
                            return (
                              <a
                                key={`${fileObj.url}-${fIdx}`}
                                href={fileObj.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ fontSize: 11.5, background: '#EFF6FF', padding: '3px 8px', borderRadius: 6, color: '#1D4ED8', fontWeight: 700 }}
                              >
                                {fileObj.name || `Design File ${fIdx + 1}`} ↗
                              </a>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* ADMIN QUOTATION PDF + 5-LINE PRICE BUILDER */}
            <div style={{ border: '1.5px solid #CBDBEE', borderRadius: 14, padding: 16, background: '#F8FAFC' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <h3 style={{ margin: 0, fontSize: 15.5, color: '#092B55' }}>
                  Official Quotation PDF &amp; 100% Quote Breakdown
                </h3>
                {selectedOrder.paymentStatus === 'paid' && (
                  <span style={{ background: '#DCFCE7', color: '#166534', padding: '4px 10px', borderRadius: 999, fontSize: 11.5, fontWeight: 800 }}>
                    Locked · 100% Paid
                  </span>
                )}
              </div>

              {/* PDF Uploader */}
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 5, color: '#092B55' }}>
                  Upload Quotation PDF (Required so customer can view &amp; confirm) *
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <label
                    style={{
                      padding: '8px 14px',
                      borderRadius: 10,
                      background: '#092B55',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: 12.5,
                      cursor: selectedOrder.paymentStatus === 'paid' ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <input
                      type="file"
                      accept="application/pdf"
                      disabled={selectedOrder.paymentStatus === 'paid' || uploadingPdf}
                      style={{ display: 'none' }}
                      onChange={(e) => handleUploadQuotationPdf(e.target.files?.[0])}
                    />
                    {uploadingPdf ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <LoadingSpinner size={14} color="#FFFFFF" />
                        <span>Uploading PDF...</span>
                      </span>
                    ) : pdfUrl ? (
                      'Replace Quotation PDF'
                    ) : (
                      'Upload Quotation PDF (.pdf)'
                    )}
                  </label>
                  {pdfUrl && (
                    <a
                      href={pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ fontSize: 12.5, fontWeight: 700, color: '#1B5AA6' }}
                    >
                      {pdfName || 'View Uploaded PDF'} ↗
                    </a>
                  )}
                </div>
              </div>

              {/* 5 Charge Fields */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Product Cost (₹)
                  <input
                    type="number"
                    disabled={selectedOrder.paymentStatus === 'paid'}
                    value={productCost}
                    onChange={(e) => setProductCost(e.target.value)}
                    style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1' }}
                  />
                </label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Customisation Charges (₹)
                  <input
                    type="number"
                    disabled={selectedOrder.paymentStatus === 'paid'}
                    value={customisationCharges}
                    onChange={(e) => setCustomisationCharges(e.target.value)}
                    style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1' }}
                  />
                </label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Packaging Charges (₹)
                  <input
                    type="number"
                    disabled={selectedOrder.paymentStatus === 'paid'}
                    value={packagingCharges}
                    onChange={(e) => setPackagingCharges(e.target.value)}
                    style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1' }}
                  />
                </label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Delivery Charges (₹)
                  <input
                    type="number"
                    disabled={selectedOrder.paymentStatus === 'paid'}
                    value={deliveryCharges}
                    onChange={(e) => setDeliveryCharges(e.target.value)}
                    style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1' }}
                  />
                </label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Service / Handling Fee (₹)
                  <input
                    type="number"
                    disabled={selectedOrder.paymentStatus === 'paid'}
                    value={serviceFee}
                    onChange={(e) => setServiceFee(e.target.value)}
                    style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1' }}
                  />
                </label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Est. Delivery Date
                  <input
                    type="text"
                    placeholder="e.g. 25 Dec 2026"
                    disabled={selectedOrder.paymentStatus === 'paid'}
                    value={estimatedDeliveryDate}
                    onChange={(e) => setEstimatedDeliveryDate(e.target.value)}
                    style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1' }}
                  />
                </label>
              </div>

              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginTop: 10 }}>
                Quote Note for Customer (Optional)
                <input
                  type="text"
                  disabled={selectedOrder.paymentStatus === 'paid'}
                  placeholder="Vendor availability, lead time, or material notes..."
                  value={adminQuoteNote}
                  onChange={(e) => setAdminQuoteNote(e.target.value)}
                  style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1' }}
                />
              </label>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, flexWrap: 'wrap', gap: 10 }}>
                <div style={{ fontSize: 16, fontWeight: 800, color: '#092B55' }}>
                  Total Quote (100% Payable): ₹{computedTotal.toLocaleString('en-IN')}
                </div>
                {selectedOrder.paymentStatus !== 'paid' && (
                  <button
                    type="button"
                    disabled={savingQuote}
                    onClick={handleSendQuote}
                    style={{
                      padding: '10px 18px',
                      borderRadius: 10,
                      border: 'none',
                      background: '#092B55',
                      color: '#fff',
                      fontWeight: 800,
                      cursor: savingQuote ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {savingQuote ? 'Sending...' : 'Send Quotation PDF to Customer'}
                  </button>
                )}
              </div>
            </div>

            {/* ADMIN BUYING, FINISHED PHOTOS & SHIPPING DISPATCH (UNLOCKED AFTER 100% PAY) */}
            <div
              style={{
                border: '1.5px solid #BFDBFE',
                borderRadius: 14,
                padding: 16,
                background: selectedOrder.paymentStatus === 'paid' ? '#EFF6FF' : '#F8FAFC',
                opacity: selectedOrder.paymentStatus === 'paid' ? 1 : 0.65,
              }}
            >
              <h3 style={{ margin: '0 0 6px', fontSize: 15.5, color: '#092B55' }}>
                Buy, Pack, Finished Photos &amp; Dispatch
              </h3>
              {selectedOrder.paymentStatus !== 'paid' ? (
                <div style={{ fontSize: 12.5, color: '#92400E', fontWeight: 700 }}>
                  Waiting for customer to pay 100% of the quotation before starting purchase &amp; dispatch.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                    <label style={{ fontSize: 12, fontWeight: 700 }}>
                      Order Stage
                      <select
                        value={fulfillStatus}
                        onChange={(e) => setFulfillStatus(e.target.value)}
                        style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1' }}
                      >
                        <option value="confirmed">Confirmed (100% Paid)</option>
                        <option value="in_production">Buying / Customising</option>
                        <option value="packed">Packed at Dark Store</option>
                        <option value="shipped">Shipped (Courier Dispatched)</option>
                        <option value="delivered">Delivered</option>
                      </select>
                    </label>
                    <label style={{ fontSize: 12, fontWeight: 700 }}>
                      Parcel Weight (kg)
                      <input
                        type="number"
                        step="0.1"
                        value={parcelWeightKg}
                        onChange={(e) => setParcelWeightKg(e.target.value)}
                        style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1' }}
                      />
                    </label>
                    <label style={{ fontSize: 12, fontWeight: 700 }}>
                      Dimensions (L×W×H cm)
                      <input
                        type="text"
                        value={parcelDimensions}
                        onChange={(e) => setParcelDimensions(e.target.value)}
                        placeholder="e.g. 30x25x15 cm"
                        style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1' }}
                      />
                    </label>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                    <label style={{ fontSize: 12, fontWeight: 700 }}>
                      Courier Carrier
                      <input
                        type="text"
                        value={carrier}
                        onChange={(e) => setCarrier(e.target.value)}
                        placeholder="DHL / FedEx / BlueDart / DTDC"
                        style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1' }}
                      />
                    </label>
                    <label style={{ fontSize: 12, fontWeight: 700 }}>
                      Tracking / AWB Number
                      <input
                        type="text"
                        value={trackingNumber}
                        onChange={(e) => setTrackingNumber(e.target.value)}
                        style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1' }}
                      />
                    </label>
                    <label style={{ fontSize: 12, fontWeight: 700 }}>
                      Tracking URL
                      <input
                        type="url"
                        value={trackingUrl}
                        onChange={(e) => setTrackingUrl(e.target.value)}
                        style={{ width: '100%', marginTop: 4, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1' }}
                      />
                    </label>
                  </div>

                  {/* Finished Product Photos */}
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                      Finished Product &amp; Packed Parcel Photos
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                      {finishedPhotos.map((url, idx) => (
                        <div key={`${url}-${idx}`} style={{ position: 'relative' }}>
                          <LoadingImage
                            src={url}
                            alt={`Finished ${idx + 1}`}
                            loadingText="Loading..."
                            onClick={() => onZoomImage(url)}
                            style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, cursor: 'zoom-in', border: '1px solid #93C5FD' }}
                          />
                          <button
                            type="button"
                            onClick={() => setFinishedPhotos((prev) => prev.filter((_, i) => i !== idx))}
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
                      <label
                        style={{
                          padding: '8px 12px',
                          borderRadius: 8,
                          background: '#fff',
                          border: '1px dashed #3B82F6',
                          fontSize: 12,
                          fontWeight: 700,
                          color: '#1D4ED8',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          disabled={uploadingPhoto}
                          style={{ display: 'none' }}
                          onChange={(e) => handleUploadFinishedPhoto(e.target.files?.[0])}
                        />
                        {uploadingPhoto ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <LoadingSpinner size={14} color="#1D4ED8" />
                            <span>Uploading photo...</span>
                          </span>
                        ) : (
                          '+ Add Finished Photo'
                        )}
                      </label>
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
                    <button
                      type="button"
                      disabled={savingFulfillment}
                      onClick={handleSaveFulfillment}
                      className="btn"
                      style={{ background: '#0F766E', color: '#fff', border: 'none', padding: '10px 18px' }}
                    >
                      {savingFulfillment ? 'Saving...' : 'Save Fulfillment & Tracking'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
