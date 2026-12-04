'use client';

import React, { useEffect, useState } from 'react';

interface VisasraLaunchLoaderProps {
  isVisible: boolean;
  statusText?: string;
  onSkip?: () => void;
}

const PETALS: [number, number, number, number, number, number, number, number][] = [
  [1, 43.007, 6.968, 12.72, 80.516, 51.08, 98.08, -0.5],
  [2, 0.0, 0.0, 28.744, 56.258, 172.22, 152.75, -54.5],
  [3, 69.714, 0.387, 28.855, 56.0, -70.04, 152.76, 54.5],
  [4, 26.046, 5.419, 22.412, 79.613, 104.67, 101.13, -30.6],
  [5, 50.22, 0.258, 22.026, 84.645, -3.25, 101.22, 30.0],
  [6, 4.846, 35.355, 25.441, 31.097, 175.54, 162.66, -64.6],
  [7, 68.667, 35.355, 25.441, 31.097, -75.32, 162.66, 64.5],
  [8, 27.863, 38.065, 20.76, 52.645, 104.24, 90.93, -53.3],
  [9, 50.0, 34.452, 21.2, 52.645, -2.34, 97.79, 52.7],
  [10, 0.0, 54.71, 33.26, 28.387, 148.84, 110.0, -74.6],
  [11, 65.529, 57.161, 34.471, 23.871, -46.49, 120.54, 74.5],
  [12, 9.857, 73.161, 28.524, 26.839, 139.0, 47.6, -83.8],
  [13, 60.848, 73.161, 23.789, 22.452, -47.69, 56.9, 84.1],
];

const SPARKLES: [number, number, number, number][] = [
  [22.5, 69.4, 0.017, 2.2],
  [48.7, 54.2, 0.024, 2.5],
  [71.2, 41.9, 0.0136, 2.9],
  [33.7, 84.7, -0.0102, 3.1],
  [78.7, 66.3, 0.0204, 3.4],
  [15, 51, 0.0102, 3.7],
  [56.2, 78.6, -0.0136, 4.0],
  [90, 35.8, 0.017, 4.3],
];

const ASPECT = 2.343225806451613;

