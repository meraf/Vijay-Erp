import { readdirSync, readFileSync } from 'node:fs';
import postgres from 'postgres';
import { describe, expect, it } from 'vitest';
import { HQ_OWNED, NEVER_SYNCED, PAYROLL, SHARED, SITE_OWNED, classify } from './config';

const dir = 'db/migrations';
const source = readdirSync(dir).filter((f) => f.endsWith('.sql')).map((f) => readFileSync(`${dir}/${f}`, 'utf8')).join('\n');
const tables = [...new Set([...source.matchAll(/^\s*CREATE TABLE (?:IF NOT EXISTS )?"?(\w+)/gim)].map((m) => m[1]!))];

describe('sync classification', () => {
  it('puts every table in exactly one class', () => {
    const all = [...HQ_OWNED, ...SHARED, ...SITE_OWNED, ...PAYROLL, ...NEVER_SYNCED];
    expect(tables.filter((t) => !classify(t))).toEqual([]);
    expect(all.filter((t, i) => all.indexOf(t) !== i)).toEqual([]);
  });
});

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)('sync triggers (migrated database)', () => {
  it('are attached to every synced table and roll back with the write', async () => {
    const sql = postgres(url!, { max: 1 });
    try {
      const attached = (await sql`select c.relname as name from pg_trigger t join pg_class c on c.oid = t.tgrelid
        where t.tgname = 'zz_sync_capture' and c.relnamespace = current_schema()::regnamespace`).map((r) => String(r.name));
      expect(tables.filter((t) => classify(t) !== 'never' && !attached.includes(t))).toEqual([]);

      const count = async () => Number((await sql`select count(*) as n from sync_outbox`)[0]!.n);
      const before = await count();
      await sql.begin(async (tx) => {
        await tx`insert into units (code, names, dimension) values ('zz_probe', '{"en":"x"}', 'count')`;
        const [seen] = await tx`select count(*) as n from sync_outbox`;
        expect(Number(seen!.n)).toBe(before + 1);
        throw new Error('rollback');
      }).catch((e) => { if ((e as Error).message !== 'rollback') throw e; });
      expect(await count()).toBe(before);
    } finally { await sql.end(); }
  });
});
