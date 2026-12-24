// Moves a Vercel deployment's data to the plant server. Run it on the plant server; see docs/MIGRATE_VERCEL_TO_SERVER.md.
//   node --env-file=migrate.env scripts/migrate-from-vercel.mjs --from-storage vercel-blob --check
//   node --env-file=migrate.env scripts/migrate-from-vercel.mjs --from-storage vercel-blob
//   node --env-file=migrate.env scripts/migrate-from-vercel.mjs --maintenance on|off
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import postgres from 'postgres';
import { pgEnv, run } from './lib/backup-core.mjs';
import {
  FILE_REFERENCES, MAINTENANCE_KEY, MigrateError, cleanUrl, compareMaps, migrationProblems, parseOptions, reportMarkdown,
} from './lib/migrate-vercel-core.mjs';

const env = process.env;
const connect = (url) => postgres(cleanUrl(url), { max: 1, prepare: false, onnotice: () => {}, connect_timeout: 20 });
const quote = (name) => `"${name.replaceAll('"', '""')}"`;

async function repoMigrations() {
  const dir = new URL('../db/migrations/', import.meta.url);
  const names = (await readdir(dir)).filter((n) => /^\d{4}_.+\.sql$/.test(n)).sort();
  // Same checksum rule as scripts/migrate.mjs.
  return Promise.all(names.map(async (name) => ({
    name, checksum: createHash('sha256').update((await readFile(new URL(name, dir), 'utf8')).replace(/\r\n/g, '\n')).digest('hex'),
  })));
}
const applied = async (sql) => [...(await sql`select name, checksum from _migrations order by name`)];
const tables = async (sql) => (await sql`select tablename from pg_tables where schemaname = 'public' order by tablename`).map((r) => r.tablename);

async function rowCounts(sql) {
  const counts = {};
  for (const table of await tables(sql)) {
    const [row] = await sql.unsafe(`select count(*)::text as n from public.${quote(table)}`);
    counts[table] = row.n;
  }
  return counts;
}
async function sequences(sql) {
  const found = await sql`select sequencename, last_value::text as value from pg_sequences where schemaname = 'public'`;
  return Object.fromEntries(found.map((r) => [r.sequencename, r.value]));
}
const auditHead = async (sql) => {
  const [exists] = await sql`select to_regclass('public.audit_log') as t`;
  if (!exists.t) return null;
  const [row] = await sql`select row_hash from audit_log order by seq desc limit 1`;
  return row?.row_hash ?? null;
};

async function setMaintenance(url, on) {
  const sql = connect(url);
  try {
    await sql`
      insert into app_settings (key, value) values (${MAINTENANCE_KEY}, ${sql.json(on)})
      on conflict (key, scope, scope_id) do update set value = excluded.value, version = app_settings.version + 1, updated_at = now()`;
    console.log(`Maintenance mode is ${on ? 'ON' : 'OFF'} for the hosted app.`);
  } finally {
    await sql.end();
  }
}

/** pg_dump must not be older than the hosted server. */
async function checkTools(source) {
  const [{ v }] = await source`select current_setting('server_version_num')::int as v`;
  const server = Math.floor(v / 10000);
  for (const tool of ['pg_dump', 'pg_restore']) {
    const { stdout } = await promisify(execFile)(tool, ['--version']).catch(() => { throw new MigrateError(`${tool} is not installed`); });
    const major = Number(/(\d+)(\.\d+)?/.exec(stdout)?.[1]);
    if (major < server) throw new MigrateError(`${tool} ${major} is older than the hosted PostgreSQL ${server}; install postgresql-client-${server}`);
  }
}

/** A table dump does not carry extensions; create the same ones in the same schemas first. */
async function prepareTarget(source, target) {
  const used = await source`
    select e.extname as name, n.nspname as schema from pg_extension e join pg_namespace n on n.oid = e.extnamespace
    where e.extname in ('citext', 'pgcrypto')`;
  for (const { name, schema } of used) {
    await target.unsafe(`create schema if not exists ${quote(schema)}`);
    await target.unsafe(`create extension if not exists ${quote(name)} with schema ${quote(schema)}`);
  }
  const extra = [...new Set(used.map((e) => e.schema))].filter((s) => s !== 'public');
  if (extra.length) {
    const [{ db }] = await target`select current_database() as db`;
    await target.unsafe(`alter database ${quote(db)} set search_path = public, ${extra.map(quote).join(', ')}`);
  }
}

async function transfer(work) {
  const dump = join(work, 'db.dump');
  await run('pg_dump', ['--format=custom', '--schema=public', '--no-owner', '--no-privileges', `--file=${dump}`], pgEnv(env.SOURCE_DATABASE_URL));
  const { stdout } = await promisify(execFile)('pg_restore', ['--list', dump], { maxBuffer: 64 * 1024 * 1024 });
  // The new database already has a "public" schema.
  const list = stdout.split('\n').filter((line) => !/ (SCHEMA - public|COMMENT - SCHEMA public) /.test(line)).join('\n');
  await writeFile(join(work, 'restore.list'), list);
  const target = pgEnv(env.TARGET_DATABASE_URL);
  await run('pg_restore', ['--single-transaction', '--exit-on-error', '--no-owner', '--no-privileges',
    `--use-list=${join(work, 'restore.list')}`, `--dbname=${target.PGDATABASE}`, dump], target);
}

