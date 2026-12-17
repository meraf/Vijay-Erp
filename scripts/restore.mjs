import { cp, mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import postgres from 'postgres';
import { decryptFile, manifest, pgEnv, run } from './lib/backup-core.mjs';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const file = args.find((arg) => !arg.startsWith('--'));
if (!file) throw new Error('Usage: node scripts/restore.mjs <file.rbk> [--dry-run]');
const env = process.env;
const work = await mkdtemp(join(tmpdir(), 'rebar-restore-'));

try {
  const archive = join(work, 'backup.tar.gz');
  const content = join(work, 'content');
  await mkdir(content);
  await decryptFile(resolve(file), archive, env.BACKUP_PASSPHRASE);
  await run('tar', ['-xzf', archive, '-C', content]);
  const expected = JSON.parse(await readFile(join(content, 'manifest.json'), 'utf8'));
  const actual = await manifest(content);
  delete actual['manifest.json'];
  if (!isDeepStrictEqual(actual, expected)) throw new Error('File hashes do not match the manifest');
  const dump = join(content, 'db.dump');
  await run('pg_restore', ['--list', dump]);

  if (dryRun) {
    console.log(`Dry run passed: ${Object.keys(expected).length} files verified`);
  } else {
    if (!env.RESTORE_DATABASE_URL || !env.RESTORE_STORAGE_DIR) {
      throw new Error('Set RESTORE_DATABASE_URL (an empty database) and RESTORE_STORAGE_DIR (an empty folder)');
    }
    const storage = resolve(env.RESTORE_STORAGE_DIR);
    await mkdir(storage, { recursive: true });
    if ((await readdir(storage)).length) throw new Error('RESTORE_STORAGE_DIR is not empty');
    const sql = postgres(env.RESTORE_DATABASE_URL, { max: 1, prepare: false });
    const [{ count }] = await sql`
      select count(*)::int as count from pg_tables
      where schemaname not in ('pg_catalog', 'information_schema')`;
    await sql.end();
    if (count) throw new Error('RESTORE_DATABASE_URL is not empty; create a new database');
    const target = pgEnv(env.RESTORE_DATABASE_URL);
    await run('pg_restore', ['--single-transaction', '--exit-on-error', '--no-owner', '--no-privileges', `--dbname=${target.PGDATABASE}`, dump], target);
    await cp(join(content, 'storage'), storage, { recursive: true });
    console.log('Restore complete');
  }
} finally {
  await rm(work, { recursive: true, force: true });
}
