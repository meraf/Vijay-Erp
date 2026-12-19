/**
 * Which requests the service worker may keep on the device. Pure and dependency-free so the worker (`src/app/sw.ts`)
 * and the unit tests use the same rules. Anything not listed is left to the network.
 */
export type SwRoute = 'never' | 'static' | 'page' | 'swr' | 'none';

export interface SwRequestInfo {
  /** URL pathname, e.g. `/hi/inventory/stock`. */
  pathname: string;
  method: string;
  /** `request.mode === 'navigate'` or an RSC request (`RSC: 1` header). */
  navigation: boolean;
  /** `request.destination`: 'style', 'script', 'font', 'image', 'document', ... */
  destination: string;
  sameOrigin: boolean;
}

const LOCALES = ['en', 'hi', 'am', 'om'];

/** GET routes that may be served stale while a fresh copy loads (reference data, no personal data). */
export const SWR_API_ALLOW_LIST = ['/api/masterdata/snapshot'] as const;

/** Pages (path without language prefix) whose HTML or data is personal, secret or audit evidence: never stored. */
export const SENSITIVE_PAGE_PREFIXES = ['/login', '/change-password', '/account', '/audit', '/payroll', '/hr', '/attendance', '/users', '/setup', '/dev'] as const;

const STATIC_DESTINATIONS = new Set(['style', 'script', 'font', 'image', 'worker', 'manifest']);

export function stripLocalePrefix(pathname: string): string {
  const [, first = '', ...others] = pathname.split('/');
  if (LOCALES.includes(first)) return `/${others.join('/')}`.replace(/\/+$/, '') || '/';
  return pathname || '/';
}

export function isSensitivePage(pathname: string): boolean {
  const rest = stripLocalePrefix(pathname);
  return SENSITIVE_PAGE_PREFIXES.some((p) => rest === p || rest.startsWith(`${p}/`));
}

export function swrAllowed(pathname: string): boolean {
  return (SWR_API_ALLOW_LIST as readonly string[]).includes(pathname);
}

export function classifyRequest(r: SwRequestInfo): SwRoute {
  if (r.method !== 'GET' || !r.sameOrigin) return 'none';
  const p = r.pathname;
  if (p === '/sw.js' || p.startsWith('/sw.')) return 'never';
  if (p.startsWith('/api/')) return swrAllowed(p) ? 'swr' : 'never';
  if (p.startsWith('/_next/static/') || p.startsWith('/icons/') || p === '/manifest.webmanifest') return 'static';
  if (p.startsWith('/_next/image')) return 'static';
  if (r.navigation) return isSensitivePage(p) ? 'never' : 'page';
  if (STATIC_DESTINATIONS.has(r.destination) && !p.startsWith('/_next/data/')) return 'static';
  return 'none';
}

/** Language of the page being opened, for choosing the offline fallback; defaults to English. */
export function localeOfPath(pathname: string): string {
  const first = pathname.split('/')[1] ?? '';
  return LOCALES.includes(first) ? first : 'en';
}

export const offlinePath = (locale: string) => `/${locale}/offline`;
export const SW_LOCALES = LOCALES;
