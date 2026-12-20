import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: false,
  experimental: {
    agentUpgrade: 'security',
  } as any,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.r2.dev',
      },
    ],
  },
  async rewrites() {
    return [
      { source: '/book-slot', destination: '/' },
      { source: '/bookslot', destination: '/' },
      { source: '/orders', destination: '/' },
      { source: '/cart', destination: '/' },
      { source: '/wallet', destination: '/' },
      { source: '/profile', destination: '/' },
      { source: '/referrals', destination: '/' },
      { source: '/addresses', destination: '/' },
      { source: '/categories', destination: '/' },
      { source: '/store-link', destination: '/' },
      { source: '/webpick', destination: '/' },
      { source: '/uploads', destination: '/' },
      { source: '/customisation', destination: '/' },
      { source: '/customization', destination: '/' },
      { source: '/live-shopping', destination: '/' },
    ];
  },
  async headers() {
    return [
      {
        source: '/images/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/uploads/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
