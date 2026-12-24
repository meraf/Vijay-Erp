// Terminal forms and health, shared by the browser and the server.
import { z } from 'zod';

export const CSV_SERIAL = 'CSV-IMPORT';
const name = z.string().trim().min(1).max(80);
export const deviceInput = z.object({
  serial: z.string().trim().regex(/^[A-Za-z0-9_-]{1,40}$/).refine((s) => s.toUpperCase() !== CSV_SERIAL),
  name,
});
export const deviceUpdateInput = z.object({ name, active: z.boolean() });

export const ONLINE_WINDOW_MS = 5 * 60_000;
export type DeviceHealth = 'online' | 'offline' | 'never' | 'inactive' | 'missing' | 'unknown';

/** `gateway` is null while this computer cannot read the gateway, and `undefined` when the gateway lacks the serial. */
export function deviceHealth(active: boolean, gateway: { lastSeenAt: string | null } | null | undefined, now: number): DeviceHealth {
  if (!active) return 'inactive';
  if (gateway === null) return 'unknown';
  if (gateway === undefined) return 'missing';
  if (!gateway.lastSeenAt) return 'never';
  return now - Date.parse(gateway.lastSeenAt) <= ONLINE_WINDOW_MS ? 'online' : 'offline';
}
