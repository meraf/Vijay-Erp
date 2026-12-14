export type ConnectivityStatus = 'online' | 'server_unreachable' | 'offline';
export interface ConnectivityState { status: ConnectivityStatus; lastSuccessAt: number | null }

export async function probeHealth(doFetch: typeof fetch = fetch) {
  const response = await doFetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
  return response.ok && ((await response.json()) as { ok?: boolean }).ok === true;
}

/**
 * The probe wins over navigator.onLine: a plant server on the same PC or LAN can be
 * reachable while the browser reports no network.
 */
export function createConnectivity({ probe, isNetworkUp = () => globalThis.navigator?.onLine !== false, now = Date.now }: {
  probe: () => Promise<boolean>;
  isNetworkUp?: () => boolean;
  now?: () => number;
}) {
  let state: ConnectivityState = { status: isNetworkUp() ? 'online' : 'offline', lastSuccessAt: null };
  let checking: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  function set(next: ConnectivityState) {
    if (next.status === state.status && next.lastSuccessAt === state.lastSuccessAt) return;
    state = next;
    listeners.forEach((listener) => listener());
  }
  const reportSuccess = () => set({ status: 'online', lastSuccessAt: now() });
  const check = () =>
    (checking ??= probe()
      .catch(() => false)
      .then((reachable) => {
        if (reachable) reportSuccess();
        else set({ status: isNetworkUp() ? 'server_unreachable' : 'offline', lastSuccessAt: state.lastSuccessAt });
      })
      .finally(() => { checking = null; }));
  return {
    check,
    reportSuccess,
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
