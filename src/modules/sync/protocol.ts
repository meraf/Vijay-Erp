import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export interface Change { seq: string; table: string; rowId: string; op: 'upsert' | 'delete'; row: Record<string, unknown> }
export interface Batch { siteId: string; batchId: string; fromSeq: string; toSeq: string; schemaVersion: string; checksum: string; signature: string; rows: Change[] }

export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}
const digest = (rows: Change[]) => createHash('sha256').update(canonical(rows)).digest('hex');
const mac = (b: Omit<Batch, 'signature' | 'rows'>, token: string) =>
  createHmac('sha256', token).update(canonical([b.siteId, b.batchId, b.fromSeq, b.toSeq, b.schemaVersion, b.checksum])).digest('hex');

export function sealBatch(siteId: string, schemaVersion: string, rows: Change[], token: string): Batch {
  const first = rows[0], last = rows[rows.length - 1];
  if (!first || !last) throw new Error('sync_empty_batch');
  const checksum = digest(rows);
  const head = { siteId, batchId: checksum, fromSeq: first.seq, toSeq: last.seq, schemaVersion, checksum };
  return { ...head, signature: mac(head, token), rows };
}
export function verifyBatch(batch: Batch, token: string): boolean {
  const expected = Buffer.from(mac(batch, token));
  const given = Buffer.from(batch.signature);
  return given.length === expected.length && timingSafeEqual(given, expected) && digest(batch.rows) === batch.checksum;
}
