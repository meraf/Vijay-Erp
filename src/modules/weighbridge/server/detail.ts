import { db } from '@/db/client';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import type { Flag, Slot } from '../lib/constants';
import { loadPasses, TX_COLS, type PassRow, type TransactionRow } from './common';

type Names = Partial<Record<'en' | 'hi' | 'am' | 'om', string>>;
export interface ReadingRef { id: string; kind: 'plate' | 'weight' | 'text'; rawText: string; normalizedValue: string | null; confidence: string; engine: string }
export interface ConfirmationRef { readingId: string; status: string; confirmedValue: string | null; originalValue: string | null; reason: string | null; userId: string; at: Date }
export interface PassImage {
  slot: Slot; evidenceId: string | null; storageKey: string | null; sha256: string | null; width: number | null; height: number | null; capturedAt: Date | null;
  plateReading: ReadingRef | null; weightReading: ReadingRef | null; textReading: ReadingRef | null; missingReason: string | null;
}
export interface PassDetail extends PassRow { images: PassImage[]; scaleReading: ReadingRef | null; confirmations: ConfirmationRef[] }
export interface EventRow { id: string; at: Date; kind: string; actorUserId: string | null; actorLabel: string; data: Record<string, unknown> }
export interface AllocationRow { id: string; batchId: string | null; batchNo: string | null; itemId: string; weightKg: string }
export interface StockLinkRow { movementId: string; number: string; kind: string; itemId: string; batchId: string | null; lotId: string | null; lotNo: string | null; qtyBase: string }
export interface TransactionDetail extends TransactionRow {
  party: { id: string; code: string; names: Names; type: string };
  item: { id: string; code: string; names: Names; type: string; baseUnit: string; batchTracked: boolean };
  vehicle: { id: string; plateDisplay: string; vehicleType: string | null } | null;
  passes: PassDetail[];
  allocations: AllocationRow[];
  events: EventRow[];
  stockLinks: StockLinkRow[];
  /** Every blocking flag that is still open, over all passes. */
  openFlags: Flag[];
}

const READING = (alias: string) => `CASE WHEN ${alias}.id IS NULL THEN NULL ELSE jsonb_build_object('id', ${alias}.id, 'kind', ${alias}.kind, 'rawText', ${alias}.raw_text, 'normalizedValue', ${alias}.normalized_value, 'confidence', ${alias}.confidence::text, 'engine', ${alias}.engine) END`;

