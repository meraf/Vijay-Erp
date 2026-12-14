import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { newId } from '@/lib/ids';
import { createOutbox, MAX_BLOB_BYTES } from './client/outbox';
import type { SendResult, Transport } from './client/transport';
import type { EnqueueInput, OutboxEvent } from './client/types';

const ok = (data: unknown = {}): SendResult => ({ kind: 'ok', data });
const down: SendResult = { kind: 'retry', unreachable: true, error: { code: 'network_error' } };
const broken: SendResult = { kind: 'retry', unreachable: false, error: { code: 'server_error' } };
const reject: SendResult = { kind: 'rejected', error: { code: 'validation_failed' } };
type Handler = (route: string, mutationId: string) => SendResult | Promise<SendResult>;

function setup(dbName = newId()) {
  const server = { handle: (() => ok()) as Handler, sent: [] as string[], ids: [] as string[], time: 1_000_000, events: [] as OutboxEvent[] };
  const send = async (route: string, id: string) => {
    server.sent.push(route);
    server.ids.push(id);
    return server.handle(route, id);
  };
  const transport: Transport = {
    record: (r) => send(r.route, r.mutationId),
    blob: (r) => {
      r.onProgress?.(r.data.size, r.data.size);
      return send(r.route, r.mutationId);
    },
  };
  const outbox = createOutbox({ transport, dbName, now: () => server.time, random: () => 0, onEvent: (e) => server.events.push(e) });
  return { outbox, server, dbName };
}
const input = (name: string, extra: Partial<EnqueueInput> = {}): EnqueueInput =>
  ({ route: `/api/${name}`, method: 'POST', body: { qty: '1.000' }, label: name, ...extra });
const photo = (holdForRecord = true) => [new Blob(['abc'], { type: 'image/jpeg' }), { route: '/api/files', fileName: 'a.jpg', label: 'a', holdForRecord }] as const;

