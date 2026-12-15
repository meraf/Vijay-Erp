import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { deriveDispatchStatus } from '../lib/transitions';
import type { Actor, BatchStatus } from '../lib/types';
import { setBatchStatus, type StatusChange } from './status';

const SHIPPING_STATUSES: readonly BatchStatus[] = ['released', 'partially_dispatched', 'dispatched'];

/** Net quantity shipped from a batch (dispatches minus reversed dispatches), in the product's base unit. */
export async function shippedQuantity(tx: Executor, batchId: string): Promise<string> {
  const row = await one<{ shipped: string }>(tx, sql`
    SELECT (COALESCE(SUM(CASE WHEN m.kind = 'dispatch' THEN m.qty_base ELSE -m.qty_base END), 0))::text AS shipped
    FROM stock_movements m LEFT JOIN stock_movements o ON o.id = m.reversal_of
    WHERE m.batch_id = ${batchId}::uuid AND (m.kind = 'dispatch' OR (m.kind = 'reversal' AND o.kind = 'dispatch'))`);
  return row?.shipped ?? '0';
}

/**
 * After stock was shipped (or a dispatch reversed): moves each affected batch to `partially_dispatched`, `dispatched`
 * or back to `released`, from what has really been shipped and what is left in the batch's stock. Idempotent.
 */
export async function syncDispatchStatus(tx: Executor, batchIds: readonly string[], ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<StatusChange[]> {
  const changes: StatusChange[] = [];
  const unique = [...new Set(batchIds)].sort();
  if (unique.length === 0) return changes;
  const batches = await rows<{ id: string; status: BatchStatus; productItemId: string }>(tx, sql`
    SELECT id, status, product_item_id AS "productItemId" FROM production_batches
    WHERE id IN (SELECT (jsonb_array_elements_text(${jsonb(unique)}))::uuid) ORDER BY id FOR UPDATE`);
  for (const batch of batches) {
    if (!SHIPPING_STATUSES.includes(batch.status)) continue;
    const shipped = await shippedQuantity(tx, batch.id);
    const left = await one<{ qty: string }>(tx, sql`SELECT COALESCE(SUM(qty_base), 0)::text AS qty FROM stock_balances WHERE item_id = ${batch.productItemId}::uuid AND batch_key = ${batch.id}::uuid`);
    const target = deriveDispatchStatus(shipped, left?.qty ?? '0');
    if (target === batch.status) continue;
    changes.push(await setBatchStatus(tx, batch.id, target, { actor: ctx.actor, source: 'system', ref: 'dispatch', now: ctx.now }, ports));
  }
  return changes;
}
