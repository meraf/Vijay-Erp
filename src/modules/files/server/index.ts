import { AppError } from '@/lib/api/errors';
import { sha256Hex } from '@/lib/hash';
import { newId } from '@/lib/ids';
import { storageKey } from '@/adapters/storage/key';
import type { Storage } from '@/adapters/storage/types';
import { writeAudit } from '@/modules/audit/server';
import { one, sql, type Executor } from '@/modules/inventory/server/sql';
import { checkUpload, extensionFor, FILE_PURPOSES, isPurpose, type FilePurpose } from '../lib/purposes';

export interface FileCtx { actor: { userId: string | null; label: string; can?: (permission: string) => boolean }; now?: Date; ip?: string | null; mutationId?: string | null }
export interface FileRecord { id: string; key: string; sha256: string; size: number; mime: string; purpose: FilePurpose; createdAt: string }

interface Row { id: string; key: string; sha256: string; size: string | number; mime: string; purpose: string; created_at: string }
const toRecord = (r: Row): FileRecord => ({ id: r.id, key: r.key, sha256: r.sha256, size: Number(r.size), mime: r.mime, purpose: r.purpose as FilePurpose, createdAt: r.created_at });
const COLUMNS = sql`id, key, sha256, size, mime, purpose, created_at::text AS created_at`;

const need = (ctx: FileCtx, permission: string) => {
  if (!(ctx.actor.can?.(permission) ?? false)) throw new AppError('forbidden', { permission }, 403);
};

export async function findFileByKey(tx: Executor, key: string): Promise<FileRecord | null> {
  const row = await one<Row>(tx, sql`SELECT ${COLUMNS} FROM files WHERE key = ${key}`);
  return row ? toRecord(row) : null;
}

/** The permission a user needs to download this file; unknown purposes need nothing a normal user has, so they stay closed. */
export const readPermission = (purpose: string): string => (isPurpose(purpose) ? FILE_PURPOSES[purpose].read : 'files.unknown_purpose');

/**
 * Stores one upload: re-checks purpose, size, type and real content, recomputes the SHA-256 on the server (a client
 * hash that differs is refused), writes the object and the `files` row, audits. The same bytes for the same purpose
 * return the existing row, so a retried upload never creates a second copy.
 */
export async function storeFile(
  tx: Executor, storage: Storage,
  input: { purpose: string; mime: string; body: Uint8Array; sha256?: string | null },
  ctx: FileCtx,
): Promise<FileRecord & { duplicate: boolean }> {
  const problem = checkUpload(input.purpose, input.mime, input.body);
  if (problem) throw new AppError(problem.problem, problem.params, problem.problem === 'file_too_large' ? 413 : problem.problem === 'unknown_purpose' ? 422 : 415);
  const purpose = input.purpose as FilePurpose;
  need(ctx, FILE_PURPOSES[purpose].write);
  const sha256 = await sha256Hex(input.body);
  if (input.sha256 && input.sha256.toLowerCase() !== sha256) throw new AppError('checksum_mismatch', {}, 422);

  const existing = await one<Row>(tx, sql`SELECT ${COLUMNS} FROM files WHERE sha256 = ${sha256} AND purpose = ${purpose} ORDER BY created_at LIMIT 1`);
  if (existing && (await storage.exists(existing.key))) return { ...toRecord(existing), duplicate: true };

  const now = ctx.now ?? new Date();
  const key = storageKey(purpose, extensionFor(input.mime)!, now);
  await storage.put({ key, body: input.body, contentType: input.mime, sha256 });
  try {
    const id = newId();
    const row = await one<Row>(tx, sql`
      INSERT INTO files (id, key, sha256, size, mime, purpose, uploaded_by, created_at)
      VALUES (${id}::uuid, ${key}, ${sha256}, ${input.body.byteLength}, ${input.mime}, ${purpose}, ${ctx.actor.userId}::uuid, ${now.toISOString()}::timestamptz)
      RETURNING ${COLUMNS}`);
    await writeAudit(tx, {
      action: 'file.upload', entityType: 'files', entityId: id, summary: { purpose, mime: input.mime, size: input.body.byteLength, key },
      actor: { userId: ctx.actor.userId, label: ctx.actor.label }, at: now, clientMutationId: ctx.mutationId ?? null, ip: ctx.ip ?? null,
    });
    return { ...toRecord(row!), duplicate: false };
  } catch (error) {
    await storage.delete(key).catch(() => undefined);
    throw error;
  }
}

/** Deletes a file nothing refers to. A foreign key from any table (for example an attendance photo) keeps it: 409 `file_in_use`. */
export async function deleteFile(tx: Executor, storage: Storage, key: string, ctx: FileCtx): Promise<{ deleted: true }> {
  const record = await findFileByKey(tx, key);
  if (!record) throw new AppError('file_not_found', {}, 404);
  need(ctx, FILE_PURPOSES[record.purpose]?.write ?? 'files.unknown_purpose');
  const now = ctx.now ?? new Date();
  try {
    await tx.execute(sql`DELETE FROM files WHERE id = ${record.id}::uuid`);
  } catch (error) {
    const code = (error as { code?: string; cause?: { code?: string } }).code ?? (error as { cause?: { code?: string } }).cause?.code;
    if (code === '23503') throw new AppError('file_in_use', {}, 409);
    throw error;
  }
  await writeAudit(tx, {
    action: 'file.delete', entityType: 'files', entityId: record.id, summary: { purpose: record.purpose, key: record.key, size: record.size },
    actor: { userId: ctx.actor.userId, label: ctx.actor.label }, at: now, clientMutationId: ctx.mutationId ?? null, ip: ctx.ip ?? null,
  });
  await storage.delete(record.key);
  return { deleted: true };
}