function copyStorage(from) {
  const script = fileURLToPath(new URL('./storage-copy.mjs', import.meta.url));
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [script, '--from', from, '--to', 'local'], { stdio: 'inherit', env });
    child.on('error', fail);
    child.on('close', (code) => (code === 0 ? done() : fail(new MigrateError('Some files were not copied; see the lines marked FAILED above'))));
  });
}

async function checkReferences(sql, root) {
  const present = new Set(await tables(sql));
  const result = { checked: 0, bad: 0, examples: [] };
  for (const { table, key } of FILE_REFERENCES) {
    if (!present.has(table)) continue;
    for (const row of await sql.unsafe(`select ${quote(key)} as key, sha256 from public.${quote(table)} where ${quote(key)} is not null`)) {
      result.checked += 1;
      const path = resolve(root, row.key);
      let found = null;
      if (path.startsWith(root + sep)) {
        const hash = createHash('sha256');
        try {
          for await (const chunk of createReadStream(path)) hash.update(chunk);
          found = hash.digest('hex');
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
      if (found !== row.sha256) {
        result.bad += 1;
        if (result.examples.length < 20) result.examples.push(`${table}: ${row.key} ${found ? 'differs' : 'is missing'}`);
      }
    }
  }
  return result;
}

async function writeReport(dir, report) {
  await mkdir(dir, { recursive: true });
  const base = join(dir, `report-${report.startedAt.replace(/[-:]|\.\d{3}/g, '')}`);
  await writeFile(`${base}.json`, JSON.stringify(report, null, 2), { mode: 0o600 });
  await writeFile(`${base}.md`, reportMarkdown(report), { mode: 0o600 });
  console.log(`Report: ${base}.md`);
}

async function main() {
  const options = parseOptions(process.argv.slice(2), env);
  if (options.maintenance) return setMaintenance(env.SOURCE_DATABASE_URL, options.maintenance === 'on');

  const source = connect(env.SOURCE_DATABASE_URL);
  const target = connect(env.TARGET_DATABASE_URL);
  const work = await mkdtemp(join(tmpdir(), 'rebar-migrate-'));
  let frozen = false;
  try {
    // Preflight: nothing is changed on either side.
    await checkTools(source);
    const repo = await repoMigrations();
    const before = migrationProblems(repo, await applied(source));
    if (before.length) throw new MigrateError(`Migration mismatch. Deploy this same code version to Vercel first:\n  ${before.join('\n  ')}`);
    if ((await tables(target)).length) throw new MigrateError('TARGET_DATABASE_URL is not empty. Create a new database (do not run migrations on it).');
    console.log('Preflight passed: tools, migrations and an empty target.');
    if (options.check) return undefined;

    const report = { startedAt: new Date().toISOString(), ok: false, problems: [], counts: [], sequences: [], files: { checked: 0, bad: 0 } };
    await setMaintenance(env.SOURCE_DATABASE_URL, true);
    frozen = true;
    console.log(`Waiting ${options.drainSeconds} s for requests already running...`);
    await sleep(options.drainSeconds * 1000);
    const hosted = { counts: await rowCounts(source), sequences: await sequences(source), head: await auditHead(source) };

    console.log('Copying the database...');
    await prepareTarget(source, target);
    await transfer(work);

    report.problems.push(...migrationProblems(repo, await applied(source), await applied(target)));
    report.counts = compareMaps(hosted.counts, await rowCounts(target));
    report.sequences = compareMaps(hosted.sequences, await sequences(target));
    if (report.counts.some((r) => !r.ok)) report.problems.push('Row counts differ');
    if (report.sequences.some((r) => !r.ok)) report.problems.push('Sequence positions differ');
    if ((await auditHead(target)) !== hosted.head) report.problems.push('The newest audit entry differs');

    console.log('Copying stored files...');
    await copyStorage(options.fromStorage);
    const references = await checkReferences(target, resolve(env.TO_STORAGE_LOCAL_DIR));
    report.files = references;
    if (references.bad) report.problems.push(...references.examples);

    // Business data must not have moved while it was being copied (sign-ins and request counters may).
    const after = await rowCounts(source);
    const moved = Object.keys(after).filter((t) => !/session|rate_limit|idempot|client_mutation|login/.test(t) && after[t] !== hosted.counts[t]);
    if (moved.length) report.problems.push(`The hosted database changed during the copy: ${moved.join(', ')}`);

    report.ok = report.problems.length === 0;
    if (report.ok) await target`delete from app_settings where key = ${MAINTENANCE_KEY}`;
    await writeReport(resolve(options.reportDir), report);
    if (!report.ok) throw new MigrateError(`Verification failed:\n  ${report.problems.join('\n  ')}`);
    frozen = false;
    console.log('Migration verified. The hosted app stays in maintenance mode; follow the checklist in the report.');
    return undefined;
  } finally {
    await rm(work, { recursive: true, force: true });
    await Promise.allSettled([source.end(), target.end()]);
    if (frozen) {
      console.log('The migration did not finish: opening the hosted app again. Use a new empty database for the next attempt.');
      await setMaintenance(env.SOURCE_DATABASE_URL, false).catch((error) => {
        console.error(`Could not switch maintenance off (${error.message}). Run this script with --maintenance off.`);
      });
    }
  }
}

main().catch((error) => {
  console.error(error instanceof MigrateError ? error.message : `${error.code ?? ''} ${error.message}`.trim());
  process.exitCode = 1;
});
