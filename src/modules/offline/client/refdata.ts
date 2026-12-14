import { z } from 'zod';
import type { OfflineDb } from './db';

export type RefKind = 'items' | 'parties' | 'units' | 'settings';
/** Contract for `data` returned by GET /api/masterdata/snapshot (with an ETag header). */
export const snapshotSchema = z.object({
  items: z.array(z.unknown()),
  parties: z.array(z.unknown()),
  units: z.array(z.unknown()),
  settings: z.record(z.string(), z.unknown()),
});
export type Snapshot = z.infer<typeof snapshotSchema>;
export type RefResult = 'updated' | 'unchanged' | 'unavailable';

export function createRefData({ open, fetch: doFetch, now = Date.now }: { open: () => Promise<OfflineDb>; fetch: typeof fetch; now?: () => number }) {
  let running: Promise<RefResult> | null = null;
  const read = async () => (await (await open()).get('refdata', 'snapshot')) ?? null;

  /** Any failure keeps the cached copy. */
  async function load(): Promise<RefResult> {
    const db = await open();
    const cached = await read();
    try {
      const response = await doFetch('/api/masterdata/snapshot', {
        headers: cached?.etag ? { 'If-None-Match': cached.etag } : {},
        cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
      });
      if (response.status === 304 && cached) {
        await db.put('refdata', { ...cached, savedAt: now() }, 'snapshot');
        return 'unchanged';
      }
      const body = (await response.json()) as { ok?: boolean; data?: unknown };
      const parsed = response.ok && body.ok ? snapshotSchema.safeParse(body.data) : null;
      if (!parsed?.success) return 'unavailable';
      await db.put('refdata', { data: parsed.data, etag: response.headers.get('ETag'), savedAt: now() }, 'snapshot');
      return 'updated';
    } catch {
      return 'unavailable';
    }
  }
  const refresh = () => (running ??= load().finally(() => { running = null; }));
  return { read, refresh };
}
