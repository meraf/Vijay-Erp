// Backup operations shared by `scripts/backup.mjs` and the Backups page (server builds). Encryption and retention
// primitives live in backup-core.mjs.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { cp, mkdir, mkdtemp, open, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import postgres from 'postgres';
import { decryptFile, encryptFile, manifest, pgEnv, run, selectExpired } from './backup-core.mjs';

export const BACKUP_NAME = /^rebar-\d{8}T\d{6}Z\.rbk$/;
export const SETTING_KEYS = {
  keepDaily: 'backup.keepDaily', keepWeekly: 'backup.keepWeekly', keepMonthly: 'backup.keepMonthly', offsite: 'backup.offsiteEnabled',
};
const LOCK = '.lock';
const LOCK_STALE_MS = 5 * 60_000;
const PART_SIZE = 64 * 1024 * 1024;

export class BackupError extends Error {
  constructor(code, params = {}, status = 422, cause) {
    super(code, cause ? { cause } : undefined);
    this.name = 'BackupError';
    this.code = code;
    this.params = params;
    this.status = status;
  }
}

const count = (value, fallback, min) => {
  const n = Number(value);
  return value !== undefined && value !== '' && Number.isInteger(n) && n >= min && n <= 1000 ? n : fallback;
};

/** Values saved on the Settings screen win over the environment; the environment wins over the built-in defaults. */
export function backupConfig(env = process.env, stored = {}) {
  const missing = [
    ...(!env.DATABASE_URL ? ['DATABASE_URL'] : []),
    ...(!env.BACKUP_PASSPHRASE || env.BACKUP_PASSPHRASE.length < 16 ? ['BACKUP_PASSPHRASE'] : []),
    ...(env.STORAGE_DRIVER && env.STORAGE_DRIVER !== 'local' ? ['STORAGE_DRIVER=local'] : []),
  ];
  const offsite = env.BACKUP_S3_BUCKET
    ? {
        bucket: env.BACKUP_S3_BUCKET,
        prefix: (env.BACKUP_S3_PREFIX || 'rebar-backups').replace(/^\/+|\/+$/g, ''),
        endpoint: env.BACKUP_S3_ENDPOINT || undefined,
        region: env.BACKUP_S3_REGION || 'us-east-1',
        accessKeyId: env.BACKUP_S3_ACCESS_KEY_ID || undefined,
        secretAccessKey: env.BACKUP_S3_SECRET_ACCESS_KEY || undefined,
        forcePathStyle: env.BACKUP_S3_FORCE_PATH_STYLE === 'true',
      }
    : null;
  const keep = {
    daily: count(stored[SETTING_KEYS.keepDaily], count(env.BACKUP_KEEP_DAILY, 7, 1), 1),
    weekly: count(stored[SETTING_KEYS.keepWeekly], count(env.BACKUP_KEEP_WEEKLY, 4, 0), 0),
    monthly: count(stored[SETTING_KEYS.keepMonthly], count(env.BACKUP_KEEP_MONTHLY, 12, 0), 0),
  };
  return {
    missing,
    databaseUrl: env.DATABASE_URL,
    passphrase: env.BACKUP_PASSPHRASE,
    storageDir: resolve(env.STORAGE_LOCAL_DIR || '.data/storage'),
    backupDir: resolve(env.BACKUP_DIR || '.data/backups'),
    keep,
    offsite,
    offsiteEnabled: offsite !== null && stored[SETTING_KEYS.offsite] !== false,
  };
}

export async function readStoredSettings(databaseUrl) {
  const sql = postgres(databaseUrl, { max: 1, prepare: false, connect_timeout: 10 });
  try {
    const found = await sql`select key, value from app_settings where scope = 'global' and key in ${sql(Object.values(SETTING_KEYS))}`;
    return Object.fromEntries(found.map((row) => [row.key, row.value]));
  } finally {
    await sql.end();
  }
}

