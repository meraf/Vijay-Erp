import { db } from '@/db/client';
import { rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { localizedName, type Names } from '@/modules/masterdata/lib/names';
import { parseLabelCode } from '../lib/label';
import type { BatchStatus } from '../lib/types';
import { like } from './util';

export interface BatchSearchHit { kind: 'batch' | 'bundle'; id: string; batchId: string; number: string; status: BatchStatus; product: string; href: string }

/**
 * Global search provider data: batch numbers, heat numbers and bundle numbers. Also understands scanned label codes.
 * `href` points at the batch page (Chapter 7 screens), `/batches/<id>`; the search UI shows a hit only if that route exists.
 */
export async function searchBatches(query: string, opts: { locale: string; limit?: number; tx?: Executor }): Promise<BatchSearchHit[]> {
  const text = parseLabelCode(query)?.no ?? query.trim();
  if (text.length < 2) return [];
  const executor = opts.tx ?? (db as unknown as Executor);
  const limit = Math.min(Math.max(opts.limit ?? 8, 1), 25);
  const pattern = like(text);
  const batches = await rows<{ id: string; batchNo: string; status: BatchStatus; code: string; names: Names }>(executor, sql`
    SELECT b.id, b.batch_no AS "batchNo", b.status, i.code::text AS code, i.names FROM production_batches b JOIN items i ON i.id = b.product_item_id
    WHERE b.batch_no ILIKE ${pattern} OR b.heat_number ILIKE ${pattern} ORDER BY b.created_at DESC LIMIT ${limit}`);
  const bundles = await rows<{ id: string; bundleNo: string; batchId: string; status: BatchStatus; code: string; names: Names }>(executor, sql`
    SELECT d.id, d.bundle_no AS "bundleNo", b.id AS "batchId", b.status, i.code::text AS code, i.names
    FROM batch_bundles d JOIN production_batches b ON b.id = d.batch_id JOIN items i ON i.id = b.product_item_id
    WHERE d.voided_at IS NULL AND d.bundle_no ILIKE ${pattern} ORDER BY d.created_at DESC LIMIT ${limit}`);
  const name = (r: { code: string; names: Names }) => localizedName(r, opts.locale) || r.code;
  return [
    ...batches.map((r): BatchSearchHit => ({ kind: 'batch', id: r.id, batchId: r.id, number: r.batchNo, status: r.status, product: name(r), href: `/batches/${r.id}` })),
    ...bundles.map((r): BatchSearchHit => ({ kind: 'bundle', id: r.id, batchId: r.batchId, number: r.bundleNo, status: r.status, product: name(r), href: `/batches/${r.batchId}` })),
  ].slice(0, limit);
}
