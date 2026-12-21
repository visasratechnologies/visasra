'use client';

import React, { useEffect, useRef, useState } from 'react';

export interface CropSpec {
  key: string;
  label: string;
  ratioLabel: string;
  ratio: number; // width / height
  outputWidth: number;
  outputHeight: number;
  pxLabel: string;
}

interface ImageCropModalProps {
  open: boolean;
  sourceFile: File | null;
  sourceUrl: string | null;
  spec: CropSpec;
  authToken: string | null;
  onClose: () => void;
  onComplete: (uploadedUrl: string) => void;
  onError: (msg: string) => void;
}

export const CROP_SPECS: Record<string, CropSpec> = {
  card: {
    key: 'card',
    label: 'Unified Card Image (Special / Category / Subcategory / Product)',
    ratioLabel: '10:11 (4 / 4.4)',
    ratio: 4 / 4.4,
    outputWidth: 800,
    outputHeight: 880,
    pxLabel: '800 × 880 px',
  },
  banner_desktop: {
    key: 'banner_desktop',
    label: 'Widescreen Banner (Laptop / Desktop)',
    ratioLabel: '16:6 (8:3)',
    ratio: 16 / 6,
    outputWidth: 1600,
    outputHeight: 600,
    pxLabel: '1600 × 600 px',
  },
  banner_tablet: {
    key: 'banner_tablet',
    label: 'Tablet Hero Banner (iPad / Tab)',
    ratioLabel: '13:5',
    ratio: 13 / 5,
    outputWidth: 1300,
    outputHeight: 500,
    pxLabel: '1300 × 500 px',
  },
  banner_mobile: {
    key: 'banner_mobile',
    label: 'Mobile Header Banner',
    ratioLabel: '2:1',
    ratio: 2 / 1,
    outputWidth: 900,
    outputHeight: 450,
    pxLabel: '900 × 450 px',
  },
};