const writeJson = async (path, value) => {
  await writeFile(`${path}.tmp`, JSON.stringify(value), { mode: 0o600 });
  await rename(`${path}.tmp`, path);
};
const readJson = async (path) => {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch { return null; }
};
const sidecar = (dir, name) => join(dir, `${name}.json`);
const patchSidecar = async (dir, name, patch) => writeJson(sidecar(dir, name), { ...(await readJson(sidecar(dir, name))), ...patch });

async function fileSha(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

export async function isRunning(dir) {
  try { return Date.now() - (await stat(join(dir, LOCK))).mtimeMs < LOCK_STALE_MS; } catch { return false; }
}

/** One backup or verification at a time, also across containers sharing the folder (heartbeat, not process ids). */
export async function acquireLock(dir) {
  await mkdir(dir, { recursive: true });
  const path = join(dir, LOCK);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await (await open(path, 'wx')).close();
      const beat = setInterval(() => void utimes(path, new Date(), new Date()).catch(() => {}), 30_000);
      beat.unref?.();
      return async () => { clearInterval(beat); await rm(path, { force: true }); };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (await isRunning(dir)) break;
      await rm(path, { force: true });
    }
  }
  throw new BackupError('busy', {}, 409);
}

/** Full integrity check: decrypts, unpacks, compares every file hash with the manifest and reads the dump's catalogue. */
export async function inspectBackup(file, passphrase) {
  const work = await mkdtemp(join(tmpdir(), 'rebar-verify-'));
  try {
    const archive = join(work, 'backup.tar.gz');
    const content = join(work, 'content');
    await mkdir(content);
    await decryptFile(file, archive, passphrase);
    await run('tar', ['-xzf', archive, '-C', content]);
    const expected = JSON.parse(await readFile(join(content, 'manifest.json'), 'utf8'));
    const actual = await manifest(content);
    delete actual['manifest.json'];
    if (!expected['db.dump'] || !isDeepStrictEqual(actual, expected)) throw new Error('File hashes do not match the manifest');
    await run('pg_restore', ['--list', join(content, 'db.dump')]);
    return { files: Object.keys(expected).length };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

export async function listBackups(dir) {
  let names;
  try { names = await readdir(dir); } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const items = [];
  for (const name of names.filter((n) => BACKUP_NAME.test(n)).sort().reverse()) {
    const info = await stat(join(dir, name)).catch(() => null);
    if (!info) continue;
    const meta = (await readJson(sidecar(dir, name))) ?? {};
    const m = /^rebar-(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/.exec(name);
    items.push({
      name,
      size: info.size,
      createdAt: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`,
      verifiedAt: meta.verifiedAt ?? null,
      damaged: meta.damaged === true,
      offsite: meta.offsite ?? null,
    });
  }
  return items;
}

export const readStatus = (dir) => readJson(join(dir, 'status.json'));
const writeStatus = (dir, status) => writeJson(join(dir, 'status.json'), status);

/** Deletes what the policy no longer needs, then re-reads the folder to prove the result. Damaged files never count. */
export async function applyRetention(dir, keep, newest) {
  const good = (await listBackups(dir)).filter((b) => !b.damaged).map((b) => b.name);
  const expired = selectExpired(good, keep);
  for (const name of expired) {
    await rm(join(dir, name), { force: true });
    await rm(sidecar(dir, name), { force: true });
  }
  const left = (await listBackups(dir)).filter((b) => !b.damaged).map((b) => b.name);
  if ((newest && !left.includes(newest)) || selectExpired(left, keep).length > 0) throw new BackupError('retention_failed');
  return { removed: expired, kept: left.length };
}

const md5 = (bytes) => createHash('md5').update(bytes).digest('base64');

/** S3-compatible target. Content-MD5 makes the server reject a damaged upload; the size is checked afterwards. */
export async function offsiteClient(config) {
  const sdk = await import('@aws-sdk/client-s3');
  const client = new sdk.S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: config.forcePathStyle,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: config.accessKeyId && config.secretAccessKey ? { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey } : undefined,
  });
  const Bucket = config.bucket;
  const full = (name) => `${config.prefix}/${name}`;
  return {
    async put(name, path) {
      const Key = full(name);
      const { size } = await stat(path);
      const handle = await open(path, 'r');
      const read = async (position, length) => {
        const buffer = Buffer.alloc(length);
        await handle.read(buffer, 0, length, position);
        return buffer;
      };
      try {
        if (size <= PART_SIZE) {
          const Body = await read(0, size);
          await client.send(new sdk.PutObjectCommand({ Bucket, Key, Body, ContentLength: size, ContentMD5: md5(Body) }));
          return;
        }
        const { UploadId } = await client.send(new sdk.CreateMultipartUploadCommand({ Bucket, Key }));
        try {
          const Parts = [];
          for (let position = 0, PartNumber = 1; position < size; position += PART_SIZE, PartNumber += 1) {
            const Body = await read(position, Math.min(PART_SIZE, size - position));
            const out = await client.send(new sdk.UploadPartCommand({ Bucket, Key, UploadId, PartNumber, Body, ContentLength: Body.length, ContentMD5: md5(Body) }));
            Parts.push({ ETag: out.ETag, PartNumber });
          }
          await client.send(new sdk.CompleteMultipartUploadCommand({ Bucket, Key, UploadId, MultipartUpload: { Parts } }));
        } catch (error) {
          await client.send(new sdk.AbortMultipartUploadCommand({ Bucket, Key, UploadId })).catch(() => {});
          throw error;
        }
      } finally {
        await handle.close();
      }
    },
    async size(name) {
      return Number((await client.send(new sdk.HeadObjectCommand({ Bucket, Key: full(name) }))).ContentLength ?? -1);
    },
    async list() {
      const names = [];
      let token;
      do {
        const out = await client.send(new sdk.ListObjectsV2Command({ Bucket, Prefix: `${config.prefix}/`, ContinuationToken: token }));
        for (const item of out.Contents ?? []) if (item.Key) names.push(item.Key.slice(config.prefix.length + 1));
        token = out.IsTruncated ? out.NextContinuationToken : undefined;
      } while (token);
      return names;
    },
    async remove(name) {
      await client.send(new sdk.DeleteObjectCommand({ Bucket, Key: full(name) }));
    },
  };
}

/** Uploads every good local backup that is not off-site yet, so a night without internet is caught up later. */
export async function syncOffsite(config, client, log = console.log) {
  const items = (await listBackups(config.backupDir)).filter((b) => !b.damaged);
  const result = { uploaded: 0, failed: 0 };
  let remote;
  try {
    remote = new Set(await client.list());
  } catch (error) {
    log(`Off-site storage is not reachable: ${error.message}`);
    for (const item of items) if (item.offsite !== 'uploaded') await patchSidecar(config.backupDir, item.name, { offsite: 'failed' });
    return { uploaded: 0, failed: items.filter((i) => i.offsite !== 'uploaded').length };
  }
  for (const item of items) {
    if (item.offsite === 'uploaded' && remote.has(item.name)) continue;
    try {
      await client.put(item.name, join(config.backupDir, item.name));
      if ((await client.size(item.name)) !== item.size) throw new Error('size differs after upload');
      await patchSidecar(config.backupDir, item.name, { offsite: 'uploaded' });
      remote.add(item.name);
      result.uploaded += 1;
    } catch (error) {
      await patchSidecar(config.backupDir, item.name, { offsite: 'failed' });
      log(`Off-site upload of ${item.name} failed: ${error.message}`);
      result.failed += 1;
    }
  }
  // Only prune the remote copy when nothing failed, so an interrupted run never leaves less than before.
  if (result.failed === 0) {
    try {
      for (const old of selectExpired([...remote], config.keep)) await client.remove(old);
    } catch (error) {
      log(`Off-site retention failed: ${error.message}`);
    }
  }
  return result;
}

/**
 * Dumps the database, packs it with the stored files, encrypts, verifies the written file, applies retention and
 * copies off-site. `release` is a lock already taken by the caller. An off-site failure does not fail the backup.
 */
export async function createBackup(config, { release, log = console.log, client } = {}) {
  if (config.missing.length > 0) throw new BackupError('not_configured', { name: config.missing.join(', ') });
  const unlock = release ?? (await acquireLock(config.backupDir));
  const name = `rebar-${new Date().toISOString().replace(/[-:]|\.\d{3}/g, '')}.rbk`;
  const final = join(config.backupDir, name);
  const partial = `${final}.partial`;
  let work;
  const step = async (code, action) => {
    try { return await action(); } catch (error) { throw error instanceof BackupError ? error : new BackupError(code, {}, 500, error); }
  };
  try {
    work = await mkdtemp(join(tmpdir(), 'rebar-backup-'));
    const content = join(work, 'content');
    await mkdir(content);
    await step('dump_failed', () =>
      run('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', `--file=${join(content, 'db.dump')}`], pgEnv(config.databaseUrl)));
    // A missing storage folder fails the backup instead of silently saving no photos.
    await step('storage_missing', () => cp(config.storageDir, join(content, 'storage'), { recursive: true }));
    await step('write_failed', async () => {
      await writeFile(join(work, 'manifest.json'), JSON.stringify(await manifest(content)));
      await rename(join(work, 'manifest.json'), join(content, 'manifest.json'));
      const archive = join(work, 'backup.tar.gz');
      await run('tar', ['-czf', archive, '-C', content, '.']);
      await encryptFile(archive, partial, config.passphrase);
    });
    await rm(work, { recursive: true, force: true });
    const info = await step('verify_failed', () => inspectBackup(partial, config.passphrase));
    await rename(partial, final);
    await writeJson(sidecar(config.backupDir, name), { sha256: await fileSha(final), files: info.files, verifiedAt: new Date().toISOString() });
    const retention = await applyRetention(config.backupDir, config.keep, name);
    let offsite = { uploaded: 0, failed: 0 };
    if (config.offsiteEnabled) {
      try {
        offsite = await syncOffsite(config, client ?? (await offsiteClient(config.offsite)), log);
      } catch (error) {
        log(`Off-site copy failed: ${error.message}`);
        offsite = { uploaded: 0, failed: 1 };
      }
    }
    await writeStatus(config.backupDir, { at: new Date().toISOString(), ok: true, name, offsiteFailed: offsite.failed });
    return { name, path: final, removed: retention.removed, offsite };
  } catch (error) {
    log(`Backup failed: ${error.cause?.message ?? error.message}`);
    await writeStatus(config.backupDir, { at: new Date().toISOString(), ok: false, code: error.code ?? 'write_failed' }).catch(() => {});
    throw error;
  } finally {
    await rm(partial, { force: true });
    if (work) await rm(work, { recursive: true, force: true });
    await unlock();
  }
}

/** Checks one stored backup again and records the answer next to it. */
export async function verifyBackup(config, name, { release } = {}) {
  const unlock = release ?? (await acquireLock(config.backupDir));
  try {
    const path = join(config.backupDir, name);
    if (!BACKUP_NAME.test(name) || !(await stat(path).catch(() => null))) throw new BackupError('not_found', {}, 404);
    const meta = await readJson(sidecar(config.backupDir, name));
    try {
      if (meta?.sha256 && meta.sha256 !== (await fileSha(path))) throw new Error('The file changed after it was written');
      await inspectBackup(path, config.passphrase);
    } catch (error) {
      await patchSidecar(config.backupDir, name, { damaged: true, verifiedAt: new Date().toISOString() });
      throw new BackupError('verify_failed', {}, 422, error);
    }
    await patchSidecar(config.backupDir, name, { damaged: false, verifiedAt: new Date().toISOString() });
    return { name };
  } finally {
    await unlock();
  }
}
