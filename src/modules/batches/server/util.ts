import { sql } from '@/modules/inventory/server/sql';
import { BatchError } from '../lib/types';

export const iso = (d: Date) => d.toISOString();
/** LIKE pattern for "contains", with the wildcard characters of the text escaped. */
export const like = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;
export const clean = (value: string | null | undefined) => (value?.trim() ? value.trim() : null);

/** Columns of production_batches (alias `b`) in the shape of `BatchRow`. Dates that are calendar days come back as text. */
export const BATCH_COLS = sql.raw(`b.id, b.batch_no AS "batchNo", b.product_item_id AS "productItemId", b.status, b.heat_number AS "heatNumber",
  b.rolling_batch_ref AS "rollingBatchRef", b.shift_key AS "shiftKey", b.line, b.production_date::text AS "productionDate", b.planned_qty AS "plannedQty",
  b.produced_qty_base AS "producedQtyBase", b.pieces, b.custom_fields AS "customFields", b.notes, b.labels_printed AS "labelsPrinted",
  b.started_at AS "startedAt", b.completed_at AS "completedAt", b.created_by AS "createdBy", b.created_at AS "createdAt"`);

export const notFound = () => new BatchError('batch_not_found', {}, 404);

import { sha256Hex } from '@/lib/hash';
/** A repeatable uuid for line `index` of a request, so a replay finds the movements it posted the first time. */
export async function deriveMutationId(base: string, index: number): Promise<string> {
  const h = await sha256Hex(`${base}:${index}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