/** One visit with everything the detail screen and the printed report need. Null when the id is unknown. */
export async function getTransaction(id: string, opts: { tx?: Executor } = {}): Promise<TransactionDetail | null> {
  const tx = opts.tx ?? (db as unknown as Executor);
  const t = await one<TransactionRow>(tx, sql`SELECT ${TX_COLS} FROM weighbridge_transactions t WHERE t.id = ${id}::uuid`);
  if (!t) return null;
  const party = (await one<TransactionDetail['party']>(tx, sql`SELECT id, code::text AS code, names, type FROM parties WHERE id = ${t.partyId}::uuid`))!;
  const item = (await one<TransactionDetail['item']>(tx, sql`SELECT id, code::text AS code, names, type, base_unit AS "baseUnit", batch_tracked AS "batchTracked" FROM items WHERE id = ${t.itemId}::uuid`))!;
  const vehicle = t.vehicleId ? (await one<NonNullable<TransactionDetail['vehicle']>>(tx, sql`SELECT id, plate_display AS "plateDisplay", vehicle_type AS "vehicleType" FROM vehicles WHERE id = ${t.vehicleId}::uuid`)) ?? null : null;

  const passes = await loadPasses(tx, t.id);
  const images = await rows<PassImage & { passId: string }>(tx, sql`
    SELECT i.pass_id AS "passId", i.slot, i.evidence_id AS "evidenceId", e.storage_key AS "storageKey", e.sha256, e.width, e.height, e.captured_at AS "capturedAt", i.missing_reason AS "missingReason",
      ${sql.raw(READING('pr'))} AS "plateReading", ${sql.raw(READING('wr'))} AS "weightReading", ${sql.raw(READING('tr'))} AS "textReading"
    FROM weighbridge_pass_images i JOIN weighbridge_passes p ON p.id = i.pass_id
    LEFT JOIN evidence_images e ON e.id = i.evidence_id
    LEFT JOIN ocr_readings pr ON pr.id = i.plate_reading_id LEFT JOIN ocr_readings wr ON wr.id = i.weight_reading_id LEFT JOIN ocr_readings tr ON tr.id = i.text_reading_id
    WHERE p.transaction_id = ${t.id}::uuid ORDER BY p.pass_no, array_position(ARRAY['front','rear','middle','fourth'], i.slot)`);
  const scale = await rows<ReadingRef & { passId: string }>(tx, sql`
    SELECT p.id AS "passId", r.id, r.kind, r.raw_text AS "rawText", r.normalized_value AS "normalizedValue", r.confidence::text AS confidence, r.engine
    FROM weighbridge_passes p JOIN ocr_readings r ON r.id = p.scale_reading_id WHERE p.transaction_id = ${t.id}::uuid`);
  const confirmations = await rows<ConfirmationRef & { passId: string }>(tx, sql`
    SELECT DISTINCT p.id AS "passId", c.reading_id AS "readingId", c.status, c.confirmed_value AS "confirmedValue", c.original_value AS "originalValue", c.reason, c.user_id AS "userId", c.at
    FROM weighbridge_passes p
    JOIN LATERAL (SELECT p.scale_reading_id AS rid UNION SELECT plate_reading_id FROM weighbridge_pass_images WHERE pass_id = p.id UNION SELECT weight_reading_id FROM weighbridge_pass_images WHERE pass_id = p.id
                  UNION SELECT text_reading_id FROM weighbridge_pass_images WHERE pass_id = p.id) rr ON rr.rid IS NOT NULL
    JOIN ocr_confirmations c ON c.reading_id = rr.rid
    WHERE p.transaction_id = ${t.id}::uuid ORDER BY c.at`);
  const detailed: PassDetail[] = passes.map((p) => ({
    ...p,
    images: images.filter((i) => i.passId === p.id).map(({ passId: _p, ...rest }) => rest),
    scaleReading: scale.find((s) => s.passId === p.id) ? (({ passId: _p, ...rest }) => rest)(scale.find((s) => s.passId === p.id)!) : null,
    confirmations: confirmations.filter((c) => c.passId === p.id).map(({ passId: _p, ...rest }) => rest),
  }));
  const allocations = await rows<AllocationRow>(tx, sql`
    SELECT a.id, a.batch_id AS "batchId", b.batch_no AS "batchNo", a.item_id AS "itemId", a.weight_kg::text AS "weightKg"
    FROM weighbridge_allocations a LEFT JOIN production_batches b ON b.id = a.batch_id WHERE a.transaction_id = ${t.id}::uuid ORDER BY a.created_at, a.id`);
  const events = await rows<EventRow>(tx, sql`SELECT id, at, kind, actor_user_id AS "actorUserId", actor_label AS "actorLabel", data FROM weighbridge_events WHERE transaction_id = ${t.id}::uuid ORDER BY at, id`);
  const stockLinks = await rows<StockLinkRow>(tx, sql`
    SELECT l.movement_id AS "movementId", m.number, l.kind, l.item_id AS "itemId", l.batch_id AS "batchId", l.lot_id AS "lotId", sl.lot_no AS "lotNo", l.qty_base::text AS "qtyBase"
    FROM weighbridge_stock_links l JOIN stock_movements m ON m.id = l.movement_id LEFT JOIN stock_lots sl ON sl.id = l.lot_id WHERE l.transaction_id = ${t.id}::uuid ORDER BY m.number`);
  const openFlags = detailed.flatMap((p) => p.flags).filter((f) => f.blocking && !f.resolved);
  return { ...t, party, item, vehicle, passes: detailed, allocations, events, stockLinks, openFlags };
}

/** What Chapter 12 prints: the visit with its weighings, photos, readings, overrides and stock numbers. */
export type ReportData = TransactionDetail;
export async function getReportData(id: string, opts: { tx?: Executor } = {}): Promise<ReportData | null> {
  return getTransaction(id, opts);
}