describe('outbox', () => {
  it('survives a reload and applies the change exactly once', async () => {
    const applied = new Set<string>();
    let applications = 0;
    const serve: Handler = (_route, id) => {
      if (!applied.has(id)) { applied.add(id); applications++; }
      return ok();
    };
    const first = setup();
    // The server commits but the response is lost.
    first.server.handle = (route, id) => { void serve(route, id); return down; };
    expect((await first.outbox.enqueue(input('a'))).status).toBe('queued');
    await first.outbox.close();

    const second = setup(first.dbName);
    second.server.time += 60_000;
    second.server.handle = serve;
    await second.outbox.flush();
    expect(second.server.ids).toEqual(first.server.ids);
    expect(applications).toBe(1);
    expect((await second.outbox.summary()).unsent).toBe(0);
  });

  it('keeps order per key, lets other items pass and backs off', async () => {
    const { outbox, server } = setup();
    server.handle = (route) => (route === '/api/a' ? broken : ok());
    await outbox.enqueue(input('a', { orderKey: 'k' }));
    await outbox.enqueue(input('b', { orderKey: 'k' }));
    await outbox.enqueue(input('c'));
    expect(server.sent).toEqual(['/api/a', '/api/c']);
    const [head] = (await outbox.list()).records;
    expect(head).toMatchObject({ attempts: 1, nextAttemptAt: server.time + 1000 });
    server.handle = () => ok();
    server.time += 1000;
    await outbox.flush();
    expect(server.sent).toEqual(['/api/a', '/api/c', '/api/a', '/api/b']);
  });

  it('pauses on 401, keeps the data and resumes', async () => {
    const { outbox, server } = setup();
    server.handle = () => ({ kind: 'auth', error: { code: 'auth_required' } });
    expect((await outbox.enqueue(input('a'))).status).toBe('queued');
    await outbox.enqueue(input('b'));
    expect(server.sent).toEqual(['/api/a']);
    expect(await outbox.summary()).toMatchObject({ paused: true, pending: 2 });
    server.handle = () => ok();
    await outbox.resume();
    expect(await outbox.summary()).toMatchObject({ paused: false, unsent: 0 });
  });

  it('fails rejected items, blocks their key, and resends an edit under a new mutation id', async () => {
    const { outbox, server } = setup();
    server.handle = () => reject;
    const result = await outbox.enqueue(input('a', { orderKey: 'k' }));
    expect(result).toMatchObject({ status: 'rejected', error: { code: 'validation_failed' } });
    expect((await outbox.enqueue(input('b', { orderKey: 'k' }))).status).toBe('queued');
    expect(await outbox.exportFailed()).toContain('validation_failed');
    expect(server.sent).toEqual(['/api/a']);
    server.handle = () => ok();
    await outbox.edit(result.id, { qty: '2.000' });
    expect(server.sent).toEqual(['/api/a', '/api/a', '/api/b']);
    expect(server.ids[1]).not.toBe(server.ids[0]);
    expect((await outbox.summary()).unsent).toBe(0);
  });

  it('retries a failed item on request', async () => {
    const { outbox, server } = setup();
    server.handle = () => reject;
    const { id } = await outbox.enqueue(input('a'));
    server.handle = () => ok();
    await outbox.retry(id);
    expect((await outbox.summary()).unsent).toBe(0);
  });

  it('returns a form rejection without keeping the record, and releases its files', async () => {
    const { outbox, server } = setup();
    const blobId = await outbox.queueBlob(...photo());
    server.handle = () => reject;
    expect((await outbox.enqueue(input('a', { blobIds: [blobId], keepRejected: false }))).status).toBe('rejected');
    const { records, blobs } = await outbox.list();
    expect(records).toHaveLength(0);
    expect(blobs[0]).toMatchObject({ status: 'held', parentId: null });
  });

  it('sends a record before its files and reports progress', async () => {
    const { outbox, server } = setup();
    const blobId = await outbox.queueBlob(...photo());
    server.handle = () => down;
    await outbox.enqueue(input('r', { blobIds: [blobId] }));
    expect(server.sent).toEqual(['/api/r']);
    server.handle = () => ok();
    server.time += 60_000;
    await outbox.flush();
    expect(server.sent).toEqual(['/api/r', '/api/r', '/api/files']);
    expect(server.events.some((e) => e.type === 'progress')).toBe(true);
    expect((await outbox.summary()).unsent).toBe(0);
  });

  it('refuses large or missing files and resends a damaged upload', async () => {
    const { outbox, server } = setup();
    await expect(outbox.queueBlob(new Blob([new Uint8Array(MAX_BLOB_BYTES + 1)]), photo()[1])).rejects.toMatchObject({ code: 'blob_too_large' });
    await expect(outbox.enqueue(input('a', { blobIds: ['nope'] }))).rejects.toMatchObject({ code: 'blob_missing' });
    await expect(outbox.enqueue({ ...input('a'), route: 'https://elsewhere.example/api/a' })).rejects.toMatchObject({ code: 'invalid_route' });
    expect((await outbox.summary()).unsent).toBe(0);
    server.handle = () => ok({ sha256: '0'.repeat(64) });
    await outbox.queueBlob(...photo(false));
    await outbox.flush();
    expect((await outbox.list()).blobs[0]?.error?.code).toBe('checksum_mismatch');
    server.handle = () => ok();
    server.time += 60_000;
    await outbox.flush();
    expect((await outbox.summary()).unsent).toBe(0);
  });

  it('never sends one user’s work as another', async () => {
    const { outbox, server } = setup();
    await outbox.setUser('u1');
    server.handle = () => down;
    await outbox.enqueue(input('a'));
    server.handle = () => ok();
    await outbox.setUser(null);
    await outbox.setUser('u2');
    expect(server.sent).toHaveLength(1);
    expect(await outbox.summary()).toMatchObject({ unsent: 1, otherUser: 1 });
    await outbox.setUser('u1');
    expect((await outbox.summary()).unsent).toBe(0);
  });

  it('discards a record together with its files', async () => {
    const { outbox, server } = setup();
    server.handle = () => down;
    const blobId = await outbox.queueBlob(...photo());
    const { id } = await outbox.enqueue(input('a', { blobIds: [blobId] }));
    await outbox.discard(id);
    expect((await outbox.summary()).unsent).toBe(0);
  });

  it('recovers an item left in "sending" by a closed tab', async () => {
    const { outbox, server } = setup();
    server.handle = () => down;
    await outbox.enqueue(input('a'));
    const db = await outbox.open();
    const [record] = await db.getAll('outbox');
    await db.put('outbox', { ...record!, status: 'sending' });
    server.handle = () => ok();
    server.time += 60_000;
    await outbox.flush();
    expect((await outbox.summary()).unsent).toBe(0);
  });

  it('delivers each item once when two tabs flush together', async () => {
    const first = setup();
    first.server.handle = () => down;
    await first.outbox.enqueue(input('a'));
    await first.outbox.enqueue(input('b'));
    const second = setup(first.dbName);
    const delivered: string[] = [];
    for (const tab of [first, second]) {
      tab.server.time += 120_000;
      tab.server.handle = async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        delivered.push(route);
        return ok();
      };
    }
    await Promise.all([first.outbox.flush(), second.outbox.flush()]);
    expect(delivered.sort()).toEqual(['/api/a', '/api/b']);
  });
});
