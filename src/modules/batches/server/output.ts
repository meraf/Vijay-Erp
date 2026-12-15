import { serverEnv } from '@/config/env';
import { cmp } from '@/lib/decimal';
import { newId } from '@/lib/ids';
import { loadUnit } from '@/modules/inventory/server/context';
import { postStockMovement, reverseMovement } from '@/modules/inventory/server/ledger';
import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import type { StockWarning } from '@/modules/inventory/lib/types';
import { planBundles, toKg, type BundlePlan } from '../lib/maths';
import { outputSchema, reverseSchema } from '../lib/schema';
import { plantDate, resolveShift } from '../lib/shifts';
import { BATCH_SOURCE, BatchError, CORRECTABLE_STATUSES, OUTPUT_STATUSES, type Actor, type BatchStatus, type BundleRow, type OutputRow } from '../lib/types';
import { listBundles } from './batches';
import { loadBatchSettings } from './settings';
import { setBatchStatus } from './status';
import { deriveMutationId, iso, notFound } from './util';

export interface OutputInput {
  batchId: string;
  /** Weight of finished product, in `unit` (a mass unit, kg by default). */
  quantity: string;
  unit?: string;
  pieces: number;
  /** Omit to record the output without bundles. */
  bundles?: BundlePlan;
  /** true (default): the batch moves to `awaiting_qc`. false: more output can follow. */
  completeBatch?: boolean;
  notes?: string | null;
  actor: Actor;
  clientMutationId?: string | null;
  occurredAt?: Date;
  now?: Date;
  timeZone?: string;
}
export interface OutputResult { output: OutputRow; bundles: BundleRow[]; movementNumber: string; warnings: StockWarning[]; batchStatus: BatchStatus; replayed: boolean }

const OUTPUT_COLS = sql.raw(`id, batch_id AS "batchId", stock_movement_id AS "stockMovementId", qty_base AS "qtyBase", weight_kg AS "weightKg", pieces, output_date::text AS "outputDate",
  shift_key AS "shiftKey", notes, recorded_at AS "recordedAt", reversed_at AS "reversedAt", reverse_reason AS "reverseReason"`);

/** Totals of a batch always come from its live (not reversed) outputs, so a correction can never leave them out of step. */
async function refreshTotals(tx: Executor, batchId: string) {
  await tx.execute(sql`
    UPDATE production_batches b SET
      produced_qty_base = COALESCE((SELECT SUM(o.qty_base) FROM batch_outputs o WHERE o.batch_id = b.id AND o.reversed_at IS NULL), 0),
      pieces = COALESCE((SELECT SUM(o.pieces) FROM batch_outputs o WHERE o.batch_id = b.id AND o.reversed_at IS NULL), 0)::int
    WHERE b.id = ${batchId}::uuid`);
}

/**
 * Records finished product against a batch: one `production_output` movement under the batch (so the stock is held per batch),
 * the output record, its auto-numbered bundles (their weights and pieces add up exactly to the output), and the move to `awaiting_qc`.
 * A mistake is corrected with `reverseOutput`, never by editing.
 */