export default function VisasraLaunchLoader({
  isVisible,
  statusText = 'Loading your assigned shopping slots...',
  onSkip,
}: VisasraLaunchLoaderProps) {
  const [rendered, setRendered] = useState(isVisible);
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    if (isVisible) {
      setRendered(true);
      setFadingOut(false);
      return;
    }
    if (rendered) {
      setFadingOut(true);
      const timer = setTimeout(() => {
        setRendered(false);
        setFadingOut(false);
      }, 900);
      return () => clearTimeout(timer);
    }
  }, [isVisible, rendered]);

  if (!rendered) return null;

  return (
    <div
      id="vl-launch"
      className={fadingOut ? 'vl-out' : ''}
      role="status"
      aria-live="polite"
      aria-label={statusText}
      style={{ cursor: 'default' }}
    >
      {onSkip && (
        <button
          id="vl-skip"
          className="vl-skip-btn"
          type="button"
          aria-label="Hide launch overlay"
          onClick={(e) => {
            e.stopPropagation();
            onSkip();
          }}
        >
          <span>Skip</span>
          <svg
            viewBox="0 0 24 24"
            width="13"
            height="13"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M5 12h14M13 5l7 7-7 7" />
          </svg>
        </button>
      )}

      <div className="vl-stage">
        <picture>
          <source media="(max-aspect-ratio: 4/5)" srcSet="/visasra-launch/assets/background-portrait.jpg" />
          <img
            className="vl-bg"
            src="/visasra-launch/assets/background.jpg"
            alt=""
            decoding="async"
          />
        </picture>
        <picture>
          <source media="(max-aspect-ratio: 4/5)" srcSet="/visasra-launch/assets/background-portrait.jpg" />
          <img className="vl-glow m" src="/visasra-launch/assets/background.jpg" alt="" />
        </picture>
        <picture>
          <source media="(max-aspect-ratio: 4/5)" srcSet="/visasra-launch/assets/background-portrait.jpg" />
          <img className="vl-glow s" src="/visasra-launch/assets/background.jpg" alt="" />
        </picture>
        <div className="vl-plane">
          <img className="vl-trail" src="/visasra-launch/assets/plane-trail.png" alt="" />
          <img src="/visasra-launch/assets/plane-body.png" alt="" />
        </div>
      </div>

      <div className="vl-fx">
        <div className="vl-fanbox">
          <img className="vl-lp" alt="" src="/visasra-launch/assets/petals-left.png" />
          {SPARKLES.map((q, idx) => (
            <span
              key={idx}
              className="vl-sp"
              style={
                {
                  left: `${q[0]}%`,
                  top: `${q[1]}%`,
                  '--dx': q[2],
                  '--sd': `${q[3]}s`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      </div>

      <div className="vl-block">
        <div className="vl-logo" style={{ aspectRatio: String(ASPECT) }}>
          {PETALS.map((p) => {
            const delay = (0.12 + (Math.abs(p[7]) / 84) * 0.45).toFixed(2);
            return (
              <img
                key={p[0]}
                className="vl-petal"
                alt=""
                loading="eager"
                decoding="async"
                src={`/visasra-launch/assets/petals/p${p[0]}.png`}
                style={
                  {
                    left: `${p[1]}%`,
                    top: `${p[2]}%`,
                    width: `${p[3]}%`,
                    height: `${p[4]}%`,
                    transformOrigin: `${p[5]}% ${p[6]}%`,
                    '--a': p[7],
                    '--d': `${delay}s`,
                  } as React.CSSProperties
                }
              />
            );
          })}
        </div>

        <svg className="vl-text" viewBox="0 0 544 112" aria-hidden="true">
          <text className="vl-word" x="67" y="64" textLength={413} lengthAdjust="spacing">
            VISASRA
          </text>
          <defs>
            <clipPath id="vl-wclip-react">
              <text className="vl-wclip" x="67" y="64" textLength={413} lengthAdjust="spacing">
                VISASRA
              </text>
            </clipPath>
            <linearGradient id="vl-shg-react" x1="0" y1="0" x2="1" y2="0.35">
              <stop offset="0" stopColor="#ffc66b" stopOpacity="0" />
              <stop offset="0.5" stopColor="#ffd58a" stopOpacity="0.95" />
              <stop offset="1" stopColor="#ffc66b" stopOpacity="0" />
            </linearGradient>
          </defs>
          <g clipPath="url(#vl-wclip-react)">
            <rect
              className="vl-shine"
              x="0"
              y="0"
              width="90"
              height="112"
              fill="url(#vl-shg-react)"
              style={{ transformBox: 'fill-box' }}
            />
          </g>
          <line className="vl-rule" x1="0" y1="95" x2="55" y2="95" />
          <text className="vl-tag" x="75" y="100" textLength={395} lengthAdjust="spacing">
            YOU CHOOSE WE SHOP WE SHIP
          </text>
          <line className="vl-rule r" x1="490" y1="95" x2="544" y2="95" />
        </svg>
      </div>

      {statusText && (
        <div
          style={{
            position: 'fixed',
            left: '50%',
            bottom: 'max(22px, env(safe-area-inset-bottom, 22px))',
            transform: 'translateX(-50%)',
            zIndex: 2147483647,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 18px',
            borderRadius: 999,
            background: 'rgba(8, 22, 54, 0.72)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            border: '1px solid rgba(255, 255, 255, 0.32)',
            color: '#FFFFFF',
            fontFamily: "'Montserrat', system-ui, -apple-system, sans-serif",
            fontSize: 12.5,
            fontWeight: 600,
            letterSpacing: '0.2px',
            whiteSpace: 'nowrap',
            maxWidth: 'calc(100vw - 32px)',
            boxShadow: '0 8px 28px rgba(0, 0, 0, 0.35)',
          }}
        >
          <span
            style={{
              width: 12,
              height: 12,
              borderRadius: '50%',
              border: '2px solid rgba(255, 255, 255, 0.3)',
              borderTopColor: '#FFD58A',
              animation: 'vlSpin 0.85s linear infinite',
              flexShrink: 0,
            }}
          />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{statusText}</span>
          <style>{`@keyframes vlSpin { to { transform: rotate(360deg); } }`}</style>
        </div>
      )}
    </div>
  );
}
