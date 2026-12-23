// Sends queued batches to the ERP and keeps each one until the ERP answers `{ ok: true }`.
import { createHmac, randomUUID } from 'node:crypto';
import type { Devices } from './devices.ts';
import type { Batch, Queue } from './queue.ts';

export const INGEST_PATH = '/api/attendance/ingest';
const BASE_DELAY_MS = 5_000;
const MAX_DELAY_MS = 5 * 60_000;

/** Hex HMAC-SHA256 over `timestamp \n serial \n body`, keyed with the device token. The ERP verifies the same string. */
export const sign = (token: string, timestamp: string, serial: string, body: string) =>
  createHmac('sha256', token).update(`${timestamp}\n${serial}\n${body}`).digest('hex');

export const backoff = (failures: number) => Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.max(0, failures - 1));

export interface ForwarderOptions {
  queue: Queue;
  devices: Devices;
  /** ERP base URL; null keeps everything queued. */
  erpUrl: string | null;
  fetch?: typeof fetch;
  now?: () => number;
  log?: (message: string) => void;
}

export interface Failure { failures: number; nextAt: number; error: string; mutationId: string }

export function createForwarder(o: ForwarderOptions) {
  const send = o.fetch ?? fetch;
  const now = o.now ?? Date.now;
  const log = o.log ?? ((m: string) => console.warn(m));
  const failed = new Map<string, Failure>();
  let running: Promise<void> | null = null;

  /** Returns false when the other batches of this terminal would fail the same way. */
  async function deliver(batch: Batch, token: string): Promise<boolean> {
    const body = JSON.stringify({ serial: batch.serial, batchId: batch.id, punches: batch.punches });
    const timestamp = String(Math.floor(now() / 1000));
    const previous = failed.get(batch.id);
    const mutationId = previous?.mutationId ?? batch.id;
    let status = 0;
    let error: string;
    try {
      const res = await send(new URL(INGEST_PATH.slice(1), `${o.erpUrl!.replace(/\/$/, '')}/`), {
        method: 'POST', body, redirect: 'manual', signal: AbortSignal.timeout(30_000),
        headers: {
          'content-type': 'application/json', authorization: `Bearer ${token}`, 'x-device-serial': batch.serial,
          'x-timestamp': timestamp, 'x-signature': sign(token, timestamp, batch.serial, body), 'x-client-mutation-id': mutationId,
        },
      });
      status = res.status;
      const answer = (await res.json().catch(() => null)) as { ok?: boolean; error?: { code?: string } } | null;
      if (res.ok && answer?.ok === true) {
        o.queue.ack(batch.id);
        failed.delete(batch.id);
        return true;
      }
      error = answer?.error?.code ?? `http_${status}`;
    } catch {
      error = status ? 'queue_write_failed' : 'erp_unreachable';
    }
    const failures = (previous?.failures ?? 0) + 1;
    // The ERP stores most error answers per mutation id, so a retry after an HTTP error needs a new one.
    failed.set(batch.id, { failures, error, nextAt: now() + backoff(failures), mutationId: status ? randomUUID() : mutationId });
    if (failures === 1) log(`ADMS ${batch.serial}: batch not accepted (${error}); it stays queued and will be retried.`);
    return !(status === 0 || status >= 500 || [401, 403, 404, 429].includes(status));
  }

  async function pass() {
    if (!o.erpUrl) return;
    const stopped = new Set<string>();
    for (const batch of o.queue.pending()) {
      const token = o.devices.get(batch.serial)?.token;
      if (!token || stopped.has(batch.serial) || (failed.get(batch.id)?.nextAt ?? 0) > now()) continue;
      if (!(await deliver(batch, token))) stopped.add(batch.serial);
    }
  }

  return {
    /** One delivery pass. Concurrent callers share the running pass. */
    flush(): Promise<void> {
      running ??= pass().finally(() => { running = null; });
      return running;
    },
    /** Makes waiting batches due at once, e.g. after a new token was saved. */
    retryNow() { for (const f of failed.values()) f.nextAt = 0; },
    status() {
      const last = [...failed.values()].at(-1);
      return { queued: o.queue.size, punches: o.queue.pending().reduce((n, b) => n + b.punches.length, 0), lastError: last?.error ?? null };
    },
  };
}
