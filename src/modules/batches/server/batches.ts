import { db } from '@/db/client';
import { newId } from '@/lib/ids';
import { allocateContextNumber } from '@/modules/numbering/server/allocate-context';
import { serverEnv } from '@/config/env';
import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { validateCustomValues } from '../lib/custom-fields';
import { createBatchSchema, listFiltersSchema, updateBatchSchema } from '../lib/schema';
import { plantDate, resolveShift } from '../lib/shifts';
import {
  BatchError, CORRECTABLE_STATUSES, type Actor, type BatchRow, type BatchStatus, type BatchWithProduct, type BundleRow, type ConsumptionRow, type OutputRow, type StatusEventRow,
} from '../lib/types';
import { loadBatchSettings } from './settings';
import { BATCH_COLS, clean, iso, like, notFound } from './util';

const ex = () => db as unknown as Executor;

type ProductJoin = { pCode: string; pNames: BatchWithProduct['product']['names']; pUnit: string; pGrade: string | null; pDiameter: string | null; pLength: string | null };
const PRODUCT_COLS = sql.raw(`i.code::text AS "pCode", i.names AS "pNames", i.base_unit AS "pUnit", i.grade AS "pGrade", i.diameter_mm::text AS "pDiameter", i.standard_length_m::text AS "pLength"`);
function withProduct(row: BatchRow & ProductJoin): BatchWithProduct {
  const { pCode, pNames, pUnit, pGrade, pDiameter, pLength, ...batch } = row;
  return { ...batch, product: { id: batch.productItemId, code: pCode, names: pNames, baseUnit: pUnit, grade: pGrade, diameterMm: pDiameter, standardLengthM: pLength } };
}

/** One batch with its product, or null. Pass `tx` to read inside a transaction. */
export async function getBatch(batchId: string, opts: { tx?: Executor } = {}): Promise<BatchWithProduct | null> {
  const row = await one<BatchRow & ProductJoin>(opts.tx ?? ex(), sql`
    SELECT ${BATCH_COLS}, ${PRODUCT_COLS} FROM production_batches b JOIN items i ON i.id = b.product_item_id WHERE b.id = ${batchId}::uuid`);
  return row ? withProduct(row) : null;
}
export async function getBatchByNumber(batchNo: string, opts: { tx?: Executor } = {}): Promise<BatchWithProduct | null> {
  const row = await one<BatchRow & ProductJoin>(opts.tx ?? ex(), sql`
    SELECT ${BATCH_COLS}, ${PRODUCT_COLS} FROM production_batches b JOIN items i ON i.id = b.product_item_id WHERE upper(b.batch_no) = upper(${batchNo.trim()})`);
  return row ? withProduct(row) : null;
}

export interface BatchListFilters { status?: BatchStatus[]; productItemId?: string; search?: string; from?: string; to?: string }
export interface BatchListOptions { limit?: number; offset?: number; sort?: 'production_date' | 'batch_no' | 'created_at'; direction?: 'asc' | 'desc'; tx?: Executor }

/** Paged list for the register. Search matches batch number, heat number, rolling reference and product. */
export async function listBatches(rawFilters: BatchListFilters = {}, opts: BatchListOptions = {}): Promise<{ rows: BatchWithProduct[]; total: number }> {
  const parsed = listFiltersSchema.safeParse(rawFilters);
  if (!parsed.success) throw new BatchError('invalid_input', { issues: parsed.error.issues.map((i) => i.path.join('.')) });
  const f = parsed.data;
  const executor = opts.tx ?? ex();
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const offset = Math.max(opts.offset ?? 0, 0);
  const pattern = like(f.search ?? '');
  const where = sql`
    WHERE (${!f.status?.length} OR b.status IN (SELECT jsonb_array_elements_text(${jsonb(f.status ?? [])})))
      AND (${!f.productItemId} OR b.product_item_id = ${f.productItemId ?? null}::uuid)
      AND (${!f.from} OR b.production_date >= ${f.from ?? null}::date)
      AND (${!f.to} OR b.production_date <= ${f.to ?? null}::date)
      AND (${!f.search} OR b.batch_no ILIKE ${pattern} OR b.heat_number ILIKE ${pattern} OR b.rolling_batch_ref ILIKE ${pattern} OR i.code::text ILIKE ${pattern} OR i.names::text ILIKE ${pattern})`;
  const order = sql.raw(`${{ production_date: 'b.production_date', batch_no: 'b.batch_no', created_at: 'b.created_at' }[opts.sort ?? 'created_at']} ${opts.direction === 'asc' ? 'ASC' : 'DESC'}, b.id`);
  const list = await rows<BatchRow & ProductJoin>(executor, sql`
    SELECT ${BATCH_COLS}, ${PRODUCT_COLS} FROM production_batches b JOIN items i ON i.id = b.product_item_id ${where} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`);
  const count = await one<{ n: string }>(executor, sql`SELECT count(*)::text AS n FROM production_batches b JOIN items i ON i.id = b.product_item_id ${where}`);
  return { rows: list.map(withProduct), total: Number(count?.n ?? 0) };
}

