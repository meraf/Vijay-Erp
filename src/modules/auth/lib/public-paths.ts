export const LOCALES = ['en', 'hi', 'am', 'om'] as const;
const LOCALE_SET = new Set<string>(LOCALES);

/** Paths (without locale) anyone may open: sign-in, first-run setup, certificate verification, the offline page. */
const PUBLIC_PREFIXES = ['/login', '/setup', '/verify', '/offline'];

/** Splits `/hi/inventory/stock` into `{ locale: 'hi', rest: '/inventory/stock' }`; `locale` is null when there is no language prefix. */
export function splitLocale(pathname: string): { locale: (typeof LOCALES)[number] | null; rest: string } {
  const [, first = '', ...others] = pathname.split('/');
  if (LOCALE_SET.has(first)) return { locale: first as (typeof LOCALES)[number], rest: `/${others.join('/')}`.replace(/\/+$/, '') || '/' };
  return { locale: null, rest: pathname || '/' };
}

export function isPublicPath(rest: string, nodeEnv = process.env.NODE_ENV): boolean {
  if (PUBLIC_PREFIXES.some((p) => rest === p || rest.startsWith(`${p}/`))) return true;
  return nodeEnv !== 'production' && (rest === '/dev' || rest.startsWith('/dev/'));
}

/**
 * A `next` target is accepted only if it is a path on this site: starts with one slash, no scheme, no `//`,
 * no backslash, no control characters. Anything else becomes null so the login page cannot bounce people elsewhere.
 */
export function safeNext(value: string | null | undefined): string | null {
  if (!value || value.length > 500) return null;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\') || /[\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    const url = new URL(value, 'http://local.invalid');
    if (url.origin !== 'http://local.invalid') return null;
  } catch {
    return null;
  }
  return value;
}

/** `?next=...` for the sign-in URL when the wanted page is worth coming back to, else an empty string. */
export function nextQuery(wanted?: string | null): string {
  const next = safeNext(wanted);
  if (!next) return '';
  const rest = splitLocale(next).rest;
  return isPublicPath(rest) || rest === '/' ? '' : `?next=${encodeURIComponent(next)}`;
}

/** The full sign-in URL (with language prefix) for a request that needs a session. */
export const loginPath = (locale: string, wanted?: string | null) => `/${locale}/login${nextQuery(wanted)}`;

/** Removes the language prefix from a path that may carry a query string or hash: `/hi/audit?x=1` becomes `/audit?x=1`. */
export function stripLocale(path: string): string {
  const cut = path.search(/[?#]/);
  const pathname = cut < 0 ? path : path.slice(0, cut);
  return splitLocale(pathname).rest + (cut < 0 ? '' : path.slice(cut));
}

/**
 * Where to go right after signing in (path without language prefix): a password change if one is required, else the
 * page the person originally wanted (if it is a safe, non-public path on this site), else their landing page.
 */
export function postLoginTarget(input: { next?: string | null; landing: string; mustChangePassword: boolean }): string {
  if (input.mustChangePassword) return '/change-password';
  const wanted = safeNext(input.next);
  if (!wanted) return input.landing;
  const target = stripLocale(wanted);
  const pathname = target.split(/[?#]/)[0] || '/';
  return pathname === '/' || isPublicPath(pathname) ? input.landing : target;
}
