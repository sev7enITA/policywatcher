import type { NextConfig } from "next";
import { dirname } from "path";
import { fileURLToPath } from "url";

const projectRoot = dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  output: 'standalone',
  serverExternalPackages: ['@embedpdf/pdfium'],
  outputFileTracingIncludes: {
    '/*': ['./node_modules/@embedpdf/pdfium/dist/pdfium.wasm', './node_modules/@embedpdf/pdfium/dist/index.cjs'],
  },
  // Hostinger reports the machine's CPU count; its per-account process budget is smaller.
  ...(['staging', 'production'].includes(process.env.POLICYWATCHER_DEPLOYMENT_TARGET || '')
    ? { experimental: { cpus: 2 } } : {}),
  poweredByHeader: false,
  // Keep canonical, language and social metadata in the initial head for every reader.
  htmlLimitedBots: /.*/,
  allowedDevOrigins: ['127.0.0.1'],
  turbopack: {
    root: projectRoot,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'logo.clearbit.com',
      },
    ],
  },
  async headers() {
    return [
      // ----------------------------------------------------------------
      // /embed/* and /office-addin/* - purpose-built frameable routes. They rely on
      // CSP frame-ancestors instead of the obsolete X-Frame-Options ALLOWALL.
      // ----------------------------------------------------------------
      {
        source: '/embed/:path*',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains; preload',
          },
        ],
      },
      {
        source: '/office-addin/:path*',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'no-referrer',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains; preload',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
          },
        ],
      },
      // ----------------------------------------------------------------
      // Catch-all /(.*): everything else, including /admin and the main
      // dashboard, stays NON-frameable (clickjacking protection).
      // ----------------------------------------------------------------
      {
        source: '/((?!embed|office-addin).*)',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains; preload',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
          },
          {
            key: 'Cross-Origin-Opener-Policy',
            value: 'same-origin',
          },
          {
            key: 'Cross-Origin-Resource-Policy',
            value: 'same-origin',
          },
          {
            key: 'X-Permitted-Cross-Domain-Policies',
            value: 'none',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