export interface CreateBatchInput {
  id?: string;
  productItemId: string;
  plannedQty?: string | null;
  heatNumber?: string | null;
  rollingBatchRef?: string | null;
  shiftKey?: string | null;
  line?: string | null;
  customFields?: Record<string, unknown>;
  notes?: string | null;
  actor: Actor;
  /** The same id again returns the batch created the first time (offline replays). */
  clientMutationId?: string | null;
  now?: Date;
  timeZone?: string;
}

/**
 * Creates a draft batch with its number from the batch format (date, product code and shift in the number).
 * The number is allocated inside the caller's transaction, so a failed save leaves no gap.
 */
export async function createBatch(tx: Executor, raw: CreateBatchInput, ports: LedgerPorts = sqlPorts): Promise<BatchWithProduct> {
  const { actor, clientMutationId = null, now = new Date(), timeZone = serverEnv().DEFAULT_TIMEZONE, ...values } = raw;
  const parsed = createBatchSchema.safeParse(values);
  if (!parsed.success) throw new BatchError('invalid_input', { issues: parsed.error.issues.map((i) => i.path.join('.')) });
  const input = parsed.data;

  if (clientMutationId) {
    const seen = await one<{ id: string }>(tx, sql`SELECT id FROM production_batches WHERE client_mutation_id = ${clientMutationId}::uuid`);
    if (seen) return (await getBatch(seen.id, { tx }))!;
  }
  if (input.id) {
    const seen = await one<{ id: string }>(tx, sql`SELECT id FROM production_batches WHERE id = ${input.id}::uuid`);
    if (seen) return (await getBatch(seen.id, { tx }))!;
  }
  const product = await one<{ code: string; type: string; isActive: boolean }>(tx, sql`SELECT code::text AS code, type, is_active AS "isActive" FROM items WHERE id = ${input.productItemId}::uuid`);
  if (!product) throw new BatchError('product_not_found', {}, 404);
  if (product.type !== 'finished_product') throw new BatchError('product_not_finished');
  if (!product.isActive) throw new BatchError('product_inactive');

  const settings = await loadBatchSettings(tx);
  let shiftKey = input.shiftKey;
  let productionDate = plantDate(now, timeZone);
  if (shiftKey) {
    if (!settings.shifts.some((s) => s.key === shiftKey)) throw new BatchError('shift_not_found', { shift: shiftKey });
  } else {
    const found = resolveShift(settings.shifts, now, timeZone);
    if (!found) throw new BatchError('shift_required');
    shiftKey = found.key;
    productionDate = found.businessDate;
  }
  const custom = validateCustomValues(settings.customFields[input.productItemId] ?? [], input.customFields);
  if (!custom.ok) throw new BatchError('custom_field_invalid', { fields: custom.issues });

  const id = input.id ?? newId();
  const batchNo = await allocateContextNumber(tx, 'batch', now, { product: product.code, shift: shiftKey }, timeZone);
  await tx.execute(sql`
    INSERT INTO production_batches (id, batch_no, product_item_id, status, heat_number, rolling_batch_ref, shift_key, line, production_date, planned_qty, custom_fields, notes, created_by, created_at, updated_at, client_mutation_id)
    VALUES (${id}::uuid, ${batchNo}, ${input.productItemId}::uuid, 'draft', ${clean(input.heatNumber)}, ${clean(input.rollingBatchRef)}, ${shiftKey}, ${clean(input.line)}, ${productionDate}::date,
      ${input.plannedQty}::numeric, ${jsonb(custom.values)}, ${clean(input.notes)}, ${actor.userId}::uuid, ${iso(now)}::timestamptz, ${iso(now)}::timestamptz, ${clientMutationId}::uuid)`);
  await tx.execute(sql`
    INSERT INTO batch_status_events (id, batch_id, from_status, to_status, reason, ref, source, actor_user_id, actor_label, at)
    VALUES (${newId()}::uuid, ${id}::uuid, NULL, 'draft', NULL, NULL, 'user', ${actor.userId}::uuid, ${actor.label}, ${iso(now)}::timestamptz)`);
  await ports.writeAudit(tx, {
    action: 'batches.create', entityType: 'production_batch', entityId: id,
    summary: { batchNo, productItemId: input.productItemId, shiftKey, productionDate }, actor, at: now, clientMutationId,
  });
  return (await getBatch(id, { tx }))!;
}

export interface UpdateBatchInput {
  heatNumber?: string | null;
  rollingBatchRef?: string | null;
  line?: string | null;
  notes?: string | null;
  customFields?: Record<string, unknown>;
  actor: Actor;
  now?: Date;
}

