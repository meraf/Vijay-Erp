import { newId } from '@/lib/ids';
import { loadItem, loadUnit } from '@/modules/inventory/server/context';
import { postStockMovement, reverseMovement } from '@/modules/inventory/server/ledger';
import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import type { StockWarning } from '@/modules/inventory/lib/types';
import { issueSchema, reverseSchema } from '../lib/schema';
import { toKg } from '../lib/maths';
import { BATCH_SOURCE, BatchError, CORRECTABLE_STATUSES, ISSUABLE_ITEM_TYPES, ISSUE_STATUSES, type Actor, type BatchStatus, type ConsumptionRow } from '../lib/types';
import { loadBatchSettings } from './settings';
import { setBatchStatus } from './status';
import { deriveMutationId, iso, notFound } from './util';

export interface IssueLineInput { itemId: string; quantity: string; unit?: string; lotPicks?: { lotId: string; quantity: string }[]; notes?: string | null }
export interface IssueInput {
  batchId: string;
  lines: IssueLineInput[];
  actor: Actor;
  /** The same id again returns what the first request recorded; per-line ids are derived from it. */
  clientMutationId?: string | null;
  occurredAt?: Date;
  now?: Date;
}
export interface IssueResult { consumptions: ConsumptionRow[]; warnings: StockWarning[]; replayed: boolean; batchStatus: BatchStatus }

const CONSUMPTION_COLS = sql.raw(`id, batch_id AS "batchId", lot_id AS "lotId", item_id AS "itemId", stock_movement_id AS "stockMovementId", qty_base AS "qtyBase", qty_kg AS "qtyKg",
  source_type AS "sourceType", source_id AS "sourceId", created_at AS "createdAt", reversed_at AS "reversedAt", reverse_reason AS "reverseReason"`);

/**
 * Issues material to a batch: one `issue_production` movement per lot through the stock ledger (FIFO, or the lots picked when the
 * settings allow it) and one `batch_consumptions` row per movement. Consumption is recorded where it happens, never estimated.
 * Stock that no lot covers (a negative balance allowed by the inventory policy) is refused, because it could not be traced.
 * A draft batch becomes `in_production` with its first issue.
 */
export async function issueToBatch(tx: Executor, raw: IssueInput, ports: LedgerPorts = sqlPorts): Promise<IssueResult> {
  const { actor, clientMutationId = null, occurredAt, now = new Date(), ...values } = raw;
  const parsed = issueSchema.safeParse(values);
  if (!parsed.success) throw new BatchError('invalid_input', { issues: parsed.error.issues.map((i) => i.path.join('.')) });
  const { batchId, lines } = parsed.data;

  const batch = await one<{ batchNo: string; status: BatchStatus }>(tx, sql`SELECT batch_no AS "batchNo", status FROM production_batches WHERE id = ${batchId}::uuid FOR UPDATE`);
  if (!batch) throw notFound();

  const ids = clientMutationId ? await Promise.all(lines.map((_, i) => deriveMutationId(clientMutationId, i))) : lines.map(() => null);
  if (ids[0]) {
    const seen = await one<{ n: string }>(tx, sql`SELECT count(*)::text AS n FROM stock_movements WHERE client_mutation_id = ${ids[0]}::uuid`);
    if (Number(seen?.n) > 0) {
      const done = await rows<ConsumptionRow>(tx, sql`
        SELECT ${CONSUMPTION_COLS} FROM batch_consumptions WHERE stock_movement_id IN (
          SELECT id FROM stock_movements WHERE group_id IN (SELECT group_id FROM stock_movements WHERE client_mutation_id IN (SELECT (jsonb_array_elements_text(${jsonb(ids)}))::uuid)))
        ORDER BY created_at, id`);
      return { consumptions: done, warnings: [], replayed: true, batchStatus: batch.status };
    }
  }
  if (!ISSUE_STATUSES.includes(batch.status)) throw new BatchError('batch_not_open', { status: batch.status }, 409);

  const settings = await loadBatchSettings(tx);
  const consumptions: ConsumptionRow[] = [];
  const warnings: StockWarning[] = [];
  // Fixed item order, so two operators issuing overlapping materials cannot deadlock.
  const ordered = lines.map((line, index) => ({ line, index })).sort((a, b) => (a.line.itemId < b.line.itemId ? -1 : a.line.itemId > b.line.itemId ? 1 : a.index - b.index));
  for (const { line, index } of ordered) {
    const item = await loadItem(tx, line.itemId);
    if (!(ISSUABLE_ITEM_TYPES as readonly string[]).includes(item.type)) throw new BatchError('item_not_issuable', { itemId: item.id, type: item.type });
    if (line.lotPicks?.length && !settings.allowManualLots) throw new BatchError('manual_lots_disabled');
    const result = await postStockMovement(tx, {
      kind: 'issue_production', itemId: line.itemId, quantity: line.quantity, unit: line.unit, lotPicks: line.lotPicks,
      sourceType: BATCH_SOURCE, sourceId: batchId, notes: line.notes ?? null, actor, occurredAt, clientMutationId: ids[index], now,
    }, ports);
    warnings.push(...result.warnings);
    const base = await loadUnit(tx, item.baseUnit);
    const factor = base.dimension === 'mass' ? base.factor : null;
    for (const movement of result.movements) {
      if (!movement.lotId) throw new BatchError('stock_not_traceable', { itemId: item.id }, 409);
      const lot = await one<{ sourceType: string | null; sourceId: string | null }>(tx, sql`SELECT source_type AS "sourceType", source_id AS "sourceId" FROM stock_lots WHERE id = ${movement.lotId}::uuid`);
      const id = newId();
      await tx.execute(sql`
        INSERT INTO batch_consumptions (id, batch_id, lot_id, item_id, stock_movement_id, qty_base, qty_kg, source_type, source_id, created_by, created_at)
        VALUES (${id}::uuid, ${batchId}::uuid, ${movement.lotId}::uuid, ${item.id}::uuid, ${movement.id}::uuid, ${movement.qtyBase}::numeric, ${toKg(movement.qtyBase, factor)}::numeric,
          ${lot?.sourceType ?? null}, ${lot?.sourceId ?? null}, ${actor.userId}::uuid, ${iso(now)}::timestamptz)`);
      const stored = await one<ConsumptionRow>(tx, sql`SELECT ${CONSUMPTION_COLS} FROM batch_consumptions WHERE id = ${id}::uuid`);
      consumptions.push(stored!);
    }
  }
  let status = batch.status;
  if (status === 'draft') {
    await setBatchStatus(tx, batchId, 'in_production', { actor, now }, ports);
    status = 'in_production';
  }
  await ports.writeAudit(tx, {
    action: 'batches.issue', entityType: 'production_batch', entityId: batchId,
    summary: { batchNo: batch.batchNo, consumptions: consumptions.map((c) => ({ itemId: c.itemId, lotId: c.lotId, qtyBase: c.qtyBase })) }, actor, at: now, clientMutationId,
  });
  return { consumptions, warnings, replayed: false, batchStatus: status };
}

