import type { DispatchGuard, DispatchViolation } from '@/modules/inventory/server/dispatch-guard';
import { jsonb, rows, sql } from '@/modules/inventory/server/sql';
import { DISPATCHABLE_STATUSES, type BatchStatus } from '../lib/types';

/**
 * Registered in `dispatchGuards` (inventory/server/dispatch-guard.ts). Finished product leaves only from a batch that quality has
 * released: status `released` or `partially_dispatched`. Violation codes are translated as `batches.errors.<code>`:
 *   batch_not_released (params batchNo, status)   batch_required   batch_not_found   batch_item_mismatch
 */
export const batchReleaseGuard: DispatchGuard = {
  key: 'batch_release',
  async check(tx, lines) {
    if (lines.length === 0) return [];
    const items = await rows<{ id: string; type: string; batchTracked: boolean }>(tx, sql`
      SELECT id, type, batch_tracked AS "batchTracked" FROM items WHERE id IN (SELECT (jsonb_array_elements_text(${jsonb([...new Set(lines.map((l) => l.itemId))])}))::uuid)`);
    const finished = new Map(items.filter((i) => i.type === 'finished_product').map((i) => [i.id, i]));
    const batchIds = [...new Set(lines.filter((l) => finished.has(l.itemId) && l.batchId).map((l) => l.batchId!))];
    const batches = batchIds.length
      ? await rows<{ id: string; batchNo: string; status: BatchStatus; productItemId: string }>(tx, sql`
          SELECT id, batch_no AS "batchNo", status, product_item_id AS "productItemId" FROM production_batches WHERE id IN (SELECT (jsonb_array_elements_text(${jsonb(batchIds)}))::uuid)`)
      : [];
    const byId = new Map(batches.map((b) => [b.id, b]));
    const violations: DispatchViolation[] = [];
    const seen = new Set<string>();
    for (const line of lines) {
      const item = finished.get(line.itemId);
      if (!item) continue;
      const key = `${line.itemId}|${line.batchId ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const base = { guard: 'batch_release', itemId: line.itemId, batchId: line.batchId };
      if (!line.batchId) {
        if (item.batchTracked) violations.push({ ...base, code: 'batch_required', params: {} });
        continue;
      }
      const batch = byId.get(line.batchId);
      if (!batch) violations.push({ ...base, code: 'batch_not_found', params: {} });
      else if (batch.productItemId !== line.itemId) violations.push({ ...base, code: 'batch_item_mismatch', params: { batchNo: batch.batchNo } });
      else if (!DISPATCHABLE_STATUSES.includes(batch.status)) violations.push({ ...base, code: 'batch_not_released', params: { batchNo: batch.batchNo, status: batch.status } });
    }
    return violations;
  },
};