/** Corrects descriptive fields while the batch is still open to correction; the before/after goes to the audit trail. Quantities are never edited. */
export async function updateBatchDetails(tx: Executor, batchId: string, raw: UpdateBatchInput, ports: LedgerPorts = sqlPorts): Promise<BatchWithProduct> {
  const { actor, now = new Date(), ...values } = raw;
  const parsed = updateBatchSchema.safeParse(values);
  if (!parsed.success) throw new BatchError('invalid_input', { issues: parsed.error.issues.map((i) => i.path.join('.')) });
  const patch = parsed.data;
  const current = await one<BatchRow>(tx, sql`SELECT ${BATCH_COLS} FROM production_batches b WHERE b.id = ${batchId}::uuid FOR UPDATE`);
  if (!current) throw notFound();
  if (!CORRECTABLE_STATUSES.includes(current.status)) throw new BatchError('batch_not_correctable', { status: current.status }, 409);

  let customFields = current.customFields;
  if (patch.customFields) {
    const settings = await loadBatchSettings(tx);
    const custom = validateCustomValues(settings.customFields[current.productItemId] ?? [], patch.customFields);
    if (!custom.ok) throw new BatchError('custom_field_invalid', { fields: custom.issues });
    customFields = custom.values;
  }
  const next = {
    heatNumber: patch.heatNumber === undefined ? current.heatNumber : patch.heatNumber,
    rollingBatchRef: patch.rollingBatchRef === undefined ? current.rollingBatchRef : patch.rollingBatchRef,
    line: patch.line === undefined ? current.line : patch.line,
    notes: patch.notes === undefined ? current.notes : patch.notes,
    customFields,
  };
  await tx.execute(sql`
    UPDATE production_batches SET heat_number = ${next.heatNumber}, rolling_batch_ref = ${next.rollingBatchRef}, line = ${next.line}, notes = ${next.notes}, custom_fields = ${jsonb(next.customFields)}
    WHERE id = ${batchId}::uuid`);
  await ports.writeAudit(tx, {
    action: 'batches.update', entityType: 'production_batch', entityId: batchId, summary: { batchNo: current.batchNo },
    before: { heatNumber: current.heatNumber, rollingBatchRef: current.rollingBatchRef, line: current.line, notes: current.notes, customFields: current.customFields },
    after: next, actor, at: now,
  });
  return (await getBatch(batchId, { tx }))!;
}

const BUNDLE_COLS = sql.raw(`id, bundle_no AS "bundleNo", batch_id AS "batchId", output_id AS "outputId", pieces, weight_kg AS "weightKg", length_m AS "lengthM",
  label_printed_count AS "labelPrintedCount", voided_at AS "voidedAt", created_at AS "createdAt"`);
export const listBundles = (batchId: string, opts: { includeVoided?: boolean; tx?: Executor } = {}) =>
  rows<BundleRow>(opts.tx ?? ex(), sql`SELECT ${BUNDLE_COLS} FROM batch_bundles WHERE batch_id = ${batchId}::uuid AND (${opts.includeVoided === true} OR voided_at IS NULL) ORDER BY bundle_no, id`);

export const listOutputs = (batchId: string, opts: { tx?: Executor } = {}) =>
  rows<OutputRow>(opts.tx ?? ex(), sql`
    SELECT id, batch_id AS "batchId", stock_movement_id AS "stockMovementId", qty_base AS "qtyBase", weight_kg AS "weightKg", pieces, output_date::text AS "outputDate",
      shift_key AS "shiftKey", notes, recorded_at AS "recordedAt", reversed_at AS "reversedAt", reverse_reason AS "reverseReason"
    FROM batch_outputs WHERE batch_id = ${batchId}::uuid ORDER BY recorded_at, id`);

export const listConsumptions = (batchId: string, opts: { tx?: Executor } = {}) =>
  rows<ConsumptionRow>(opts.tx ?? ex(), sql`
    SELECT id, batch_id AS "batchId", lot_id AS "lotId", item_id AS "itemId", stock_movement_id AS "stockMovementId", qty_base AS "qtyBase", qty_kg AS "qtyKg",
      source_type AS "sourceType", source_id AS "sourceId", created_at AS "createdAt", reversed_at AS "reversedAt", reverse_reason AS "reverseReason"
    FROM batch_consumptions WHERE batch_id = ${batchId}::uuid ORDER BY created_at, id`);

export const listStatusEvents = (batchId: string, opts: { tx?: Executor } = {}) =>
  rows<StatusEventRow>(opts.tx ?? ex(), sql`
    SELECT id, batch_id AS "batchId", from_status AS "fromStatus", to_status AS "toStatus", reason, ref, source, actor_user_id AS "actorUserId", actor_label AS "actorLabel", at
    FROM batch_status_events WHERE batch_id = ${batchId}::uuid ORDER BY at, id`);
