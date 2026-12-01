'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface UpiQrCodeProps {
  upiId: string;
  payeeName?: string;
  amount?: number;
  note?: string;
  size?: number;
  onZoom?: (dataUrl: string) => void;
}

/**
 * Generates a scannable ISO-compliant UPI Payment QR code data URL using `qrcode`.
 */
export default function UpiQrCode({
  upiId,
  payeeName = 'Visasra Shopper',
  amount,
  note,
  size = 148,
  onZoom,
}: UpiQrCodeProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    const cleanUpi = upiId.trim();
    if (!cleanUpi) {
      setDataUrl('');
      return;
    }

    const params = new URLSearchParams({
      pa: cleanUpi,
      pn: (payeeName || 'Visasra Shopper').trim(),
      cu: 'INR',
    });
    if (typeof amount === 'number' && amount > 0) {
      params.set('am', amount.toFixed(2));
    }
    if (note && note.trim()) {
      params.set('tn', note.trim());
    }

    const upiUri = `upi://pay?${params.toString()}`;
    QRCode.toDataURL(upiUri, {
      width: Math.max(size * 2, 280),
      margin: 2,
      color: { dark: '#092B55', light: '#FFFFFF' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [upiId, payeeName, amount, note, size]);

  if (!dataUrl) {
    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: 12,
          border: '1px solid #CBD5E1',
          background: '#F8FAFC',
          display: 'grid',
          placeItems: 'center',
          fontSize: 11,
          color: '#64748B',
        }}
      >
        Generating QR...
      </div>
    );
  }

  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      <img
        src={dataUrl}
        alt={`UPI QR code for ${upiId}`}
        onClick={() => onZoom?.(dataUrl)}
        title={onZoom ? 'Click to enlarge UPI QR code' : undefined}
        style={{
          width: size,
          height: size,
          borderRadius: 12,
          border: '1.5px solid #BFDBFE',
          background: '#FFFFFF',
          padding: 4,
          boxShadow: '0 4px 12px rgba(9, 43, 85, 0.08)',
          cursor: onZoom ? 'zoom-in' : 'default',
          display: 'block',
        }}
      />
      <span style={{ fontSize: 10.5, fontWeight: 700, color: '#475569' }}>
        {onZoom ? 'Scan with GPay / PhonePe · Click to zoom' : 'Scan with GPay / PhonePe / Paytm'}
      </span>
    </div>
  );
}
