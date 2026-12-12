import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import postgres from 'postgres';

try { process.loadEnvFile(); } catch { /* no .env file */ }
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');

const dir = new URL('../db/migrations/', import.meta.url);
const statusOnly = process.argv.includes('--status');
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
// Transaction-level lock, so it also works behind a transaction pooler.
const locked = (fn) => sql.begin(async (tx) => { await tx`select pg_advisory_xact_lock(727274)`; return fn(tx); });

try {
  const names = (await readdir(dir)).filter((n) => /^\d{4}_.+\.sql$/.test(n)).sort();
  const files = await Promise.all(names.map(async (name) => {
    const body = await readFile(new URL(name, dir), 'utf8');
    return { name, body, checksum: createHash('sha256').update(body.replace(/\r\n/g, '\n')).digest('hex') };
  }));
  await locked((tx) => tx`create table if not exists _migrations (name text primary key, checksum text not null, applied_at timestamptz not null default now())`);
  for (const row of await sql`select name, checksum from _migrations`) {
    if (files.find((f) => f.name === row.name)?.checksum !== row.checksum) throw new Error(`Applied migration changed or missing: ${row.name}`);
  }
  for (const { name, body, checksum } of files) {
    await locked(async (tx) => {
      const [done] = await tx`select 1 from _migrations where name = ${name}`;
      if (statusOnly) return console.log(`${done ? 'applied' : 'pending'}  ${name}`);
      if (done) return;
      await tx.unsafe(body);
      await tx`insert into _migrations (name, checksum) values (${name}, ${checksum})`;
      console.log(`applied  ${name}`);
    });
  }
} finally {
  await sql.end();
}
