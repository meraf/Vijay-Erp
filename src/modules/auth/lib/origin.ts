export interface OriginInput {
  method: string;
  origin: string | null;
  referer: string | null;
  secFetchSite: string | null;
  host: string | null;
  forwardedHost: string | null;
  /** Extra origins that may call us, e.g. PUBLIC_BASE_URL. */
  allowed: readonly string[];
}

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
const hostOf = (url: string) => { try { return new URL(url).host; } catch { return null; } };
const originOf = (url: string) => { try { return new URL(url).origin; } catch { return null; } };

/**
 * CSRF guard for cookie-authenticated mutations. A browser always sends Origin (or at least Sec-Fetch-Site)
 * on cross-site writes; we accept the request only if it comes from our own host or an allowed origin.
 */
export function isTrustedOrigin(i: OriginInput): boolean {
  if (SAFE.has(i.method.toUpperCase())) return true;
  const hosts = new Set([i.host, i.forwardedHost, ...i.allowed.map(hostOf)].filter((h): h is string => !!h));
  const origins = new Set(i.allowed.map(originOf).filter((o): o is string => !!o));
  if (i.origin && i.origin !== 'null') {
    const host = hostOf(i.origin);
    return (host !== null && hosts.has(host)) || origins.has(i.origin);
  }
  if (i.secFetchSite) return i.secFetchSite === 'same-origin' || i.secFetchSite === 'none';
  if (i.referer) {
    const host = hostOf(i.referer);
    return host !== null && hosts.has(host);
  }
  return false;
}
