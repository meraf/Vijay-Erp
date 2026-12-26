import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { GET as health } from '@/app/api/health/route';
import { GET as syncStatus } from '@/app/api/sync/status/route';
import { newId } from '@/lib/ids';
import { backoffMs } from './client/backoff';
import { createConnectivity } from './client/connectivity';
import { openOfflineDb } from './client/db';
import { encodeJpegUnder, type JpegCodec } from './client/encode-jpeg';
import { createRefData } from './client/refdata';
import { classify, createFetchTransport } from './client/transport';
import { deriveSaveState } from './lib/save-state';

describe('transport', () => {
  it('classifies responses', () => {
    expect(classify(200, { ok: true, data: 1 })).toEqual({ kind: 'ok', data: 1 });
    expect(classify(200, null)).toMatchObject({ kind: 'retry', error: { code: 'unexpected_response' } });
    expect(classify(401, null).kind).toBe('auth');
    expect(classify(413, null)).toMatchObject({ kind: 'rejected', error: { code: 'payload_too_large' } });
    expect(classify(422, { ok: false, error: { code: 'qty_negative' } })).toMatchObject({ kind: 'rejected', error: { code: 'qty_negative' } });
    expect(classify(409, { ok: false, error: { code: 'mutation_in_progress' } }).kind).toBe('retry');
    expect(classify(502, null)).toMatchObject({ kind: 'retry', unreachable: true });
  });
  it('sends the mutation id and reports network failure', async () => {
    let header: string | null = null;
    const request = { route: '/api/a', method: 'POST' as const, body: {}, mutationId: 'm1' };
    await createFetchTransport({
      fetch: async (_url, init) => {
        header = new Headers(init?.headers).get('X-Client-Mutation-Id');
        return Response.json({ ok: true });
      },
    }).record(request);
    expect(header).toBe('m1');
    const offline = createFetchTransport({ fetch: () => Promise.reject(new TypeError('failed')) });
    expect(await offline.record(request)).toMatchObject({ kind: 'retry', unreachable: true, error: { code: 'network_error' } });
  });
  it('backs off exponentially up to a cap', () => {
    expect([1, 2, 3].map((n) => backoffMs(n, () => 1))).toEqual([2000, 4000, 8000]);
    expect(backoffMs(50, () => 1)).toBe(300_000);
    expect(backoffMs(1, () => 0)).toBe(1000);
  });
});

describe('encodeJpegUnder', () => {
  const widths: number[] = [];
  const codec: JpegCodec<null> = {
    decode: async () => ({ source: null, width: 4000, height: 3000 }),
    encode: async (_source, width, height, quality) => {
      widths.push(width);
      return new Blob([new Uint8Array(Math.round((width * height * quality) / 10))], { type: 'image/jpeg' });
    },
  };
  const png = new Blob(['x'], { type: 'image/png' });

  it('leaves a small JPEG untouched', async () => {
    const small = new Blob(['x'], { type: 'image/jpeg' });
    expect(await encodeJpegUnder(small, 100, codec)).toBe(small);
  });
  it('lowers quality before shrinking', async () => {
    widths.length = 0;
    const out = await encodeJpegUnder(png, 700_000, codec);
    expect(out.size).toBeLessThanOrEqual(700_000);
    expect(out.size).toBeGreaterThan(600_000);
    expect(new Set(widths)).toEqual(new Set([4000]));
  });
  it('shrinks when quality alone is not enough, and gives up eventually', async () => {
    widths.length = 0;
    expect((await encodeJpegUnder(png, 300_000, codec)).size).toBeLessThanOrEqual(300_000);
    expect(Math.min(...widths)).toBe(2560);
    await expect(encodeJpegUnder(png, 10, codec)).rejects.toMatchObject({ code: 'blob_too_large' });
  });
});

describe('reference data and connectivity', () => {
  it('uses the ETag and keeps the cache when offline', async () => {
    const name = newId();
    const db = openOfflineDb(name);
    let offline = false;
    const refData = createRefData({
      open: () => db,
      fetch: async (_url, init) => {
        if (offline) throw new TypeError('failed');
        if (new Headers(init?.headers).get('If-None-Match') === '"1"') return new Response(null, { status: 304 });
        return Response.json({ ok: true, data: { items: [{ id: 'i' }], parties: [], units: [], settings: {} } }, { headers: { ETag: '"1"' } });
      },
    });
    expect(await refData.refresh()).toBe('updated');
    expect(await refData.refresh()).toBe('unchanged');
    offline = true;
    expect(await refData.refresh()).toBe('unavailable');
    expect((await refData.read())?.data.items).toHaveLength(1);
  });
  it('trusts the probe over the browser network flag', async () => {
    let reachable = false;
    let networkUp = true;
    const connectivity = createConnectivity({ probe: async () => reachable, isNetworkUp: () => networkUp, now: () => 5 });
    await connectivity.check();
    expect(connectivity.get().status).toBe('server_unreachable');
    networkUp = false;
    await connectivity.check();
    expect(connectivity.get().status).toBe('offline');
    reachable = true;
    await connectivity.check();
    expect(connectivity.get()).toEqual({ status: 'online', lastSuccessAt: 5 });
  });
});

describe('save state and routes', () => {
  it('claims head-office sync only with proof', () => {
    const head = { headOffice: 'synced' as const, lastSyncedAt: '2026-12-13T10:00:00Z', pending: 0 };
    const saved = Date.parse('2026-12-13T09:00:00Z');
    expect(deriveSaveState('failed', saved, head)).toBe('attention');
    expect(deriveSaveState('unsent', saved, head)).toBe('device');
    expect(deriveSaveState('none', saved, head)).toBe('head_office');
    expect(deriveSaveState('none', Date.parse('2026-12-13T11:00:00Z'), head)).toBe('server');
    expect(deriveSaveState('none', saved, null)).toBe('server');
  });
  it('answers health and sync status', async () => {
    expect(await (await health(new Request('http://x/api/health'))).json()).toMatchObject({ ok: true, data: { database: 'not_checked' } });
    const anonymous = await syncStatus(new Request('http://x/api/sync/status'));
    expect(anonymous.status).toBe(401);
    expect(await anonymous.json()).not.toHaveProperty('data');
  });
});