export async function recordOutput(tx: Executor, raw: OutputInput, ports: LedgerPorts = sqlPorts): Promise<OutputResult> {
  const { actor, clientMutationId = null, occurredAt, now = new Date(), timeZone = serverEnv().DEFAULT_TIMEZONE, ...values } = raw;
  const parsed = outputSchema.safeParse(values);
  if (!parsed.success) throw new BatchError('invalid_input', { issues: parsed.error.issues.map((i) => i.path.join('.')) });
  const input = parsed.data;

  if (clientMutationId) {
    const seen = await one<{ id: string; batchId: string }>(tx, sql`SELECT id, batch_id AS "batchId" FROM batch_outputs WHERE client_mutation_id = ${clientMutationId}::uuid`);
    if (seen) {
      const output = (await one<OutputRow>(tx, sql`SELECT ${OUTPUT_COLS} FROM batch_outputs WHERE id = ${seen.id}::uuid`))!;
      const movement = await one<{ number: string }>(tx, sql`SELECT number FROM stock_movements WHERE id = ${output.stockMovementId}::uuid`);
      const status = await one<{ status: BatchStatus }>(tx, sql`SELECT status FROM production_batches WHERE id = ${seen.batchId}::uuid`);
      const bundles = await rows<BundleRow>(tx, sql`
        SELECT id, bundle_no AS "bundleNo", batch_id AS "batchId", output_id AS "outputId", pieces, weight_kg AS "weightKg", length_m AS "lengthM", label_printed_count AS "labelPrintedCount", voided_at AS "voidedAt", created_at AS "createdAt"
        FROM batch_bundles WHERE output_id = ${seen.id}::uuid ORDER BY bundle_no`);
      return { output, bundles, movementNumber: movement?.number ?? '', warnings: [], batchStatus: status!.status, replayed: true };
    }
  }
  const batch = await one<{ batchNo: string; status: BatchStatus; productItemId: string; shiftKey: string | null; productionDate: string; standardLengthM: string | null }>(tx, sql`
    SELECT b.batch_no AS "batchNo", b.status, b.product_item_id AS "productItemId", b.shift_key AS "shiftKey", b.production_date::text AS "productionDate", i.standard_length_m AS "standardLengthM"
    FROM production_batches b JOIN items i ON i.id = b.product_item_id WHERE b.id = ${input.batchId}::uuid FOR UPDATE OF b`);
  if (!batch) throw notFound();
  if (!OUTPUT_STATUSES.includes(batch.status)) throw new BatchError('batch_not_open', { status: batch.status }, 409);

  const unit = await loadUnit(tx, input.unit).catch(() => null);
  if (!unit || unit.dimension !== 'mass' || !unit.factor) throw new BatchError('output_unit_invalid', { unit: input.unit });
  const weightKg = toKg(input.quantity, unit.factor)!;

  const settings = await loadBatchSettings(tx);
  if (settings.requireConsumptionBeforeOutput) {
    const used = await one<{ n: string }>(tx, sql`SELECT count(*)::text AS n FROM batch_consumptions WHERE batch_id = ${input.batchId}::uuid AND reversed_at IS NULL`);
    if (Number(used?.n) === 0) throw new BatchError('no_consumption', {}, 409);
  }
  const bundleSpecs = input.bundles ? planBundles(input.bundles as BundlePlan, { pieces: input.pieces, weightKg }, batch.standardLengthM) : [];

  const when = occurredAt ?? now;
  const shift = resolveShift(settings.shifts, when, timeZone);
  const outputDate = shift?.businessDate ?? plantDate(when, timeZone);
  const shiftKey = shift?.key ?? batch.shiftKey;

  const movementId = clientMutationId ? await deriveMutationId(clientMutationId, 0) : null;
  const posted = await postStockMovement(tx, {
    kind: 'production_output', itemId: batch.productItemId, quantity: input.quantity, unit: input.unit, batchId: input.batchId,
    sourceType: BATCH_SOURCE, sourceId: input.batchId, notes: input.notes, actor, occurredAt, clientMutationId: movementId, now,
  }, ports);
  const movement = posted.movements[0]!;

  const outputId = newId();
  await tx.execute(sql`
    INSERT INTO batch_outputs (id, batch_id, stock_movement_id, qty_base, weight_kg, pieces, output_date, shift_key, notes, recorded_by, recorded_at, client_mutation_id)
    VALUES (${outputId}::uuid, ${input.batchId}::uuid, ${movement.id}::uuid, ${movement.qtyBase}::numeric, ${weightKg}::numeric, ${input.pieces}, ${outputDate}::date, ${shiftKey},
      ${input.notes ?? null}, ${actor.userId}::uuid, ${iso(now)}::timestamptz, ${clientMutationId}::uuid)`);
  for (const spec of bundleSpecs) {
    const bundleNo = await ports.allocateNumber(tx, 'bundle', now);
    await tx.execute(sql`
      INSERT INTO batch_bundles (id, bundle_no, batch_id, output_id, pieces, weight_kg, length_m, created_by, created_at)
      VALUES (${newId()}::uuid, ${bundleNo}, ${input.batchId}::uuid, ${outputId}::uuid, ${spec.pieces}, ${spec.weightKg}::numeric, ${spec.lengthM}::numeric, ${actor.userId}::uuid, ${iso(now)}::timestamptz)`);
  }
  await refreshTotals(tx, input.batchId);
  let status = batch.status;
  if (input.completeBatch) {
    await setBatchStatus(tx, input.batchId, 'awaiting_qc', { actor, now }, ports);
    status = 'awaiting_qc';
  }
  await ports.writeAudit(tx, {
    action: 'batches.output.record', entityType: 'production_batch', entityId: input.batchId,
    summary: { batchNo: batch.batchNo, outputId, movement: movement.number, weightKg, pieces: input.pieces, bundles: bundleSpecs.length, completed: input.completeBatch }, actor, at: now, clientMutationId,
  });
  const output = (await one<OutputRow>(tx, sql`SELECT ${OUTPUT_COLS} FROM batch_outputs WHERE id = ${outputId}::uuid`))!;
  return { output, bundles: await listBundles(input.batchId, { tx, includeVoided: false }).then((all) => all.filter((b) => b.outputId === outputId)), movementNumber: movement.number, warnings: posted.warnings, batchStatus: status, replayed: false };
}