/** Takes an issue back: reverses its stock movement (the material returns to its lot) and marks the consumption reversed. Only while nothing has been shipped. */
export async function reverseConsumption(tx: Executor, consumptionId: string, reason: string, ctx: { actor: Actor; clientMutationId?: string | null; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<ConsumptionRow> {
  const { actor, clientMutationId = null, now = new Date() } = ctx;
  const why = reverseSchema.safeParse({ reason });
  if (!why.success) throw new BatchError('reversal_reason_required');
  const link = await one<{ batchId: string }>(tx, sql`SELECT batch_id AS "batchId" FROM batch_consumptions WHERE id = ${consumptionId}::uuid`);
  if (!link) throw new BatchError('consumption_not_found', {}, 404);
  const batch = await one<{ batchNo: string; status: BatchStatus }>(tx, sql`SELECT batch_no AS "batchNo", status FROM production_batches WHERE id = ${link.batchId}::uuid FOR UPDATE`);
  const row = await one<ConsumptionRow>(tx, sql`SELECT ${CONSUMPTION_COLS} FROM batch_consumptions WHERE id = ${consumptionId}::uuid FOR UPDATE`);
  if (!batch || !row) throw notFound();
  if (row.reversedAt) {
    if (clientMutationId) return row;
    throw new BatchError('already_reversed', {}, 409);
  }
  if (!CORRECTABLE_STATUSES.includes(batch.status)) throw new BatchError('batch_not_correctable', { status: batch.status }, 409);

  const reversal = await reverseMovement(tx, row.stockMovementId, why.data.reason, { actor, clientMutationId, now }, ports);
  await tx.execute(sql`
    UPDATE batch_consumptions SET reversed_at = ${iso(now)}::timestamptz, reversal_movement_id = ${reversal.id}::uuid, reverse_reason = ${why.data.reason}, reversed_by = ${actor.userId}::uuid
    WHERE id = ${consumptionId}::uuid`);
  await ports.writeAudit(tx, {
    action: 'batches.issue.reverse', entityType: 'production_batch', entityId: link.batchId,
    summary: { batchNo: batch.batchNo, consumptionId, itemId: row.itemId, qtyBase: row.qtyBase }, reason: why.data.reason, actor, at: now, clientMutationId,
  });
  return (await one<ConsumptionRow>(tx, sql`SELECT ${CONSUMPTION_COLS} FROM batch_consumptions WHERE id = ${consumptionId}::uuid`))!;
}
