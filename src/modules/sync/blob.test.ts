import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Storage } from '@/adapters/storage/types';
import type { withTx } from '@/db/client';
import { CHUNK_BYTES, chunkCount, chunkOf, partKey, throttleMs } from './blob';
import { actionsFor, differences } from './conflicts';
import { haveParts, receiveChunk } from './server/blob';
import { ok } from './server/endpoint';
import { pushBlobs, type SyncContext } from './worker';

const hash = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
function memory() {
  const files = new Map<string, Uint8Array>();
  const storage = {
    put: async ({ key, body }: { key: string; body: Uint8Array }) => { files.set(key, new Uint8Array(body)); return { sha256: hash(body), size: body.length }; },
    get: async (key: string) => files.get(key)!,
    exists: async (key: string) => files.has(key),
    delete: async (key: string) => { files.delete(key); },
  } as unknown as Storage;
  return { files, storage };
}
const big = new Uint8Array(CHUNK_BYTES * 2 + 5).map((_, i) => i % 251);
const record = { key: 'evidence/a.jpg', sha256: hash(big), mime: 'image/jpeg' };
const base = { source: 'evidence_images' as const, id: 'x', record, count: 3 };

describe('file copy', () => {
  it('splits and throttles', () => {
    expect([chunkCount(0), chunkCount(CHUNK_BYTES), chunkCount(CHUNK_BYTES + 1)]).toEqual([1, 1, 2]);
    expect(throttleMs(1_000_000, 100, 4000)).toBe(6000);
    expect(throttleMs(1_000_000, 0, 0)).toBe(0);
  });

  it('assembles parts in any order, reports what it has and cleans up', async () => {
    const { files, storage } = memory();
    await receiveChunk(storage, { ...base, index: 2, bytes: chunkOf(big, 2) });
    await receiveChunk(storage, { ...base, index: 0, bytes: chunkOf(big, 0) });
    expect(await haveParts(storage, base.source, base.id, record, 3)).toEqual({ stored: false, have: [0, 2] });
    expect(await receiveChunk(storage, { ...base, index: 1, bytes: chunkOf(big, 1) })).toEqual({ stored: true });
    expect([...files.keys()]).toEqual([record.key]);
    expect(hash(files.get(record.key)!)).toBe(record.sha256);
  });

  it('refuses wrong content and drops its parts', async () => {
    const { files, storage } = memory();
    await receiveChunk(storage, { ...base, index: 0, bytes: chunkOf(big, 0) });
    await receiveChunk(storage, { ...base, index: 1, bytes: chunkOf(big, 1) });
    await expect(receiveChunk(storage, { ...base, index: 2, bytes: new Uint8Array(5) })).rejects.toMatchObject({ code: 'hash_mismatch' });
    expect(files.size).toBe(0);
  });

  it('carries on after a cut connection without resending what arrived', async () => {
    const plant = memory();
    const office = memory();
    plant.files.set(record.key, big);
    const sent: number[] = [];
    let cut = 1;
    const fetch = (async (url: URL, init?: RequestInit) => {
      if (init?.method !== 'PUT') return ok(await haveParts(office.storage, base.source, base.id, record, 3));
      const index = Number(url.searchParams.get('part'));
      if (index === cut) { cut = -1; throw new TypeError('cut'); }
      sent.push(index);
      return ok(await receiveChunk(office.storage, { ...base, index, bytes: init.body as Uint8Array }));
    }) as unknown as typeof globalThis.fetch;
    let updates = 0;
    const row = { source: base.source, id: base.id, key: record.key, sha256: record.sha256, size: String(big.length) };
    let selecting = true;
    const run = (async (fn: (tx: unknown) => unknown) => fn({ execute: async () => (selecting ? [row] : (updates++, [])) })) as unknown as typeof withTx;
    const ctx: SyncContext = {
      run: (async (fn) => { const out = await run(fn); selecting = false; return out; }) as typeof withTx,
      fetch, peerUrl: 'http://hq.test', siteId: 'plant', token: 't', allowPayroll: false, storage: plant.storage,
    };
    const options = { batch_size: 500, interval_seconds: 15, bandwidth_kbps: 0, max_attempts: 20 };
    expect(await pushBlobs(ctx, options)).toBe(0);
    expect(updates).toBe(0); // unreachable uses no attempt
    selecting = true;
    expect(await pushBlobs(ctx, options)).toBe(1);
    expect(sent).toEqual([0, 1, 2]);
    expect(office.files.has(record.key)).toBe(true);
    expect(office.files.has(partKey(base.source, base.id, record.sha256, 0))).toBe(false);
  });
});

describe('conflicts', () => {
  it('shows differing fields from both sides without secrets', () => {
    const plant = { name: 'B', password_hash: 'p', updated_at: '2' };
    const office = { name: 'A', password_hash: 'h', updated_at: '1' };
    const expected = [{ field: 'name', plant: 'B', headOffice: 'A' }];
    expect(differences('site', plant, office)).toEqual(expected);
    expect(differences('cloud', office, plant)).toEqual(expected);
  });
  it('lets only head office apply a plant value, never to accounts or keys', () => {
    expect(actionsFor('site', 'items')).toEqual(['keep_head_office', 'send_to_head_office']);
    expect(actionsFor('cloud', 'items')).toEqual(['keep_head_office', 'use_plant']);
    expect(actionsFor('cloud', 'user_roles')).toEqual(['keep_head_office']);
  });
});
