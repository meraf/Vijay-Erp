import { CacheFirst, ExpirationPlugin, NetworkFirst, NetworkOnly, Serwist, StaleWhileRevalidate, type PrecacheEntry, type RuntimeCaching } from 'serwist';
import { classifyRequest, localeOfPath, offlinePath, type SwRoute } from '../modules/offline/lib/sw-rules';

/** Minimal worker scope (the `webworker` lib would clash with `dom` in the app's tsconfig). */
interface WorkerScope {
  __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  skipWaiting(): Promise<void>;
  addEventListener(type: 'message', listener: (event: { data?: { type?: string } }) => void): void;
}
declare const self: WorkerScope;

const when = (route: SwRoute) => ({ request, url, sameOrigin }: { request: Request; url: URL; sameOrigin: boolean }) =>
  classifyRequest({
    pathname: url.pathname,
    method: request.method,
    navigation: request.mode === 'navigate' || request.headers.get('RSC') === '1',
    destination: request.destination,
    sameOrigin,
  }) === route;

const runtimeCaching: RuntimeCaching[] = [
  // Health, sync status, auth, audit, payroll, personal data: always the network, never stored.
  { matcher: when('never'), handler: new NetworkOnly() },
  {
    matcher: when('static'),
    handler: new CacheFirst({ cacheName: 'static-v1', plugins: [new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 30 * 24 * 3600, purgeOnQuotaError: true })] }),
  },
  {
    matcher: when('swr'),
    handler: new StaleWhileRevalidate({ cacheName: 'refdata-v1', plugins: [new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 7 * 24 * 3600, purgeOnQuotaError: true })] }),
  },
  {
    matcher: when('page'),
    handler: new NetworkFirst({ cacheName: 'pages-v1', networkTimeoutSeconds: 4, plugins: [new ExpirationPlugin({ maxEntries: 40, maxAgeSeconds: 30 * 24 * 3600, purgeOnQuotaError: true })] }),
  },
];

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  // A new worker waits until the person taps "Reload now" in the update toast (message below), so work is never interrupted.
  skipWaiting: false,
  clientsClaim: true,
  navigationPreload: false,
  runtimeCaching,
});

// Page that is neither stored nor reachable: show the translated offline page in the language of the URL.
serwist.setCatchHandler(async ({ request, url }) => {
  if (request.mode === 'navigate') {
    const hit = await serwist.matchPrecache(offlinePath(localeOfPath(url.pathname)));
    if (hit) return hit;
  }
  return Response.error();
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});

serwist.addEventListeners();
