import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Storage } from '@/adapters/storage/types';
import { partKey, type BlobSource } from '../blob';

/** Every stored file, whichever table records it. */
export const blobFiles = () => sql`(
  select 'files'::text as source, id, key, sha256, mime, size, created_at from files
  union all select 'evidence_images', id, storage_key, sha256, mime, size, created_at from evidence_images
  union all select 'generated_documents', id, storage_key, sha256, 'application/pdf', size, created_at from generated_documents)`;

export interface BlobRecord { key: string; sha256: string; mime: string }
const hashOf = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

export class BlobError extends Error {
  constructor(public code: 'hash_mismatch') { super(code); }
}

export async function haveParts(storage: Storage, source: BlobSource, id: string, record: BlobRecord, count: number) {
  if (await storage.exists(record.key)) return { stored: true, have: [] as number[] };
  const have: number[] = [];
  for (let i = 0; i < count; i++) if (await storage.exists(partKey(source, id, record.sha256, i))) have.push(i);
  return { stored: false, have };
}

/** Keeps one chunk; the file appears under its real key only when every part is there and the whole hash matches. */
export async function receiveChunk(storage: Storage, input: {
  source: BlobSource; id: string; record: BlobRecord; index: number; count: number; bytes: Uint8Array;
}): Promise<{ stored: boolean }> {
  const { source, id, record, index, count, bytes } = input;
  if (await storage.exists(record.key)) return { stored: true };
  const finish = async (body: Uint8Array) => {
    await storage.put({ key: record.key, body, contentType: record.mime, sha256: record.sha256 });
    return { stored: true };
  };
  if (count === 1) {
    if (hashOf(bytes) !== record.sha256) throw new BlobError('hash_mismatch');
    return finish(bytes);
  }
  const keys = Array.from({ length: count }, (_, i) => partKey(source, id, record.sha256, i));
  await storage.put({ key: keys[index]!, body: bytes, contentType: 'application/octet-stream' });
  for (const key of keys) if (!(await storage.exists(key))) return { stored: false };
  const parts: Uint8Array[] = [];
  for (const key of keys) parts.push(await storage.get(key));
  const body = new Uint8Array(Buffer.concat(parts));
  const drop = () => Promise.all(keys.map((key) => storage.delete(key).catch(() => undefined)));
  if (hashOf(body) !== record.sha256) {
    await drop();
    throw new BlobError('hash_mismatch');
  }
  const done = await finish(body);
  await drop();
  return done;
}
