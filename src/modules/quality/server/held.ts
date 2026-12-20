import { rows, sql, type Executor } from '@/modules/inventory/server/sql';

export interface HeldBatchRow {
  id: string; batchNo: string; productItemId: string; productCode: string; productNames: Record<string, string>; heatNumber: string | null;
  since: string; reason: string | null; ageHours: number;
  inspectionId: string | null; inspectionNumber: string | null; inspectionStatus: string | null; overall: string | null;
}

/**
 * Batches on hold with the time they have been held, the reason of the move into hold and their newest inspection.
 * A batch whose newest inspection is submitted and failed is waiting for a quality decision (`/quality/approvals/<id>`).
 */
export async function listHeldBatches(tx: Executor, f: { limit?: number } = {}): Promise<{ items: HeldBatchRow[]; total: number }> {
  const limit = Math.min(Math.max(f.limit ?? 100, 1), 200);
  const items = await rows<HeldBatchRow>(tx, sql`
    SELECT b.id, b.batch_no AS "batchNo", b.product_item_id AS "productItemId", i.code::text AS "productCode", i.names AS "productNames", b.heat_number AS "heatNumber",
      h.at::text AS since, h.reason, GREATEST(0, floor(extract(epoch FROM (now() - h.at)) / 3600))::int AS "ageHours",
      q.id AS "inspectionId", q.number AS "inspectionNumber", q.status AS "inspectionStatus", q.overall
    FROM production_batches b
    JOIN items i ON i.id = b.product_item_id
    CROSS JOIN LATERAL (
      SELECT COALESCE(max(e.at), b.updated_at) AS at, (array_agg(e.reason ORDER BY e.at DESC))[1] AS reason
      FROM batch_status_events e WHERE e.batch_id = b.id AND e.to_status = 'on_hold') h
    LEFT JOIN LATERAL (SELECT x.id, x.number, x.status, x.overall FROM qc_inspections x WHERE x.batch_id = b.id ORDER BY x.created_at DESC, x.id DESC LIMIT 1) q ON true
    WHERE b.status = 'on_hold' ORDER BY h.at ASC LIMIT ${limit}`);
  return { items, total: items.length };
}
