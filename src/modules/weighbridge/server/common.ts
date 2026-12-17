import { newId } from '@/lib/ids';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import type { Actor } from '@/modules/inventory/lib/types';
import { DEFAULT_PURPOSES, SLOTS, WeighbridgeError, type EventKind, type Flag, type PassKind, type Purpose, type Slot, type TransactionStatus, type TransactionType, type VerificationStatus, type WeightSource } from '../lib/constants';
import { purposesOrDefault, type SlotPurposes } from '../lib/slots';

export interface Ctx { actor: Actor; now?: Date }
export type { Actor };

/** Server-side permission check. An actor without `can` has no permissions. */
export function need(actor: Actor, permission: string): void {
  if (actor.can?.(permission) !== true) throw new WeighbridgeError('permission_denied', { permission }, 403);
}
export const iso = (d: Date) => d.toISOString();
/** The driver returns timestamps as text; this accepts either form. */
export const toDate = (v: Date | string): Date => (v instanceof Date ? v : new Date(v));

export interface TransactionRow {
  id: string; reportNo: string; type: TransactionType; status: TransactionStatus; partyId: string; itemId: string; vehicleId: string | null;
  plateFrontConfirmed: string | null; plateRearConfirmed: string | null; driverName: string | null; driverPhone: string | null; referenceNo: string | null; notes: string | null;
  grossKg: string | null; tareKg: string | null; netKg: string | null; openedBy: string | null; closedBy: string | null; openedAt: Date; closedAt: Date | null;
  stationId: string | null; cancelReason: string | null; cancelledAt: Date | null;
}
export const TX_COLS = sql.raw(`t.id, t.report_no AS "reportNo", t.type, t.status, t.party_id AS "partyId", t.item_id AS "itemId", t.vehicle_id AS "vehicleId",
  t.plate_front_confirmed AS "plateFrontConfirmed", t.plate_rear_confirmed AS "plateRearConfirmed", t.driver_name AS "driverName", t.driver_phone AS "driverPhone",
  t.reference_no AS "referenceNo", t.notes, t.gross_kg::text AS "grossKg", t.tare_kg::text AS "tareKg", t.net_kg::text AS "netKg", t.opened_by AS "openedBy",
  t.closed_by AS "closedBy", t.opened_at AS "openedAt", t.closed_at AS "closedAt", t.station_id AS "stationId", t.cancel_reason AS "cancelReason", t.cancelled_at AS "cancelledAt"`);

export interface PassRow {
  id: string; transactionId: string; passNo: 1 | 2; kind: PassKind; weightKg: string; weightSource: WeightSource; manualReason: string | null;
  scaleReadingId: string | null; capturedAt: Date; operatorId: string | null; plateFront: string | null; plateRear: string | null;
  verificationStatus: VerificationStatus; verifiedBy: string | null; verifiedAt: Date | null; flags: Flag[];
}
export const PASS_COLS = sql.raw(`p.id, p.transaction_id AS "transactionId", p.pass_no::int AS "passNo", p.kind, p.weight_kg::text AS "weightKg", p.weight_source AS "weightSource",
  p.manual_reason AS "manualReason", p.scale_reading_id AS "scaleReadingId", p.captured_at AS "capturedAt", p.operator_id AS "operatorId", p.plate_front AS "plateFront",
  p.plate_rear AS "plateRear", p.verification_status AS "verificationStatus", p.verified_by AS "verifiedBy", p.verified_at AS "verifiedAt", p.flags`);

export const notFound = () => new WeighbridgeError('transaction_not_found', {}, 404);

/** Loads the transaction and locks its row until the caller's transaction ends. */
export async function lockTransaction(tx: Executor, id: string): Promise<TransactionRow> {
  const row = await one<TransactionRow>(tx, sql`SELECT ${TX_COLS} FROM weighbridge_transactions t WHERE t.id = ${id}::uuid FOR UPDATE`);
  if (!row) throw notFound();
  return row;
}
export const loadPasses = (tx: Executor, transactionId: string) =>
  rows<PassRow>(tx, sql`SELECT ${PASS_COLS} FROM weighbridge_passes p WHERE p.transaction_id = ${transactionId}::uuid ORDER BY p.pass_no`);

export async function addEvent(tx: Executor, transactionId: string, kind: EventKind, actor: Actor, at: Date, data: Record<string, unknown> = {}) {
  await tx.execute(sql`
    INSERT INTO weighbridge_events (id, transaction_id, at, kind, actor_user_id, actor_label, data)
    VALUES (${newId()}::uuid, ${transactionId}::uuid, ${iso(at)}::timestamptz, ${kind}, ${actor.userId}::uuid, ${actor.label}, ${jsonb(data)})`);
}

/** Purpose of each camera slot at a station (Chapter 9 assignments); unassigned slots use the defaults. */
export async function loadPurposes(tx: Executor, stationId: string | null): Promise<SlotPurposes> {
  if (!stationId) return { ...DEFAULT_PURPOSES };
  const found = await rows<{ slot: Slot; purpose: Purpose }>(tx, sql`SELECT slot, purpose FROM camera_assignments WHERE station_id = ${stationId}::uuid`);
  const known: Partial<SlotPurposes> = {};
  for (const f of found) if ((SLOTS as readonly string[]).includes(f.slot)) known[f.slot] = f.purpose;
  return purposesOrDefault(known);
}
