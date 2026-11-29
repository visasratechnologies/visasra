import type { Metadata } from 'next';
import Script from 'next/script';
import { Bodoni_Moda, Fraunces, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const bodoni = Bodoni_Moda({
  subsets: ['latin'],
  variable: '--font-bodoni',
  display: 'swap',
});

const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-ui',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://www.visasra.com'),
  title: {
    default: 'Visasra — Shop India, Delivered Anywhere',
    template: '%s | Visasra',
  },
  description: "Your trusted hands on the ground in India. A verified personal shopper sources, verifies with GST store bills, and ships authentic Indian products to your door globally.",
  icons: {
    icon: [
      { url: '/favicon.ico?v=2', sizes: 'any' },
      { url: '/icon.png?v=2', type: 'image/png', sizes: '512x512' },
    ],
    apple: '/apple-touch-icon.png?v=2',
  },
  openGraph: {
    title: 'Visasra — Authentic Indian Sourcing & Worldwide Delivery',
    description: 'Shop from local markets, top brand stores, or custom shops in India with real-time personal shoppers.',
    url: 'https://www.visasra.com',
    siteName: 'Visasra',
    images: [
      {
        url: '/images/banner/home-banner.jpg',
        width: 1200,
        height: 630,
        alt: 'Visasra — Shop India, Delivered Anywhere',
      },
    ],
    locale: 'en_IN',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Visasra — Shop India, Delivered Anywhere',
    description: 'Verified personal shopping from India to anywhere in the world.',
    images: ['/images/banner/home-banner.jpg'],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${bodoni.variable} ${fraunces.variable} ${plusJakartaSans.variable}`}>
      <head>
        <link rel="stylesheet" href="/visasra-launch/launch.css" />
        <script
          dangerouslySetInnerHTML={{
            __html: `window.VISASRA_LAUNCH = { duration: 4800, oncePerSession: false, allowTapToSkip: true };`,
          }}
        />
        <script src="/visasra-launch/launch.js" />
      </head>
      <body>
        <Script
          src="https://checkout.razorpay.com/v1/checkout.js"
          strategy="lazyOnload"
          id="razorpay-checkout-script"
        />
        {children}
      </body>
    </html>
  );
}
