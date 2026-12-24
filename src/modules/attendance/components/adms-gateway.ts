/** Browser calls to the gateway's `/api/adms` management API. The pairing token stays on this computer. */
import { clientEnv } from '@/config/env';
import { ApiError } from '@/lib/api/client';

export interface GatewayAdms {
  devices: { serial: string; lastSeenAt: string | null }[];
  unknown: { serial: string; lastSeenAt: string }[];
  queued: number;
  punches: number;
  lastError: string | null;
}

const KEY = 'rebar:gateway-token';
export const readPairing = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
export const savePairing = (token: string) => { try { localStorage.setItem(KEY, token); } catch { /* private mode: asked again */ } };

export async function gatewayCall<T>(token: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${clientEnv.deviceGatewayUrl.replace(/\/+$/, '')}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-gateway-token': token, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => { throw new ApiError('gateway_offline'); });
  const out = (await res.json().catch(() => null)) as { ok?: boolean; data?: T; error?: { code: string } } | null;
  if (out?.ok) return out.data as T;
  // Without ADMS_PORT the gateway has no /api/adms at all.
  throw new ApiError(out?.error?.code ?? 'adms_disabled', {}, res.status);
}
