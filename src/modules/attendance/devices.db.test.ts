import { createHmac } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Tx } from '@/db/client';
import { newId } from '@/lib/ids';
import { ingestPunches, listDevices, registerDevice } from './server/devices';

/** Runs only with PG_TEST_URL set, in its own schema. */
const url = process.env.PG_TEST_URL;
const schema = `dev_${Date.now().toString(36)}`;
let sql: postgres.Sql;
let orm: ReturnType<typeof drizzle>;
const run = <T>(fn: (tx: Tx) => Promise<T>) => orm.transaction((tx) => fn(tx as unknown as Tx));
const user = newId();
const now = new Date('2026-03-12T12:00:00Z');
const ctx = { actor: { userId: user, label: 'HR' }, now };

describe.skipIf(!url)('terminal ingest (database)', () => {
  beforeAll(async () => {
    sql = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: `${schema},public` } });
    await sql.unsafe(`CREATE SCHEMA ${schema}`);
    const dir = new URL('../../../db/migrations/', import.meta.url);
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) await sql.unsafe(readFileSync(new URL(file, dir), 'utf8'));
    await sql`INSERT INTO users ${sql({ id: user, username: 'hr-user', full_name: 'HR', password_hash: 'x' })}`;
    orm = drizzle(sql);
  }, 60_000);
  afterAll(async () => {
    if (!sql) return;
    await sql.unsafe(`DROP SCHEMA ${schema} CASCADE`);
    await sql.end();
  });

  it('stores each punch once, keeps unknown PINs and refuses a wrong token', async () => {
    const { token } = await run((tx) => registerDevice(tx, { serial: 'SIM0001', name: 'Gate' }, ctx));
    const timestamp = String(now.getTime() / 1000);
    const rawBody = JSON.stringify({ serial: 'SIM0001', batchId: 'b1', punches: [{ pin: '9999', at: '2026-03-12 08:00:00', status: 0, verify: 1 }] });
    const request = (key: string) => ({ serial: 'SIM0001', token: key, timestamp, rawBody, signature: createHmac('sha256', key).update(`${timestamp}\nSIM0001\n${rawBody}`).digest('hex') });
    expect(await run((tx) => ingestPunches(tx, request(token), now))).toMatchObject({ inserted: 1, duplicates: 0, unmatched: 1 });
    expect(await run((tx) => ingestPunches(tx, request(token), now))).toMatchObject({ inserted: 0, duplicates: 1 });
    await expect(run((tx) => ingestPunches(tx, request('x'.repeat(43)), now))).rejects.toMatchObject({ code: 'device_unauthorized' });
    expect((await run((tx) => listDevices(tx, ctx))).items[0]).toMatchObject({ serial: 'SIM0001', punches: 1 });
  });
});
