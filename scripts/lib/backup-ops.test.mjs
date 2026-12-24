import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { acquireLock, applyRetention, backupConfig, listBackups, syncOffsite } from './backup-ops.mjs';

let dir;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'ops-test-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

const name = (day) => `rebar-202601${String(day).padStart(2, '0')}T020000Z.rbk`;
const add = async (day, meta) => {
  await writeFile(join(dir, name(day)), 'x'.repeat(day));
  if (meta) await writeFile(join(dir, `${name(day)}.json`), JSON.stringify(meta));
};
const keep = { daily: 2, weekly: 0, monthly: 0 };

describe('backupConfig', () => {
  const env = { DATABASE_URL: 'postgres://a:b@h/d', BACKUP_PASSPHRASE: 'a'.repeat(20), BACKUP_KEEP_DAILY: '9' };
  it('prefers saved settings, then the environment, then defaults', () => {
    const config = backupConfig(env, { 'backup.keepWeekly': 2 });
    expect(config.keep).toEqual({ daily: 9, weekly: 2, monthly: 12 });
    expect(backupConfig(env, { 'backup.keepDaily': 3 }).keep.daily).toBe(3);
    expect(backupConfig(env, { 'backup.keepDaily': 0 }).keep.daily).toBe(9);
  });
  it('lists what is missing', () => {
    expect(backupConfig({ STORAGE_DRIVER: 's3', BACKUP_PASSPHRASE: 'short' }).missing).toEqual(['DATABASE_URL', 'BACKUP_PASSPHRASE', 'STORAGE_DRIVER=local']);
  });
  it('enables the off-site copy only with a bucket and when not switched off', () => {
    expect(backupConfig(env).offsiteEnabled).toBe(false);
    expect(backupConfig({ ...env, BACKUP_S3_BUCKET: 'b' }).offsiteEnabled).toBe(true);
    expect(backupConfig({ ...env, BACKUP_S3_BUCKET: 'b' }, { 'backup.offsiteEnabled': false }).offsiteEnabled).toBe(false);
  });
});

describe('retention', () => {
  it('removes expired files with their sidecars and never counts damaged ones', async () => {
    await add(1, {}); await add(2, {}); await add(3, {}); await add(4, { damaged: true });
    const result = await applyRetention(dir, keep, name(3));
    expect(result.removed).toEqual([name(1)]);
    expect((await readdir(dir)).filter((f) => f.startsWith(name(1).slice(0, 14)))).toEqual([]);
    expect((await listBackups(dir)).map((b) => b.name)).toEqual([name(4), name(3), name(2)]);
  });
});

describe('lock', () => {
  it('refuses a second holder and takes over a stale lock', async () => {
    const release = await acquireLock(dir);
    await expect(acquireLock(dir)).rejects.toMatchObject({ code: 'busy', status: 409 });
    const old = new Date(Date.now() - 3_600_000);
    await utimes(join(dir, '.lock'), old, old);
    await (await acquireLock(dir))();
    await release();
  });
});

describe('off-site copy', () => {
  const remote = (files = new Map(), fail = false) => ({
    files,
    list: async () => { if (fail) throw new Error('offline'); return [...files.keys()]; },
    put: async (n) => { files.set(n, Number(n.slice(12, 14))); },
    size: async (n) => files.get(n),
    remove: async (n) => { files.delete(n); },
  });
  it('uploads what is missing and prunes the remote side', async () => {
    await add(2, {}); await add(3, {});
    const client = remote(new Map([[name(1), 1]]));
    expect(await syncOffsite({ backupDir: dir, keep }, client, () => {})).toEqual({ uploaded: 2, failed: 0 });
    expect([...client.files.keys()].sort()).toEqual([name(2), name(3)]);
    expect((await listBackups(dir)).every((b) => b.offsite === 'uploaded')).toBe(true);
  });
  it('marks backups for a later retry when the store is unreachable', async () => {
    await add(2, {});
    expect(await syncOffsite({ backupDir: dir, keep }, remote(new Map(), true), () => {})).toEqual({ uploaded: 0, failed: 1 });
    expect((await listBackups(dir))[0].offsite).toBe('failed');
  });
});
