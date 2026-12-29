import { existsSync, readFileSync } from 'node:fs';
import type { NextConfig } from 'next';
import withSerwistInit from '@serwist/next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/**
 * Service worker (src/app/sw.ts -> public/sw.js). Off in `next dev` unless ENABLE_SW_DEV=1 (a cached dev shell hides code
 * changes); always on in production builds unless DISABLE_SW=1.
 */
const swEnabled = process.env.DISABLE_SW !== '1' && (process.env.NODE_ENV === 'production' || process.env.ENABLE_SW_DEV === '1');
const buildRevision = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.BUILD_ID ?? String(Date.now());
// Offline plate reader files, listed by scripts/copy-ocr.mjs.
const ocrFiles: { url: string; revision: string }[] = existsSync('public/ocr/files.json') ? JSON.parse(readFileSync('public/ocr/files.json', 'utf8')) : [];
const withSerwist = withSerwistInit({
  swSrc: 'src/app/sw.ts',
  swDest: 'public/sw.js',
  disable: !swEnabled,
  register: false, // registered by PwaClient so the update toast can control activation
  cacheOnNavigation: false,
  reloadOnOnline: false,
  // The translated offline pages must be on the device from the first visit.
  additionalPrecacheEntries: [...['en', 'hi', 'am', 'om'].map((l) => ({ url: `/${l}/offline`, revision: buildRevision })), ...ocrFiles],
});

/** Same code on Vercel (stateless functions) and on the plant server (`next start` or standalone output). */
const plantServer = process.env.BUILD_TARGET === 'server';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(self)' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Content-Security-Policy', value: "base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self'" },
];

const config: NextConfig = {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_SW_ENABLED: swEnabled ? '1' : '0' },
  poweredByHeader: false,
  ...(plantServer ? { output: 'standalone' as const } : {}),
  serverExternalPackages: ['@react-pdf/renderer', 'exceljs', 'postgres'],
  // Only the routes that draw PDFs carry the (large) TTF files; every other function stays small and starts faster.
  outputFileTracingIncludes: {
    // pdfkit loads its built-in fonts at run time, which file tracing cannot see (500 on Vercel). Pages that merely
    // import a module which imports it need them too, so every function gets this small folder.
    '/**': ['./node_modules/pdfkit/js/**/*'],
    '/api/**': ['./assets/fonts/*.ttf'],
    '/[locale]/system/pdf-selftest': ['./assets/fonts/*.ttf'],
  },
  experimental: { optimizePackageImports: ['lucide-react', '@radix-ui/react-select', '@radix-ui/react-popover', '@radix-ui/react-dialog'] },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // The worker script must always be re-checked so updates are noticed; it may control the whole site.
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }, { key: 'Service-Worker-Allowed', value: '/' }] },
    ];
  },
};

export default withSerwist(withNextIntl(config));
