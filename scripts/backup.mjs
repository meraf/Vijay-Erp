import { cp, mkdir, mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { decryptFile, encryptFile, manifest, pgEnv, run, selectExpired } from './lib/backup-core.mjs';

const env = process.env;
if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required');
if (env.STORAGE_DRIVER && env.STORAGE_DRIVER !== 'local') {
  throw new Error('This backup covers local storage only; set STORAGE_DRIVER=local on the plant server');
}
const storage = resolve(env.STORAGE_LOCAL_DIR || '.data/storage');
const target = resolve(env.BACKUP_DIR || '.data/backups');
await mkdir(target, { recursive: true });
const work = await mkdtemp(join(tmpdir(), 'rebar-backup-'));
const name = `rebar-${new Date().toISOString().replace(/[-:]|\.\d{3}/g, '')}.rbk`;
const partial = join(target, `${name}.partial`);

try {
  const content = join(work, 'content');
  await mkdir(content);
  await run('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', `--file=${join(content, 'db.dump')}`], pgEnv(env.DATABASE_URL));
  // A missing storage folder fails the backup instead of silently saving no photos.
  await cp(storage, join(content, 'storage'), { recursive: true });
  await writeFile(join(work, 'manifest.json'), JSON.stringify(await manifest(content)));
  await rename(join(work, 'manifest.json'), join(content, 'manifest.json'));
  const archive = join(work, 'backup.tar.gz');
  await run('tar', ['-czf', archive, '-C', content, '.']);
  await encryptFile(archive, partial, env.BACKUP_PASSPHRASE);
  await decryptFile(partial, join(work, 'check.tar.gz'), env.BACKUP_PASSPHRASE);
  await rename(partial, join(target, name));
  const keep = {
    daily: Number(env.BACKUP_KEEP_DAILY || 7),
    weekly: Number(env.BACKUP_KEEP_WEEKLY || 4),
    monthly: Number(env.BACKUP_KEEP_MONTHLY || 12),
  };
  for (const old of selectExpired(await readdir(target), keep)) await rm(join(target, old));
  console.log(`Backup written and verified: ${join(target, name)}`);
} finally {
  await rm(partial, { force: true });
  await rm(work, { recursive: true, force: true });
}
