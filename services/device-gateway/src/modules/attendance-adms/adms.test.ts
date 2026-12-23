import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDevices } from './devices.ts';
import { backoff, createForwarder, sign } from './forwarder.ts';
import { ack, handshake, parseAttlog, type Punch } from './parser.ts';
import { BATCH_SIZE, Queue } from './queue.ts';
import { createAdmsServer } from './server.ts';

const TOKEN = 'device-token-0123456789';
const punch = (pin = '1001', at = '2026-12-23 08:00:00'): Punch => ({ pin, at, status: 0, verify: 1, workCode: '0' });
let dir = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'adms-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('parser', () => {
  it('reads tab-separated lines and rejects bad ones', () => {
    const r = parseAttlog('1001\t2026-12-23 08:00:01\t0\t1\t0\t0\r\n\r\nbad line\n1002\t2026-02-30 08:00:00\t1\t1\n1003\t2026-12-23 17:00:00\n');
    expect(r.total).toBe(4);
    expect(r.punches).toEqual([
      { pin: '1001', at: '2026-12-23 08:00:01', status: 0, verify: 1, workCode: '0' },
      { pin: '1003', at: '2026-12-23 17:00:00', status: null, verify: null, workCode: '' },
    ]);
    expect(r.rejected).toHaveLength(2);
  });
  it('builds acknowledgements and the handshake', () => {
    expect(ack(3)).toBe('OK:3');
    expect(handshake('A1', 'None', 330)).toContain('TimeZone=330\n');
    expect(handshake('A1', '7', 180)).toContain('TimeZone=3\n');
    expect(handshake('A1', '7', null)).not.toContain('TimeZone');
  });
});

describe('queue', () => {
  it('keeps unacknowledged batches across a restart', () => {
    const first = new Queue(dir);
    const [a] = first.add('A1', [punch('1')]);
    first.add('A1', [punch('2')]);
    first.ack(a!.id);
    const again = new Queue(dir);
    expect(again.pending().map((b) => b.punches[0]!.pin)).toEqual(['2']);
  });
  it('survives a torn last line and keeps accepting', () => {
    new Queue(dir).add('A1', [punch('1')]);
    appendFileSync(join(dir, 'queue.jsonl'), '{"t":"batch","id":"x"');
    const q = new Queue(dir);
    q.add('A1', [punch('2')]);
    expect(new Queue(dir).size).toBe(2);
    expect(readFileSync(join(dir, 'queue.jsonl.corrupt'), 'utf8')).toContain('"x"');
  });
  it('splits large uploads', () => {
    const q = new Queue(dir);
    q.add('A1', Array.from({ length: BATCH_SIZE + 1 }, (_, i) => punch(String(i))));
    expect(q.pending().map((b) => b.punches.length)).toEqual([BATCH_SIZE, 1]);
  });
});

describe('devices', () => {
  it('stores tokens encrypted and reloads them', () => {
    openDevices(dir).register('A1', TOKEN);
    expect(readFileSync(join(dir, 'devices.enc')).toString('latin1')).not.toContain(TOKEN);
    expect(openDevices(dir).get('A1')?.token).toBe(TOKEN);
  });
});

describe('forwarder', () => {
  it('retries with backoff until the ERP accepts', async () => {
    const queue = new Queue(dir);
    const devices = openDevices(dir);
    devices.register('A1', TOKEN);
    queue.add('A1', [punch()]);
    const answers = [
      () => { throw new TypeError('offline'); },
      () => Response.json({ ok: false, error: { code: 'internal' } }, { status: 500 }),
      () => Response.json({ ok: true, data: {} }),
    ];
    const calls: { url: string; headers: Record<string, string>; body: string }[] = [];
    let now = 1_000_000;
    const f = createForwarder({
      queue, devices, erpUrl: 'https://erp.test', now: () => now, log: () => {},
      fetch: (async (url: URL, init: RequestInit) => {
        calls.push({ url: String(url), headers: init.headers as Record<string, string>, body: String(init.body) });
        return answers[calls.length - 1]!();
      }) as typeof fetch,
    });
    await f.flush();
    await f.flush(); // still backing off
    expect(calls).toHaveLength(1);
    expect(new Queue(dir).size).toBe(1);
    now += backoff(1);
    await f.flush();
    expect(f.status()).toMatchObject({ queued: 1, lastError: 'internal' });
    now += backoff(2);
    await f.flush();
    expect(new Queue(dir).size).toBe(0);
    const last = calls[2]!;
    expect(last.url).toBe('https://erp.test/api/attendance/ingest');
    expect(last.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(last.headers['x-signature']).toBe(sign(TOKEN, last.headers['x-timestamp']!, 'A1', last.body));
    expect(calls[1]!.headers['x-client-mutation-id']).toBe(calls[0]!.headers['x-client-mutation-id']);
    expect(last.headers['x-client-mutation-id']).not.toBe(calls[0]!.headers['x-client-mutation-id']);
  });
  it('keeps punches when no ERP address is set', async () => {
    const queue = new Queue(dir);
    queue.add('A1', [punch()]);
    await createForwarder({ queue, devices: openDevices(dir), erpUrl: null }).flush();
    expect(queue.size).toBe(1);
  });
  it('caps the delay', () => expect(backoff(100)).toBe(300_000));
});

describe('terminal endpoints', () => {
  async function start() {
    const queue = new Queue(dir);
    const devices = openDevices(dir);
    const server = createAdmsServer({ queue, devices, dir, timeZoneMinutes: null });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/iclock`;
    return { queue, devices, url, stop: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
  }
  it('refuses unknown serials, then accepts and acknowledges after registration', async () => {
    const s = await start();
    const upload = () => fetch(`${s.url}/cdata?SN=A1&table=ATTLOG&Stamp=42`, { method: 'POST', body: '1001\t2026-12-23 08:00:00\t0\t1\t0\njunk\n' });
    expect((await upload()).status).toBe(403);
    expect(s.queue.size).toBe(0);
    expect(s.devices.unknown()[0]?.serial).toBe('A1');
    s.devices.register('A1', TOKEN);
    expect(await (await upload()).text()).toBe('OK:2');
    expect(new Queue(dir).pending()[0]?.punches).toHaveLength(1);
    expect(await (await fetch(`${s.url}/cdata?SN=A1&options=all`)).text()).toContain('ATTLOGStamp=42');
    expect(await (await fetch(`${s.url}/getrequest?SN=A1`)).text()).toBe('OK');
    expect(await (await fetch(`${s.url}/devicecmd?SN=A1`, { method: 'POST', body: 'ID=1&Return=0' })).text()).toBe('OK');
    await s.stop();
  });
  it('never stores operator logs', async () => {
    const s = await start();
    s.devices.register('A1', TOKEN);
    const res = await fetch(`${s.url}/cdata?SN=A1&table=OPERLOG`, { method: 'POST', body: 'FP PIN=1\tTMP=secret' });
    expect(await res.text()).toBe('OK');
    expect(s.queue.size).toBe(0);
    await s.stop();
  });
});
