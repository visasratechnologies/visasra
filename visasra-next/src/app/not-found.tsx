import Link from 'next/link';

export default function NotFound() {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#F8F9FB',
        color: '#0B192E',
        padding: '24px 16px',
        boxSizing: 'border-box',
        fontFamily: 'var(--font-ui, "Plus Jakarta Sans", system-ui, sans-serif)',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 460,
          background: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: 20,
          padding: '32px 24px',
          boxSizing: 'border-box',
          textAlign: 'center',
          boxShadow: '0 8px 24px -6px rgba(11, 25, 46, 0.08), 0 2px 6px rgba(11, 25, 46, 0.04)',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 20,
          }}
        >
          <img
            src="/images/logo/visasra-logo.png"
            alt="Visasra"
            style={{ width: 28, height: 28, objectFit: 'contain' }}
          />
          <span
            style={{
              fontFamily: 'var(--font-display, Georgia, serif)',
              fontWeight: 800,
              fontSize: 17,
              letterSpacing: '0.06em',
              color: '#0A3A6B',
            }}
          >
            VISASRA
          </span>
        </div>

        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: 14,
            background: '#EFF6FF',
            border: '1px solid #BFDBFE',
            display: 'grid',
            placeItems: 'center',
            margin: '0 auto 16px',
            color: '#0A3A6B',
          }}
        >
          <svg
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
        </div>

        <h1
          style={{
            fontFamily: 'var(--font-bodoni, var(--font-display, Georgia, serif))',
            fontSize: 'clamp(24px, 5vw, 32px)',
            fontWeight: 800,
            color: '#0B192E',
            margin: '0 0 8px',
            letterSpacing: '-0.02em',
          }}
        >
          Page not found
        </h1>

        <p
          style={{
            fontSize: 14,
            color: '#4B5563',
            lineHeight: 1.55,
            margin: '0 0 24px',
          }}
        >
          The page you requested does not exist or may have moved. Head back to Visasra to browse categories or check your orders.
        </p>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            width: '100%',
          }}
        >
          <Link
            href="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              width: '100%',
              padding: '12px 18px',
              boxSizing: 'border-box',
              background: '#0A3A6B',
              color: '#FFFFFF',
              fontWeight: 700,
              fontSize: 14,
              borderRadius: 12,
              textDecoration: 'none',
            }}
          >
            <span>Return to Home</span>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </Link>

          <Link
            href="/categories"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              padding: '11px 18px',
              boxSizing: 'border-box',
              background: '#FFFFFF',
              color: '#0A3A6B',
              fontWeight: 700,
              fontSize: 13.5,
              borderRadius: 12,
              textDecoration: 'none',
              border: '1px solid #CBD5E1',
            }}
          >
            Browse Categories
          </Link>
        </div>
      </div>
    </div>
  );
}
