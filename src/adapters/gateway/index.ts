/** Browser client for services/device-gateway. The browser talks to it directly; Vercel never does. */
import { backoffMs } from '@/modules/cameras/lib/reconnect';

export interface GatewayCamera { id: string; name: string; fingerprint: string; streamUrl: string; snapshotUrl: string }
export type GatewayEvent = 'found' | 'changed' | 'lost';
export class GatewayError extends Error {
  constructor(readonly code: string, readonly status = 0) { super(code); this.name = 'GatewayError'; }
}

/** A saved source may be the MJPEG preview URL; a still must come from the snapshot endpoint. */
export const stillUrl = (url: string) => url.replace(/\/stream\.mjpeg(?=\?|$)/, '/snapshot.jpg');

export function createGatewayClient(baseUrl: string, token: string, fetcher: typeof fetch = (...a) => fetch(...a)) {
  const base = baseUrl.replace(/\/+$/, '');
  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    let res: Response;
    try {
      res = await fetcher(`${base}${path}`, {
        ...init,
        headers: { 'x-gateway-token': token, ...(init.body ? { 'content-type': 'application/json' } : {}) },
      });
    } catch {
      throw new GatewayError('gateway_offline');
    }
    const body = (await res.json().catch(() => null)) as { ok: boolean; data?: T; error?: { code: string } } | null;
    if (!res.ok || !body?.ok) throw new GatewayError(body?.error?.code ?? 'gateway_offline', res.status);
    return body.data as T;
  }
  return {
    health: () => call<{ status: string }>('/health'),
    cameras: () => call<GatewayCamera[]>('/api/cameras'),
    /** "Add camera by address": the gateway tests the URL, then keeps it with its login. */
    probe: (input: { url: string; username?: string; password?: string; name?: string }) =>
      call<GatewayCamera>('/api/cameras/probe', { method: 'POST', body: JSON.stringify(input) }),
    remove: (id: string) => call<null>(`/api/cameras/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    /**
     * Calls back with the full camera list on connect and after every change; null means the gateway is unreachable.
     * Reconnects with backoff until the returned function is called.
     */
    subscribe(onCameras: (list: GatewayCamera[] | null, error?: GatewayError) => void, open = (url: string) => new EventSource(url)) {
      let source: EventSource | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let attempt = 0;
      let latest = 0;
      let stopped = false;
      const refresh = async () => {
        const mine = ++latest;
        try {
          const list = await this.cameras();
          if (!stopped && mine === latest) onCameras(list);
        } catch (e) {
          if (!stopped && mine === latest) onCameras(null, e as GatewayError);
        }
      };
      const connect = () => {
        source = open(`${base}/events?token=${encodeURIComponent(token)}`);
        source.onopen = () => { attempt = 0; void refresh(); };
        for (const name of ['found', 'changed', 'lost'] satisfies GatewayEvent[]) source.addEventListener(name, () => void refresh());
        source.onerror = () => {
          source?.close();
          latest++;
          onCameras(null, new GatewayError('gateway_offline'));
          void refresh(); // tells "wrong token" apart from "service stopped"
          clearTimeout(timer);
          timer = setTimeout(connect, backoffMs(++attempt));
        };
      };
      connect();
      return () => { stopped = true; clearTimeout(timer); source?.close(); };
    },
  };
}
