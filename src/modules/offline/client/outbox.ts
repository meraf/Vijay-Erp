import { sha256Hex } from '@/lib/hash';
import { newId } from '@/lib/ids';
import { backoffMs } from './backoff';
import { openOfflineDb, type OfflineDb } from './db';
import { createExclusive, type Exclusive } from './lock';
import type { SendResult, Transport } from './transport';
import {
  OfflineError, type BlobItem, type BlobMeta, type BlobSummary, type EnqueueInput, type EnqueueResult,
  type OutboxEvent, type OutboxItem, type OutboxSummary,
} from './types';

export const MAX_BLOB_BYTES = 4_000_000;

export interface OutboxDeps {
  transport: Transport;
  dbName?: string;
  now?: () => number;
  random?: () => number;
  exclusive?: Exclusive;
  /** How long `enqueue` waits for delivery before reporting "queued". */
  immediateWaitMs?: number;
  onEvent?: (event: OutboxEvent) => void;
}

function assertApiRoute(route: string) {
  if (!/^\/api\/[A-Za-z0-9_\-/.]+(\?[^#\s]*)?$/.test(route) || route.includes('..')) throw new OfflineError('invalid_route');
}
/** Store exactly what will be sent. */
const plain = (body: unknown): unknown => JSON.parse(JSON.stringify(body ?? null));

async function guardQuota<T>(write: () => Promise<T>) {
  try {
    return await write();
  } catch (error) {
    if ((error as Error).name === 'QuotaExceededError') throw new OfflineError('storage_full');
    throw error;
  }
}

/** First deliverable record. An undeliverable head blocks everything behind it with the same order key. */
function nextRecord(items: OutboxItem[], user: string | null, time: number) {
  const blocked = new Set<string>();
  for (const item of items) {
    if (item.orderKey && blocked.has(item.orderKey)) continue;
    if (item.status !== 'failed' && (item.ownerId === null || item.ownerId === user) && item.nextAttemptAt <= time) return item;
    if (item.orderKey) blocked.add(item.orderKey);
  }
  return undefined;
}

export function createOutbox(deps: OutboxDeps) {
  const { transport, dbName, now = Date.now, random = Math.random, immediateWaitMs = 8000, onEvent = () => {} } = deps;
  let handle: Promise<OfflineDb> | undefined;
  const open = () => (handle ??= openOfflineDb(dbName));
  const exclusive = deps.exclusive ?? createExclusive(`rebar-outbox:${dbName ?? 'default'}`, open);
  const waiting = new Set<string>();
  const delivered = new Map<string, unknown>();
  let queued: { started: boolean; promise: Promise<void> } | null = null;

  const changed = () => onEvent({ type: 'changed' });
  const getKv = async <T>(key: string) => (await (await open()).get('kv', key)) as T | undefined;
  const currentUser = async () => (await getKv<string | null>('owner')) ?? null;

  /**
   * Calls made before a run starts share it; later calls get a new run. The `started` flag (not a null reset inside the
   * callback) keeps this correct when the lock is granted synchronously, as Web Locks in recent Node versions do.
   */
  function flush(): Promise<void> {
    if (queued && !queued.started) return queued.promise;
    const run: { started: boolean; promise: Promise<void> } = { started: false, promise: Promise.resolve() };
    run.promise = exclusive(() => {
      run.started = true;
      return drain();
    }).catch((error: unknown) => {
      run.started = true; // a failed run must not be shared with later callers
      throw error;
    });
    queued = run;
    return run.promise;
  }

  /** Only the lock holder sends, so a 'sending' item found here was left by a closed tab. */
  async function recoverInterrupted(db: OfflineDb) {
    const tx = db.transaction(['outbox', 'blobs'], 'readwrite');
    for await (const cursor of tx.objectStore('outbox')) {
      if (cursor.value.status === 'sending') await cursor.update({ ...cursor.value, status: 'pending' });
    }
    for await (const cursor of tx.objectStore('blobs')) {
      if (cursor.value.status === 'sending') await cursor.update({ ...cursor.value, status: 'pending' });
    }
    await tx.done;
  }

  async function drain() {
    const db = await open();
    await recoverInterrupted(db);
    for (;;) {
      if (await getKv('paused')) return;
      const user = await currentUser();
      // A weighing names its evidence photos, so those travel before any record.
      const photo = await nextBlob(db, user, '/api/evidence');
      if (photo) {
        if (!(await sendBlob(db, photo.seq))) return;
        continue;
      }
      const record = nextRecord(await db.getAll('outbox'), user, now());
      if (record) {
        if (!(await sendRecord(db, record.seq))) return;
        continue;
      }
      // Records go first; files travel last.
      const blob = await nextBlob(db, user);
      if (!blob || !(await sendBlob(db, blob.seq))) return;
    }
  }

  async function nextBlob(db: OfflineDb, user: string | null, route?: string) {
    const awaited = new Set((await db.getAll('outbox')).flatMap((record) => record.blobIds));
    for await (const { value } of db.transaction('blobs').store) {
      if (value.status === 'pending' && (value.ownerId === null || value.ownerId === user) && value.nextAttemptAt <= now() && !awaited.has(value.id) && (!route || value.route === route)) return value;
    }
    return undefined;
  }

  function failureChanges(attempts: number, result: Exclude<SendResult, { kind: 'ok' }>) {
    if (result.kind === 'rejected') return { status: 'failed' as const, error: result.error };
    if (result.kind === 'auth') return { status: 'pending' as const, error: result.error };
    return { status: 'pending' as const, error: result.error, attempts: attempts + 1, nextAttemptAt: now() + backoffMs(attempts + 1, random) };
  }

  /** Returns false when the run should stop. */
  async function proceed(db: OfflineDb, result: SendResult) {
    if (result.kind === 'auth') {
      await db.put('kv', 'auth', 'paused');
      changed();
      return false;
    }
    return !(result.kind === 'retry' && result.unreachable);
  }

  const attempt = (send: () => Promise<SendResult>) =>
    send().catch((): SendResult => ({ kind: 'retry', unreachable: false, error: { code: 'unexpected_response' } }));

  async function sendRecord(db: OfflineDb, seq: number) {
    const claim = db.transaction('outbox', 'readwrite');
    const item = await claim.store.get(seq);
    if (item && item.status !== 'failed') await claim.store.put({ ...item, status: 'sending' });
    await claim.done;
    if (!item || item.status === 'failed') return true;
    changed();
    const result = await attempt(() => transport.record({ route: item.route, method: item.method, body: item.body, mutationId: item.mutationId }));
    if (result.kind === 'ok') {
      await db.delete('outbox', seq);
      if (waiting.has(item.id)) delivered.set(item.id, result.data);
      onEvent({ type: 'delivered', kind: 'record', id: item.id, entity: item.entity, data: result.data });
    } else {
      const latest = await db.get('outbox', seq);
      if (latest) await db.put('outbox', { ...latest, ...failureChanges(latest.attempts, result) });
    }
    changed();
    return proceed(db, result);
  }

  async function sendBlob(db: OfflineDb, seq: number) {
    const claim = db.transaction('blobs', 'readwrite');
    const item = await claim.store.get(seq);
    if (item?.status === 'pending') await claim.store.put({ ...item, status: 'sending' });
    await claim.done;
    if (item?.status !== 'pending') return true;
    changed();
    const { route, mutationId, data, mime, fileName, sha256, fields, id } = item;
    let result = await attempt(() => transport.blob({
      route, mutationId, data, mime, fileName, sha256, fields,
      onProgress: (loaded, total) => onEvent({ type: 'progress', id, loaded, total }),
    }));
    if (result.kind === 'ok') {
      const echoed = (result.data as { sha256?: unknown } | null | undefined)?.sha256;
      if (typeof echoed === 'string' && echoed !== sha256) result = { kind: 'retry', unreachable: false, error: { code: 'checksum_mismatch' } };
    }
    if (result.kind === 'ok') {
      await db.delete('blobs', seq);
      onEvent({ type: 'delivered', kind: 'blob', id, entity: item.entity, data: result.data });
    } else {
      // Re-read: a record may have claimed this file while it was uploading.
      const latest = await db.get('blobs', seq);
      if (latest) await db.put('blobs', { ...latest, ...failureChanges(latest.attempts, result) });
    }
    changed();
    return proceed(db, result);
  }

  async function withDeadline(work: Promise<void>) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<void>((resolve) => { timer = setTimeout(resolve, immediateWaitMs); });
    // The item is already stored, so a failed run only means "still queued".
    await Promise.race([work.catch(() => {}), deadline]);
    clearTimeout(timer);
  }

  /** Removes a rejected record but keeps its files for the corrected resubmission. */
  async function releaseRejected(db: OfflineDb, record: OutboxItem) {
    const tx = db.transaction(['outbox', 'blobs'], 'readwrite');
    const blobs = tx.objectStore('blobs');
    for (const blobId of record.blobIds) {
      const blob = await blobs.index('id').get(blobId);
      if (blob) await blobs.put({ ...blob, status: 'held', parentId: null });
    }
    await tx.objectStore('outbox').delete(record.seq);
    await tx.done;
    changed();
  }

  /** Writes to the device first, then tries to deliver, so closing the tab loses nothing. */
  async function enqueue(input: EnqueueInput): Promise<EnqueueResult> {
    assertApiRoute(input.route);
    const db = await open();
    const id = newId();
    const record: Omit<OutboxItem, 'seq'> = {
      id, mutationId: id, ownerId: null, route: input.route, method: input.method, body: plain(input.body),
      orderKey: input.orderKey ?? null, blobIds: input.blobIds ?? [], label: input.label, entity: input.entity ?? null,
      status: 'pending', attempts: 0, nextAttemptAt: 0, error: null, createdAt: now(),
    };
    await guardQuota(async () => {
      const tx = db.transaction(['outbox', 'blobs', 'kv'], 'readwrite');
      record.ownerId = ((await tx.objectStore('kv').get('owner')) as string | null | undefined) ?? null;
      const blobs = tx.objectStore('blobs');
      for (const blobId of record.blobIds) {
        const blob = await blobs.index('id').get(blobId);
        if (!blob) {
          tx.abort();
          await tx.done.catch(() => {});
          throw new OfflineError('blob_missing');
        }
        await blobs.put({ ...blob, parentId: id, status: blob.status === 'held' ? 'pending' : blob.status });
      }
      await Promise.all([tx.objectStore('outbox').add(record as OutboxItem), tx.done]);
    });
    changed();
    waiting.add(id);
    await withDeadline(flush());
    waiting.delete(id);
    if (delivered.has(id)) {
      const data = delivered.get(id);
      delivered.delete(id);
      return { status: 'sent', id, data };
    }
    const left = await db.getFromIndex('outbox', 'id', id);
    if (!left) return { status: 'sent', id, data: undefined }; // Delivered by another tab.
    if (left.status === 'failed' && left.error) {
      if (input.keepRejected === false) await releaseRejected(db, left);
      return { status: 'rejected', id, error: left.error };
    }
    return { status: 'queued', id };
  }

  async function queueBlob(blob: Blob, meta: BlobMeta) {
    assertApiRoute(meta.route);
    if (blob.size > MAX_BLOB_BYTES) throw new OfflineError('blob_too_large', { maxBytes: MAX_BLOB_BYTES });
    const sha256 = await sha256Hex(await blob.arrayBuffer());
    const db = await open();
    const id = newId();
    const item: Omit<BlobItem, 'seq'> = {
      id, mutationId: id, ownerId: await currentUser(), parentId: null, route: meta.route, label: meta.label,
      entity: meta.entity ?? null, fields: meta.fields ?? {}, fileName: meta.fileName,
      mime: blob.type || 'application/octet-stream', size: blob.size, sha256, data: blob,
      status: meta.holdForRecord ? 'held' : 'pending', attempts: 0, nextAttemptAt: 0, error: null, createdAt: now(),
    };
    await guardQuota(() => db.add('blobs', item as BlobItem));
    changed();
    if (!meta.holdForRecord) void flush().catch(() => {});
    return id;
  }

  /** A failed item gets a new mutation id (the server rejected the old one); a waiting item keeps it. */
  const revived = <T extends OutboxItem | BlobItem>(item: T): T => ({
    ...item, status: 'pending', nextAttemptAt: 0, error: null,
    ...(item.status === 'failed' ? { attempts: 0, mutationId: newId() } : {}),
  });

  async function requeue(wanted: (item: OutboxItem | BlobItem) => boolean) {
    const tx = (await open()).transaction(['outbox', 'blobs'], 'readwrite');
    for await (const cursor of tx.objectStore('outbox')) {
      const item = cursor.value;
      if (item.status !== 'sending' && wanted(item)) await cursor.update(revived(item));
    }
    for await (const cursor of tx.objectStore('blobs')) {
      const item = cursor.value;
      if (item.status !== 'sending' && item.status !== 'held' && wanted(item)) await cursor.update(revived(item));
    }
    await tx.done;
    changed();
  }

  const retry = async (id: string) => { await requeue((item) => item.id === id); await flush(); };
  const retryAll = async () => { await requeue(() => true); await flush(); };
  /** Skips the backoff wait, e.g. when the connection returns. Failed items stay failed. */
  const retryPending = async () => { await requeue((item) => item.status === 'pending'); await flush(); };

  async function resume() {
    await (await open()).delete('kv', 'paused');
    changed();
    await retryPending();
  }

  async function edit(id: string, body: unknown) {
    const tx = (await open()).transaction('outbox', 'readwrite');
    const item = await tx.store.index('id').get(id);
    if (item && item.status !== 'sending') {
      await tx.store.put({ ...item, body: plain(body), mutationId: newId(), status: 'pending', attempts: 0, nextAttemptAt: 0, error: null });
    }
    await tx.done;
    if (!item) throw new OfflineError('not_found');
    if (item.status === 'sending') throw new OfflineError('busy');
    changed();
    await flush();
  }

  /** Permanent. The UI must confirm first. Discarding a record discards its files. */
  async function discard(id: string) {
    const tx = (await open()).transaction(['outbox', 'blobs'], 'readwrite');
    const record = await tx.objectStore('outbox').index('id').get(id);
    const blobs = tx.objectStore('blobs');
    const targets = await Promise.all((record ? record.blobIds : [id]).map((blobId) => blobs.index('id').get(blobId)));
    const busy = record?.status === 'sending' || targets.some((blob) => blob?.status === 'sending');
    if (!busy) {
      if (record) await tx.objectStore('outbox').delete(record.seq);
      for (const blob of targets) if (blob) await blobs.delete(blob.seq);
    }
    await tx.done;
    if (busy) throw new OfflineError('busy');
    changed();
    void flush().catch(() => {});
  }

  async function list() {
    const db = await open();
    const records = await db.getAll('outbox');
    const blobs: BlobSummary[] = [];
    for await (const { value } of db.transaction('blobs').store) {
      const { data: _data, ...summary } = value;
      blobs.push(summary);
    }
    return { records, blobs };
  }

  async function summary(lists?: Awaited<ReturnType<typeof list>>): Promise<OutboxSummary> {
    const { records, blobs } = lists ?? (await list());
    const all = [...records, ...blobs];
    const user = await currentUser();
    const count = (...states: string[]) => all.filter((item) => states.includes(item.status)).length;
    return {
      pending: count('pending', 'sending'), failed: count('failed'), held: count('held'), unsent: all.length,
      otherUser: all.filter((item) => item.ownerId !== null && item.ownerId !== user).length,
      paused: Boolean(await getKv('paused')),
    };
  }

  async function exportFailed() {
    const { records, blobs } = await list();
    const failed = <T extends { status: string }>(items: T[]) => items.filter((item) => item.status === 'failed');
    return JSON.stringify({ exportedAt: new Date(now()).toISOString(), records: failed(records), files: failed(blobs) }, null, 2);
  }

  /** Call after sign-in, session check and sign-out. Nothing unsent is ever removed here. */
  async function setUser(userId: string | null) {
    const db = await open();
    if (userId) {
      const previous = await getKv<string>('lastUser');
      if (previous && previous !== userId) await db.delete('refdata', 'snapshot');
      await db.put('kv', userId, 'lastUser');
      await db.delete('kv', 'paused');
    }
    await db.put('kv', userId, 'owner');
    changed();
    if (userId) await retryPending();
  }

  async function close() {
    (await handle)?.close();
    handle = undefined;
  }

  return { open, close, flush, enqueue, queueBlob, retry, retryAll, retryPending, resume, edit, discard, list, summary, exportFailed, setUser };
}
export type Outbox = ReturnType<typeof createOutbox>;