/**
 * Takes a recorded output back with a reason: reverses the stock movement, voids the bundles of that output and recomputes the batch totals.
 * Refused once stock of the batch may have been shipped, or when part of it has already been used (the ledger decides).
 */
export async function reverseOutput(tx: Executor, outputId: string, reason: string, ctx: { actor: Actor; clientMutationId?: string | null; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<OutputRow> {
  const { actor, clientMutationId = null, now = new Date() } = ctx;
  const why = reverseSchema.safeParse({ reason });
  if (!why.success) throw new BatchError('reversal_reason_required');
  const link = await one<{ batchId: string }>(tx, sql`SELECT batch_id AS "batchId" FROM batch_outputs WHERE id = ${outputId}::uuid`);
  if (!link) throw new BatchError('output_not_found', {}, 404);
  const batch = await one<{ batchNo: string; status: BatchStatus }>(tx, sql`SELECT batch_no AS "batchNo", status FROM production_batches WHERE id = ${link.batchId}::uuid FOR UPDATE`);
  const output = await one<OutputRow>(tx, sql`SELECT ${OUTPUT_COLS} FROM batch_outputs WHERE id = ${outputId}::uuid FOR UPDATE`);
  if (!batch || !output) throw notFound();
  if (output.reversedAt) {
    if (clientMutationId) return output;
    throw new BatchError('already_reversed', {}, 409);
  }
  if (!CORRECTABLE_STATUSES.includes(batch.status)) throw new BatchError('batch_not_correctable', { status: batch.status }, 409);

  const reversal = await reverseMovement(tx, output.stockMovementId, why.data.reason, { actor, clientMutationId, now }, ports);
  await tx.execute(sql`
    UPDATE batch_outputs SET reversed_at = ${iso(now)}::timestamptz, reversal_movement_id = ${reversal.id}::uuid, reverse_reason = ${why.data.reason}, reversed_by = ${actor.userId}::uuid
    WHERE id = ${outputId}::uuid`);
  await tx.execute(sql`UPDATE batch_bundles SET voided_at = ${iso(now)}::timestamptz, void_reason = ${why.data.reason} WHERE output_id = ${outputId}::uuid AND voided_at IS NULL`);
  await refreshTotals(tx, link.batchId);
  const left = await one<{ qty: string }>(tx, sql`SELECT produced_qty_base AS qty FROM production_batches WHERE id = ${link.batchId}::uuid`);
  if (batch.status === 'awaiting_qc' && cmp(left?.qty ?? '0', '0') === 0) {
    // Nothing is left to test: the batch goes back to production.
    await setBatchStatus(tx, link.batchId, 'in_production', { actor, source: 'system', ref: 'output_reversed', now }, ports);
  }
  await ports.writeAudit(tx, {
    action: 'batches.output.reverse', entityType: 'production_batch', entityId: link.batchId,
    summary: { batchNo: batch.batchNo, outputId, weightKg: output.weightKg, pieces: output.pieces }, reason: why.data.reason, actor, at: now, clientMutationId,
  });
  return (await one<OutputRow>(tx, sql`SELECT ${OUTPUT_COLS} FROM batch_outputs WHERE id = ${outputId}::uuid`))!;
}
