import { join } from 'node:path';
import { serverEnv } from '@/config/env';
import type { Tx } from '@/db/client';
import { MAINTENANCE_KEY, maintenanceOn } from '@/lib/api/maintenance';
import { writeAudit } from '@/modules/audit/server';
import { jsonb, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import {
  BACKUP_NAME, BackupError, SETTING_KEYS, acquireLock, backupConfig, createBackup, isRunning, listBackups, readStatus, verifyBackup,
  type BackupConfig,
} from '../../../../scripts/lib/backup-ops.mjs';

export interface BackupActor { userId: string | null; label: string }
export interface AuditContext { actor: BackupActor; now: Date; ip?: string | null; mutationId?: string | null }

/** Backups run only on the plant server; on Vercel the database provider owns them. */
export const isServerBuild = () => serverEnv().BUILD_TARGET === 'server';

async function config(tx: Executor): Promise<BackupConfig> {
  const found = await rows<{ key: string; value: unknown }>(tx, sql`
    SELECT key, value FROM app_settings
    WHERE scope = 'global' AND key IN (SELECT jsonb_array_elements_text(${jsonb(Object.values(SETTING_KEYS))}))`);
  return backupConfig(process.env, Object.fromEntries(found.map((r) => [r.key, r.value])));
}

async function requireServer(tx: Executor): Promise<BackupConfig> {
  if (!isServerBuild()) throw new BackupError('server_only', {}, 409);
  const value = await config(tx);
  if (value.missing.length > 0) throw new BackupError('not_configured', { name: value.missing.join(', ') });
  return value;
}

export async function overview(tx: Executor) {
  const maintenance = await maintenanceOn(tx);
  if (!isServerBuild()) return { mode: 'hosted' as const, maintenance };
  const c = await config(tx);
  const [items, running, lastRun] = await Promise.all([listBackups(c.backupDir), isRunning(c.backupDir), readStatus(c.backupDir)]);
  return { mode: 'server' as const, maintenance, missing: c.missing, keep: c.keep, offsite: c.offsiteEnabled, running, lastRun, items };
}

const audit = (tx: Executor, ctx: AuditContext, action: string, entityType: string, entityId: string, after?: Record<string, unknown>) =>
  writeAudit(tx, { at: ctx.now, actor: ctx.actor, action, entityType, entityId, after, ip: ctx.ip, clientMutationId: ctx.mutationId });

/** Answers at once; the work carries on in the server process and its result appears in the list. */
export async function startBackup(tx: Executor, ctx: AuditContext) {
  const c = await requireServer(tx);
  const release = await acquireLock(c.backupDir);
  try {
    await audit(tx, ctx, 'backup.start', 'backup', 'manual');
  } catch (error) {
    await release();
    throw error;
  }
  void createBackup(c, { release }).catch(() => undefined);
  return { started: true };
}

export async function startVerify(tx: Executor, name: string, ctx: AuditContext) {
  const c = await requireServer(tx);
  if (!(await listBackups(c.backupDir)).some((b) => b.name === name)) throw new BackupError('not_found', {}, 404);
  const release = await acquireLock(c.backupDir);
  try {
    await audit(tx, ctx, 'backup.verify', 'backup', name);
  } catch (error) {
    await release();
    throw error;
  }
  // A failed check marks the file as damaged, which the list shows.
  void verifyBackup(c, name, { release }).catch((error: Error) => console.error(`backup verification failed: ${name}: ${error.message}`));
  return { started: true };
}

/** Path of a backup for download. The strict name pattern rules out path traversal. */
export async function downloadPath(tx: Executor, name: string, ctx: AuditContext) {
  const c = await requireServer(tx);
  const found = BACKUP_NAME.test(name) ? (await listBackups(c.backupDir)).find((b) => b.name === name) : undefined;
  if (!found) throw new BackupError('not_found', {}, 404);
  await audit(tx, ctx, 'backup.download', 'backup', name);
  return { path: join(c.backupDir, found.name), size: found.size };
}

export async function setMaintenance(tx: Tx, on: boolean, ctx: AuditContext) {
  const exec = tx as unknown as Executor;
  await exec.execute(sql`
    INSERT INTO app_settings (key, value, updated_by, updated_at)
    VALUES (${MAINTENANCE_KEY}, ${jsonb(on)}, ${ctx.actor.userId}::uuid, ${ctx.now.toISOString()}::timestamptz)
    ON CONFLICT (key, scope, scope_id) DO UPDATE
    SET value = excluded.value, version = app_settings.version + 1, updated_by = excluded.updated_by, updated_at = excluded.updated_at`);
  await audit(exec, ctx, on ? 'system.maintenance_on' : 'system.maintenance_off', 'system', 'maintenance', { on });
  return { on };
}
