import { db } from '@/db/client';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { WEIGHBRIDGE_SOURCE } from '@/modules/inventory/lib/constants';
import type { BatchTrace, LotTrace, LotTraceEntry, LotUse, PartyRef, SourceRef, TraceBatchRef, TraceDispatch, TraceLot, TraceUse } from '../lib/trace-types';
import type { BatchStatus, Names } from '../lib/types';
import { notFound } from './util';

const ex = () => db as unknown as Executor;
const party = (id: string | null, code: string | null, names: Names | null): PartyRef | null => (id ? { id, code: code ?? '', names: names ?? {} } : null);
const source = (type: string | null, id: string | null): SourceRef | null => (type && id ? { type, id } : null);

interface LotRow {
  id: string; lotNo: string; itemId: string; itemCode: string; itemNames: Names; baseUnit: string; supplierLotNo: string | null; receivedAt: Date; qtyReceived: string;
  sourceType: string | null; sourceId: string | null; receiptNumber: string | null; supplierId: string | null; supplierCode: string | null; supplierNames: Names | null;
}
const LOT_COLS = sql.raw(`l.id, l.lot_no AS "lotNo", i.id AS "itemId", i.code::text AS "itemCode", i.names AS "itemNames", i.base_unit AS "baseUnit", l.supplier_lot_no AS "supplierLotNo",
  l.received_at AS "receivedAt", l.qty_received AS "qtyReceived", l.source_type AS "sourceType", l.source_id AS "sourceId", rm.number AS "receiptNumber",
  p.id AS "supplierId", p.code::text AS "supplierCode", p.names AS "supplierNames"`);
const LOT_JOINS = sql.raw(`stock_lots l JOIN items i ON i.id = l.item_id LEFT JOIN stock_movements rm ON rm.id = l.receipt_movement_id LEFT JOIN parties p ON p.id = l.supplier_id`);

const toLot = (r: LotRow): TraceLot => ({
  id: r.id, lotNo: r.lotNo, itemId: r.itemId, itemCode: r.itemCode, itemNames: r.itemNames, baseUnit: r.baseUnit, supplierLotNo: r.supplierLotNo, receivedAt: r.receivedAt,
  qtyReceived: r.qtyReceived, receiptNumber: r.receiptNumber, supplier: party(r.supplierId, r.supplierCode, r.supplierNames), source: source(r.sourceType, r.sourceId),
});

interface DispatchRow {
  batchId: string | null; lotId: string | null; movementId: string; number: string; occurredAt: Date; qtyBase: string; reversed: boolean; lotNo: string | null;
  sourceType: string | null; sourceId: string | null; partyId: string | null; partyCode: string | null; partyNames: Names | null;
}
const toDispatch = (r: DispatchRow): TraceDispatch => ({
  movementId: r.movementId, number: r.number, occurredAt: r.occurredAt, qtyBase: r.qtyBase, reversed: r.reversed, lotNo: r.lotNo,
  party: party(r.partyId, r.partyCode, r.partyNames), source: source(r.sourceType, r.sourceId),
});
/** Dispatch movements of the given batches (or of the given lots), oldest first. */
const dispatchRows = (executor: Executor, by: { batchIds?: string[]; lotIds?: string[] }) => rows<DispatchRow>(executor, sql`
  SELECT m.batch_id AS "batchId", m.lot_id AS "lotId", m.id AS "movementId", m.number, m.occurred_at AS "occurredAt", m.qty_base AS "qtyBase",
    EXISTS (SELECT 1 FROM stock_movements r WHERE r.reversal_of = m.id) AS reversed, l.lot_no AS "lotNo",
    m.source_type AS "sourceType", m.source_id AS "sourceId", p.id AS "partyId", p.code::text AS "partyCode", p.names AS "partyNames"
  FROM stock_movements m LEFT JOIN parties p ON p.id = m.party_id LEFT JOIN stock_lots l ON l.id = m.lot_id
  WHERE m.kind = 'dispatch' AND (m.batch_id IN (SELECT (jsonb_array_elements_text(${jsonb(by.batchIds ?? [])}))::uuid) OR m.lot_id IN (SELECT (jsonb_array_elements_text(${jsonb(by.lotIds ?? [])}))::uuid))
  ORDER BY m.occurred_at, m.id`);

interface BatchRefRow { id: string; batchNo: string; status: BatchStatus; productCode: string; productNames: Names; heatNumber: string | null; baseUnit: string }
const BATCH_REF = sql.raw(`b.id, b.batch_no AS "batchNo", b.status, i.code::text AS "productCode", i.names AS "productNames", b.heat_number AS "heatNumber", i.base_unit AS "baseUnit"`);
const toBatchRef = (r: BatchRefRow): TraceBatchRef => ({ id: r.id, batchNo: r.batchNo, status: r.status, productCode: r.productCode, productNames: r.productNames, heatNumber: r.heatNumber });