export function ImageCropModal({
  open,
  sourceFile,
  sourceUrl,
  spec,
  authToken,
  onClose,
  onComplete,
  onError,
}: ImageCropModalProps) {
  const [activeSpec, setActiveSpec] = useState<CropSpec>(spec);
  const [localSrc, setLocalSrc] = useState<string>('');
  const [loadingSrc, setLoadingSrc] = useState(false);
  const [natSize, setNatSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [bgColor, setBgColor] = useState<string>('#FFFFFF');
  const [showLiveOverlay, setShowLiveOverlay] = useState<boolean>(true);
  const [saving, setSaving] = useState(false);

  const dragRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ dragging: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setActiveSpec(spec);
  }, [spec]);

  // Compute interactive preview box dimensions so it always fits cleanly inside the modal
  const getFrameDims = (ratio: number) => {
    const maxW = 540;
    const maxH = 380;
    let w = maxW;
    let h = w / ratio;
    if (h > maxH) {
      h = maxH;
      w = h * ratio;
    }
    return { frameW: Math.round(w), frameH: Math.round(h) };
  };

  const { frameW, frameH } = getFrameDims(activeSpec.ratio);

  // Load local object URL or fetch remote image cleanly via same-origin / proxy
  useEffect(() => {
    if (!open) return;
    let objectUrlToRevoke: string | null = null;
    let cancelled = false;

    const init = async () => {
      setNatSize(null);
      setZoom(1);
      setOffset({ x: 0, y: 0 });

      if (sourceFile) {
        const objUrl = URL.createObjectURL(sourceFile);
        objectUrlToRevoke = objUrl;
        if (!cancelled) setLocalSrc(objUrl);
        return;
      }

      if (sourceUrl) {
        // Local public path or data/blob URL works directly
        if (!sourceUrl.startsWith('http://') && !sourceUrl.startsWith('https://')) {
          if (!cancelled) setLocalSrc(sourceUrl);
          return;
        }
        // Remote HTTPS URL: fetch via founder proxy so Canvas export never hits CORS taint
        setLoadingSrc(true);
        try {
          const res = await fetch(
            `/api/dev/image-proxy?url=${encodeURIComponent(sourceUrl)}`,
            { headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} }
          );
          if (!res.ok) throw new Error('Could not load image for cropping');
          const blob = await res.blob();
          const objUrl = URL.createObjectURL(blob);
          objectUrlToRevoke = objUrl;
          if (!cancelled) setLocalSrc(objUrl);
        } catch (err: unknown) {
          if (!cancelled) {
            onError(err instanceof Error ? err.message : 'Unable to load remote image for cropping');
            onClose();
          }
        } finally {
          if (!cancelled) setLoadingSrc(false);
        }
      }
    };

    init();

    return () => {
      cancelled = true;
      if (objectUrlToRevoke) URL.revokeObjectURL(objectUrlToRevoke);
    };
  }, [open, sourceFile, sourceUrl, authToken, onClose, onError]);

  if (!open) return null;

  // Base cover scale: makes image cover the crop frame completely at zoom = 1
  const baseScale = natSize
    ? Math.max(frameW / natSize.w, frameH / natSize.h)
    : 1;

  const fitScaleRatio = natSize
    ? Math.min(frameW / natSize.w, frameH / natSize.h) / baseScale
    : 1;

  const dispW = natSize ? natSize.w * baseScale * zoom : frameW;
  const dispH = natSize ? natSize.h * baseScale * zoom : frameH;

  const imgLeft = (frameW - dispW) / 2 + offset.x;
  const imgTop = (frameH - dispH) / 2 + offset.y;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.dragging) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset({
      x: dragRef.current.origX + dx,
      y: dragRef.current.origY + dy,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.dragging) {
      dragRef.current.dragging = false;
      try {
        (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.08 : -0.08;
    setZoom((prev) => Math.min(4, Math.max(0.25, Number((prev + delta).toFixed(2)))));
  };

  const uploadBlobToServer = async (blob: Blob, filename: string) => {
    const formData = new FormData();
    formData.append('file', blob, filename);
    const res = await fetch('/api/upload', {
      method: 'POST',
      body: formData,
    });
    const data = await res.json();
    if (!res.ok || !data.success || !data.url) {
      throw new Error(data.error || 'Upload failed');
    }
    return data.url as string;
  };

  const handleCropAndUpload = async () => {
    if (!imgRef.current || !natSize) return;
    setSaving(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = activeSpec.outputWidth;
      canvas.height = activeSpec.outputHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas not supported');

      // Fill background (shows if user zoomed out below cover)
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Scale preview coordinates to exact output canvas pixels
      const k = activeSpec.outputWidth / frameW;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(
        imgRef.current,
        imgLeft * k,
        imgTop * k,
        dispW * k,
        dispH * k
      );

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.92)
      );
      if (!blob) throw new Error('Failed to generate cropped image');

      const baseName = sourceFile?.name
        ? sourceFile.name.replace(/\.[^/.]+$/, '')
        : 'cropped';
      const uploadedUrl = await uploadBlobToServer(blob, `${baseName}_${activeSpec.outputWidth}x${activeSpec.outputHeight}.jpg`);
      onComplete(uploadedUrl);
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Failed to crop & upload image');
    } finally {
      setSaving(false);
    }
  };

  const handleSkipCropUpload = async () => {
    if (!sourceFile) return;
    setSaving(true);
    try {
      const uploadedUrl = await uploadBlobToServer(sourceFile, sourceFile.name || 'image.jpg');
      onComplete(uploadedUrl);
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(2, 6, 17, 0.88)',
      backdropFilter: 'blur(8px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 100,
      padding: 16,
    }}>
      <div style={{
        width: '100%',
        maxWidth: 740,
        background: '#0E1B33',
        borderRadius: 22,
        border: '1px solid #1E3A66',
        padding: 24,
        boxShadow: '0 25px 70px rgba(0,0,0,0.85)',
        maxHeight: '95vh',
        overflowY: 'auto',
      }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14, borderBottom: '1px solid #1E3A66', paddingBottom: 12 }}>
          <div>
            <h3 style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 800, color: '#FFFFFF' }}>
              ✂️ Crop, Drag &amp; Position Image
            </h3>
            <div style={{ fontSize: 12.5, color: '#94A3B8', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              <span style={{ color: '#38BDF8', fontWeight: 700 }}>{activeSpec.label}</span>
              <span style={{ background: '#070F1E', border: '1px solid #1E3A66', color: '#34D399', padding: '2px 8px', borderRadius: 6, fontSize: 11, fontWeight: 800 }}>
                Ratio: {activeSpec.ratioLabel} · Output: {activeSpec.pxLabel}
              </span>
              {natSize && (
                <span style={{ color: '#CBD5E1', fontSize: 11 }}>
                  Uploaded: {natSize.w} × {natSize.h} px
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', color: '#94A3B8', fontSize: 20, cursor: 'pointer', padding: 4 }}
          >
            ✕
          </button>
        </div>

        {/* Instruction Tip */}
        <div style={{ fontSize: 12, color: '#BAE6FD', background: 'rgba(2, 132, 199, 0.14)', border: '1px solid rgba(56, 189, 248, 0.3)', borderRadius: 10, padding: '8px 12px', marginBottom: 14 }}>
          👆 <strong>Drag the image directly</strong> inside the frame below to move it left/right/up/down. Use the <strong>Zoom</strong> slider (or scroll wheel) to zoom in or zoom out so wide images fit perfectly.
        </div>

        {/* Interactive Drag & Crop Stage */}
        <div style={{
          background: '#050B16',
          borderRadius: 14,
          border: '1px solid #1E3A66',
          padding: 18,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: 280,
          marginBottom: 16,
        }}>
          {loadingSrc ? (
            <div style={{ color: '#38BDF8', fontSize: 13, fontWeight: 700 }}>Loading image into editor...</div>
          ) : (
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
              style={{
                width: frameW,
                height: frameH,
                position: 'relative',
                overflow: 'hidden',
                borderRadius: activeSpec.key === 'card' ? 16 : 16,
                border: '2px solid #38BDF8',
                boxShadow: '0 12px 32px rgba(0,0,0,0.6)',
                background: bgColor,
                cursor: dragRef.current.dragging ? 'grabbing' : 'grab',
                touchAction: 'none',
                userSelect: 'none',
              }}
            >
              {localSrc && (
                <img
                  ref={imgRef}
                  src={localSrc}
                  alt="Crop target"
                  draggable={false}
                  onLoad={(e) => {
                    const el = e.currentTarget;
                    setNatSize({ w: el.naturalWidth, h: el.naturalHeight });
                    setZoom(1);
                    setOffset({ x: 0, y: 0 });
                  }}
                  style={{
                    position: 'absolute',
                    left: imgLeft,
                    top: imgTop,
                    width: dispW,
                    height: dispH,
                    maxWidth: 'none',
                    maxHeight: 'none',
                    pointerEvents: 'none',
                    userSelect: 'none',
                  }}
                />
              )}

              {/* Rule-of-Thirds & Exact Live Storefront Safe-Zone Overlay */}
              <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 3 }}>
                <div style={{ position: 'absolute', left: '33.33%', top: 0, bottom: 0, width: 1, background: 'rgba(255,255,255,0.2)' }} />
                <div style={{ position: 'absolute', left: '66.66%', top: 0, bottom: 0, width: 1, background: 'rgba(255,255,255,0.2)' }} />
                <div style={{ position: 'absolute', top: '33.33%', left: 0, right: 0, height: 1, background: 'rgba(255,255,255,0.2)' }} />
                <div style={{ position: 'absolute', top: '66.66%', left: 0, right: 0, height: 1, background: 'rgba(255,255,255,0.2)' }} />
                {showLiveOverlay && activeSpec.key === 'card' && (
                  <div style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'linear-gradient(180deg, rgba(0,0,0,0) 48%, rgba(10,25,47,0.72) 82%, rgba(5,15,30,0.92) 100%)',
                    display: 'flex',
                    alignItems: 'flex-end',
                    padding: '16px 16px 14px',
                  }}>
                    <span style={{ fontSize: 13.5, fontWeight: 800, color: '#FFFFFF', textShadow: '0 2px 6px rgba(0,0,0,0.8)' }}>
                      Live Card Title Safe Zone
                    </span>
                  </div>
                )}
                {showLiveOverlay && (activeSpec.key === 'banner_desktop' || activeSpec.key === 'banner_mobile') && (
                  <div style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'linear-gradient(180deg, transparent 52%, rgba(5,15,30,0.78) 100%)',
                    display: 'flex',
                    alignItems: 'flex-end',
                    padding: '14px 18px',
                  }}>
                    <span style={{ fontSize: 15, fontWeight: 800, color: '#FFFFFF', textShadow: '0 2px 8px rgba(0,0,0,0.5)' }}>
                      Category / Collection Title Zone
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Zoom & Positioning Controls */}
        <div style={{ background: '#070F1E', borderRadius: 12, border: '1px solid #1E3A66', padding: 14, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: '#94A3B8', minWidth: 78 }}>
              🔍 Zoom ({Math.round(zoom * 100)}%)
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.1).toFixed(2))))}
              style={{ width: 28, height: 28, borderRadius: 6, background: '#1E3A66', color: '#fff', border: 'none', fontWeight: 800, cursor: 'pointer' }}
            >
              −
            </button>
            <input
              type="range"
              min={0.25}
              max={4}
              step={0.02}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              style={{ flex: 1, minWidth: 140, accentColor: '#38BDF8', cursor: 'pointer' }}
            />
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(4, Number((z + 0.1).toFixed(2))))}
              style={{ width: 28, height: 28, borderRadius: 6, background: '#1E3A66', color: '#fff', border: 'none', fontWeight: 800, cursor: 'pointer' }}
            >
              +
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setOffset({ x: 0, y: 0 });
                }}
                style={{ padding: '5px 10px', borderRadius: 7, background: '#1E3A66', color: '#E2E8F0', border: 'none', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
              >
                Fill Crop Box (100%)
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(Number(Math.max(0.25, fitScaleRatio).toFixed(2)));
                  setOffset({ x: 0, y: 0 });
                }}
                style={{ padding: '5px 10px', borderRadius: 7, background: '#1E3A66', color: '#38BDF8', border: 'none', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
              >
                Fit Whole Image Inside
              </button>
              <button
                type="button"
                onClick={() => setOffset({ x: 0, y: 0 })}
                style={{ padding: '5px 10px', borderRadius: 7, background: '#1E3A66', color: '#94A3B8', border: 'none', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
              >
                Re-Center
              </button>
              <button
                type="button"
                onClick={() => setShowLiveOverlay((v) => !v)}
                style={{
                  padding: '5px 10px',
                  borderRadius: 7,
                  background: showLiveOverlay ? '#0284C7' : '#1E3A66',
                  color: '#FFFFFF',
                  border: 'none',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {showLiveOverlay ? 'Live Overlay: On' : 'Live Overlay: Off'}
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 11, color: '#94A3B8' }}>Fill BG:</span>
              {(['#FFFFFF', '#0A192F', '#000000'] as const).map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => setBgColor(col)}
                  title={`Background ${col}`}
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 5,
                    background: col,
                    border: bgColor === col ? '2px solid #38BDF8' : '1px solid #475569',
                    cursor: 'pointer',
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            {sourceFile && (
              <button
                type="button"
                onClick={handleSkipCropUpload}
                disabled={saving}
                style={{ padding: '9px 14px', borderRadius: 8, background: '#1E3A66', border: 'none', color: '#CBD5E1', fontSize: 12.5, fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer' }}
              >
                Upload Original Without Crop
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              style={{ padding: '9px 16px', borderRadius: 8, background: 'none', border: '1px solid #334155', color: '#94A3B8', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleCropAndUpload}
              disabled={saving || !natSize}
              style={{
                padding: '9px 20px',
                borderRadius: 8,
                background: saving || !natSize ? '#0369A1' : '#0284C7',
                color: '#FFFFFF',
                border: 'none',
                fontSize: 13,
                fontWeight: 800,
                cursor: saving || !natSize ? 'not-allowed' : 'pointer',
              }}
            >
              {saving ? 'Cropping & Uploading...' : `✓ Crop (${activeSpec.pxLabel}) & Save`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
