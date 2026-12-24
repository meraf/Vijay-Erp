import { execFileSync } from 'node:child_process';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { withTx } from '@/db/client';
import { sealBatch, verifyBatch, type Batch, type Change } from './protocol';
import { applyBatch } from './server/apply';
import { fail, ok } from './server/endpoint';
import { backoffMs, dependencyOrder, fitBody, pullOnce, runCycle, setPaused, type SyncContext } from './worker';

describe('sync worker logic', () => {
  it('backs off with jitter up to a cap', () => {
    expect(backoffMs(0, 0)).toBe(2500);
    expect(backoffMs(1, 1)).toBe(10000);
    expect(backoffMs(99, 1)).toBe(300000);
  });
  it('keeps a prefix that fits the body limit', () => {
    const rows = ['1', '2', '3'].map((seq): Change => ({ seq, table: 'units', rowId: seq, op: 'upsert', row: {} }));
    expect(fitBody(rows, 150).map((r) => r.seq)).toEqual(['1', '2']);
  });
  it('orders parents first and survives cycles', () => {
    const edges = [{ child: 'b', parent: 'a' }, { child: 'c', parent: 'b' }, { child: 'a', parent: 'c' }];
    expect(dependencyOrder(['c', 'b', 'a'], edges)).toEqual(['a', 'b', 'c']);
  });
});

// Needs two empty, throwaway PostgreSQL databases.
const siteUrl = process.env.SYNC_TEST_SITE_URL;
const hqUrl = process.env.SYNC_TEST_HQ_URL;

describe.skipIf(!siteUrl || !hqUrl)('sync between two databases', () => {
  const TOKEN = 'test-token';
  const clients: postgres.Sql[] = [];
  let site: typeof withTx;
  let hq: typeof withTx;
  let ctx: SyncContext;
  let down = false;
  let loseReply = false;
  let tamper = false;
  let foreign = false;

  const connect = (url: string): typeof withTx => {
    execFileSync('node', ['scripts/migrate.mjs'], { env: { ...process.env, DATABASE_URL: url } });
    const client = postgres(url, { max: 2, onnotice: () => {} });
    clients.push(client);
    const orm = drizzle(client);
    return (fn) => orm.transaction(fn);
  };
  const query = (run: typeof withTx, text: ReturnType<typeof sql>) => run((tx) => tx.execute(text));
  const addUnit = (run: typeof withTx, code: string, name: string) =>
    query(run, sql`insert into units (code, names, dimension) values (${code}, ${JSON.stringify({ en: name })}::text::jsonb, 'count')`);
  const nameOf = async (run: typeof withTx, code: string) =>
    (await query(run, sql`select names->>'en' as name from units where code = ${code}`))[0]?.name;

  const peer = (async (input: URL, init?: RequestInit) => {
    if (down) throw new TypeError('offline');
    if (input.pathname.endsWith('/push')) {
      const batch = JSON.parse(String(init?.body)) as Batch;
      if (!verifyBatch(batch, TOKEN)) return fail('bad_signature', 401);
      const result = await applyBatch(batch, 'site', hq);
      if (loseReply) { loseReply = false; throw new TypeError('cut'); }
      return ok(result);
    }
    const found = await query(hq, sql`select seq::text as seq, row_id, op, row from sync_outbox
      where table_name = 'units' and seq > ${input.searchParams.get('since')}::bigint order by seq`);
    const rows = found.map((r): Change => ({
      seq: String(r.seq), table: foreign ? 'vehicles' : 'units', rowId: String(r.row_id),
      op: r.op as Change['op'], row: r.row as Record<string, unknown>,
    }));
    const schema = String(new Headers(init?.headers).get('x-sync-schema'));
    return ok({ batch: rows.length ? sealBatch('hq', schema, rows, tamper ? 'wrong' : TOKEN) : null });
  }) as unknown as typeof fetch;

  beforeAll(() => {
    site = connect(siteUrl!);
    hq = connect(hqUrl!);
    ctx = { run: site, fetch: peer, peerUrl: 'http://hq.test', siteId: 'plant', token: TOKEN, allowPayroll: false };
  }, 120_000);
  afterAll(async () => { await Promise.all(clients.map((c) => c.end())); });

  const run = Date.now().toString(36);

  it('converges after an offline period, resumes after a lost reply and does not loop', async () => {
    await addUnit(site, `s-${run}`, 'from plant');
    down = true;
    await expect(runCycle(ctx)).rejects.toMatchObject({ code: 'unreachable' });
    down = false;
    loseReply = true;
    await expect(runCycle(ctx)).rejects.toMatchObject({ code: 'unreachable' });
    await addUnit(hq, `h-${run}`, 'from head office');
    await runCycle(ctx);
    expect(await nameOf(hq, `s-${run}`)).toBe('from plant');
    expect(await nameOf(site, `h-${run}`)).toBe('from head office');
    const echoed = await query(site, sql`select 1 from sync_outbox where row_id = ${`h-${run}`}`);
    expect(echoed).toHaveLength(0);
  }, 60_000);

  it('applies a repeated batch once and rejects altered rows', async () => {
    const found = await query(site, sql`select to_jsonb(u) as row from units u where code = ${`s-${run}`}`);
    const row = found[0]!.row as Record<string, unknown>;
    const change: Change = { seq: '999999999', table: 'units', rowId: String(row.id), op: 'upsert', row };
    const batch = sealBatch('plant', 'test', [change], TOKEN);
    await expect(applyBatch(batch, 'site', hq)).resolves.toMatchObject({ duplicate: false });
    await expect(applyBatch(batch, 'site', hq)).resolves.toMatchObject({ duplicate: true });
    expect(verifyBatch({ ...batch, rows: [{ ...change, row: { ...row, code: 'x' } }] }, TOKEN)).toBe(false);
  });

  it('lets head office win a conflict', async () => {
    await query(hq, sql`update units set names = '{"en":"HQ"}' where code = ${`h-${run}`}`);
    await query(site, sql`update units set names = '{"en":"plant"}' where code = ${`h-${run}`}`);
    await runCycle(ctx);
    expect(await nameOf(site, `h-${run}`)).toBe('HQ');
    expect(await nameOf(hq, `h-${run}`)).toBe('HQ');
  });

  it('refuses a forged batch and a site table from head office', async () => {
    await query(hq, sql`update units set names = '{"en":"new"}' where code = ${`h-${run}`}`);
    tamper = true;
    await expect(pullOnce(ctx)).rejects.toMatchObject({ code: 'bad_signature' });
    tamper = false;
    foreign = true;
    await expect(pullOnce(ctx)).rejects.toMatchObject({ code: 'table_refused' });
    foreign = false;
    expect(await nameOf(site, `h-${run}`)).toBe('HQ');
  });

  it('does nothing while paused', async () => {
    await setPaused(site, true);
    await expect(runCycle(ctx)).resolves.toBe('paused');
    await setPaused(site, false);
  });
});