/**
 * Backward and forward trace of one finished batch.
 * Backward: every issue (lot) that went in, with the lot's receipt, supplier and source record (a weighbridge report for scrap).
 * Forward: every dispatch of the batch, with customer and source record. Reversed entries are included and marked.
 */
export async function getBatchTrace(batchId: string, opts: { tx?: Executor } = {}): Promise<BatchTrace> {
  const executor = opts.tx ?? ex();
  const batch = await one<BatchRefRow>(executor, sql`SELECT ${BATCH_REF} FROM production_batches b JOIN items i ON i.id = b.product_item_id WHERE b.id = ${batchId}::uuid`);
  if (!batch) throw notFound();
  const uses = await rows<LotRow & { consumptionId: string; qtyBase: string; qtyKg: string | null; reversed: boolean }>(executor, sql`
    SELECT ${LOT_COLS}, c.id AS "consumptionId", c.qty_base AS "qtyBase", c.qty_kg AS "qtyKg", (c.reversed_at IS NOT NULL) AS reversed
    FROM batch_consumptions c JOIN ${LOT_JOINS} ON l.id = c.lot_id
    WHERE c.batch_id = ${batchId}::uuid ORDER BY c.created_at, c.id`);
  const backward: TraceUse[] = uses.map((u) => ({ consumptionId: u.consumptionId, qtyBase: u.qtyBase, qtyKg: u.qtyKg, reversed: u.reversed, lot: toLot(u) }));
  const forward = (await dispatchRows(executor, { batchIds: [batchId] })).map(toDispatch);
  return { batch: toBatchRef(batch), baseUnit: batch.baseUnit, backward, forward };
}

export type LotTraceRef = { lotId: string } | { weighbridgeTransactionId: string } | { lotNo: string };

/**
 * Forward trace of raw material: from one lot, or from every lot booked from one weighbridge report,
 * to the batches that used it and the dispatches of those batches. A finished lot also lists its own dispatches.
 */
export async function getLotTrace(ref: LotTraceRef, opts: { tx?: Executor } = {}): Promise<LotTrace> {
  const executor = opts.tx ?? ex();
  const lots = await rows<LotRow>(executor, 'lotId' in ref
    ? sql`SELECT ${LOT_COLS} FROM ${LOT_JOINS} WHERE l.id = ${ref.lotId}::uuid`
    : 'lotNo' in ref
      ? sql`SELECT ${LOT_COLS} FROM ${LOT_JOINS} WHERE upper(l.lot_no) = upper(${ref.lotNo.trim()}) ORDER BY l.received_at, l.id`
      : sql`SELECT ${LOT_COLS} FROM ${LOT_JOINS} WHERE l.source_type = ${WEIGHBRIDGE_SOURCE} AND l.source_id = ${ref.weighbridgeTransactionId} ORDER BY l.received_at, l.id`);
  if (lots.length === 0) return { lots: [] };
  const lotIds = lots.map((l) => l.id);
  const uses = await rows<{ lotId: string; consumptionId: string; qtyBase: string; reversed: boolean } & BatchRefRow>(executor, sql`
    SELECT c.lot_id AS "lotId", c.id AS "consumptionId", c.qty_base AS "qtyBase", (c.reversed_at IS NOT NULL) AS reversed, ${BATCH_REF}
    FROM batch_consumptions c JOIN production_batches b ON b.id = c.batch_id JOIN items i ON i.id = b.product_item_id
    WHERE c.lot_id IN (SELECT (jsonb_array_elements_text(${jsonb(lotIds)}))::uuid) ORDER BY c.created_at, c.id`);
  const batchIds = [...new Set(uses.map((u) => u.id))];
  const dispatches = await dispatchRows(executor, { batchIds, lotIds });
  const entries: LotTraceEntry[] = lots.map((lot) => {
    const usedBy: LotUse[] = uses.filter((u) => u.lotId === lot.id).map((u) => ({
      consumptionId: u.consumptionId, qtyBase: u.qtyBase, reversed: u.reversed, batch: toBatchRef(u),
      dispatches: dispatches.filter((d) => d.batchId === u.id).map(toDispatch),
    }));
    // Dispatches listed by lot are those of finished lots; batch dispatches already hang under the batch.
    const direct = dispatches.filter((d) => d.lotId === lot.id && !batchIds.includes(d.batchId ?? '')).map(toDispatch);
    return { lot: toLot(lot), usedBy, directDispatches: direct };
  });
  return { lots: entries };
}
