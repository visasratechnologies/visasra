'use client';

import React, { useEffect, useRef, useState } from 'react';

interface LoadingImageProps {
  src: string;
  alt: string;
  fallbackSrc?: string;
  onClick?: () => void;
  style?: React.CSSProperties;
  containerStyle?: React.CSSProperties;
  className?: string;
  loadingText?: string;
}

export function LoadingSpinner({ size = 18, color = '#0A3A6B' }: { size?: number; color?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="2.4"
      strokeLinecap="round"
      style={{ animation: 'visasraSpin 0.8s linear infinite', flexShrink: 0 }}
    >
      <style>{`@keyframes visasraSpin { to { transform: rotate(360deg); } }`}</style>
      <circle cx="12" cy="12" r="9" opacity="0.22" />
      <path d="M21 12a9 9 0 0 0-9-9" />
    </svg>
  );
}

/**
 * Image wrapper that displays an active loading spinner until decoded,
 * supports optional fallback URL, and shows a clear fallback state if unreachable.
 */
export function LoadingImage({
  src,
  alt,
  fallbackSrc,
  onClick,
  style,
  containerStyle,
  className,
  loadingText = 'Loading...',
}: LoadingImageProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [activeSrc, setActiveSrc] = useState<string>(src);
  const [loaded, setLoaded] = useState<boolean>(false);
  const [errored, setErrored] = useState<boolean>(false);

  useEffect(() => {
    setActiveSrc(src);
    setErrored(false);
    setLoaded(false);
  }, [src]);

  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [activeSrc]);

  const handleError = () => {
    if (fallbackSrc && activeSrc !== fallbackSrc) {
      setActiveSrc(fallbackSrc);
      setLoaded(false);
      return;
    }
    setErrored(true);
    setLoaded(true);
  };

  return (
    <div
      className={className}
      style={{
        position: 'relative',
        overflow: 'hidden',
        background: '#F1F5F9',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: style?.width ?? '100%',
        height: style?.height ?? 'auto',
        borderRadius: style?.borderRadius ?? 6,
        border: style?.border,
        cursor: onClick ? 'pointer' : style?.cursor,
        ...containerStyle,
      }}
      onClick={onClick}
    >
      {!loaded && !errored && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            background: '#F8FAFC',
            color: '#475569',
            fontSize: 11,
            fontWeight: 700,
            zIndex: 2,
            pointerEvents: 'none',
          }}
        >
          <LoadingSpinner size={18} color="#0A3A6B" />
          <span>{loadingText}</span>
        </div>
      )}

      {errored ? (
        <div
          style={{
            padding: 8,
            textAlign: 'center',
            fontSize: 11,
            fontWeight: 700,
            color: '#64748B',
          }}
        >
          Unable to load image
        </div>
      ) : (
        <img
          ref={imgRef}
          src={activeSrc}
          alt={alt}
          onLoad={() => setLoaded(true)}
          onError={handleError}
          style={{
            ...style,
            width: '100%',
            height: '100%',
            border: 'none',
            borderRadius: 0,
            opacity: loaded ? 1 : 0,
            transition: 'opacity 0.18s ease',
            display: 'block',
          }}
        />
      )}
    </div>
  );
}
