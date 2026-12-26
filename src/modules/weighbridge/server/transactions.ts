import { db } from '@/db/client';
import { serverEnv } from '@/config/env';
import { newId } from '@/lib/ids';
import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import type { SQL } from 'drizzle-orm';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { clean, like } from '@/modules/batches/server/util';
import { BUYABLE_ITEM_TYPES, PARTY_TYPES, PERMISSION, SELLABLE_ITEM_TYPES, WeighbridgeError, type TransactionStatus, type TransactionType } from '../lib/constants';
import { matchOpenTransaction, type MatchResult, type OnSiteEntry } from '../lib/match';
import { cancelSchema, detailsSchema, openSchema } from '../lib/schema';
import { canCancel, isFinal } from '../lib/status';
import { addEvent, iso, lockTransaction, need, TX_COLS, type Ctx, type TransactionRow } from './common';
import { loadWeighbridgeSettings } from './settings';
import { rememberDriver } from './vehicles';

const invalid = (issues: { path: PropertyKey[] }[]) => new WeighbridgeError('invalid_input', { issues: issues.map((i) => i.path.join('.')) });

/**
 * Starts a visit: buying or selling, the party and the material. The server gives the report number here
 * (gap-free), so a visit created offline shows "pending number" until this runs. The client supplies the id,
 * so a replay of the same request returns the visit it already made.
 */
export async function openTransaction(tx: Executor, raw: unknown, ctx: Ctx, ports: LedgerPorts = sqlPorts): Promise<{ transaction: TransactionRow; replayed: boolean }> {
  need(ctx.actor, PERMISSION.operate);
  const parsed = openSchema.safeParse(raw);
  if (!parsed.success) throw invalid(parsed.error.issues);
  const v = parsed.data;
  const now = ctx.now ?? new Date();
  const id = v.id ?? newId();
  const seen = await one<TransactionRow>(tx, sql`SELECT ${TX_COLS} FROM weighbridge_transactions t WHERE t.id = ${id}::uuid`);
  if (seen) return { transaction: seen, replayed: true };

  const party = await one<{ type: string; isActive: boolean }>(tx, sql`SELECT type, is_active AS "isActive" FROM parties WHERE id = ${v.partyId}::uuid`);
  if (!party) throw new WeighbridgeError('party_not_found', {}, 404);
  if (!party.isActive) throw new WeighbridgeError('party_inactive');
  if (!PARTY_TYPES[v.type].includes(party.type)) throw new WeighbridgeError('party_type_mismatch', { type: v.type, partyType: party.type });
  const item = await one<{ type: string; isActive: boolean }>(tx, sql`SELECT type, is_active AS "isActive" FROM items WHERE id = ${v.itemId}::uuid`);
  if (!item) throw new WeighbridgeError('item_not_found', {}, 404);
  if (!item.isActive) throw new WeighbridgeError('item_inactive');
  const allowed: readonly string[] = v.type === 'buy' ? BUYABLE_ITEM_TYPES : SELLABLE_ITEM_TYPES;
  if (!allowed.includes(item.type)) throw new WeighbridgeError('item_not_allowed', { type: v.type, itemType: item.type });
  if (v.stationId) {
    const station = await one<{ id: string }>(tx, sql`SELECT id FROM stations WHERE id = ${v.stationId}::uuid`);
    if (!station) throw new WeighbridgeError('station_not_found', {}, 404);
  }
  let { driverName, driverPhone } = v;
  if (v.driverId) {
    const d = await one<{ name: string; phone: string | null }>(tx, sql`SELECT name, phone FROM drivers WHERE id = ${v.driverId}::uuid`);
    if (!d) throw new WeighbridgeError('driver_not_found', {}, 404);
    driverName = d.name;
    driverPhone = d.phone;
  }

  const reportNo = await ports.allocateNumber(tx, 'weighbridge_report', now);
  await tx.execute(sql`
    INSERT INTO weighbridge_transactions (id, report_no, type, status, party_id, item_id, driver_name, driver_phone, reference_no, notes, opened_by, opened_at, station_id)
    VALUES (${id}::uuid, ${reportNo}, ${v.type}, 'open', ${v.partyId}::uuid, ${v.itemId}::uuid, ${driverName}, ${driverPhone}, ${v.referenceNo}, ${v.notes},
      ${ctx.actor.userId}::uuid, ${iso(now)}::timestamptz, ${v.stationId ?? null}::uuid)`);
  await rememberDriver(tx, driverName, driverPhone, now);
  await addEvent(tx, id, 'opened', ctx.actor, now, { type: v.type, partyId: v.partyId, itemId: v.itemId });
  await ports.writeAudit(tx, { action: 'weighbridge.transaction.open', entityType: 'weighbridge_transaction', entityId: id, summary: { reportNo, type: v.type, partyId: v.partyId, itemId: v.itemId }, actor: ctx.actor, at: now });
  return { transaction: (await lockTransaction(tx, id)), replayed: false };
}

/** Reference or delivery-note number, driver and notes can be corrected until the visit is closed or cancelled. */
export async function updateDetails(tx: Executor, raw: unknown, ctx: Ctx, ports: LedgerPorts = sqlPorts): Promise<TransactionRow> {
  need(ctx.actor, PERMISSION.operate);
  const parsed = detailsSchema.safeParse(raw);
  if (!parsed.success) throw invalid(parsed.error.issues);
  const v = parsed.data;
  const now = ctx.now ?? new Date();
  const t = await lockTransaction(tx, v.transactionId);
  if (isFinal(t.status)) throw new WeighbridgeError('transaction_final', { status: t.status }, 409);
  let { driverName, driverPhone } = v;
  if (v.driverId) {
    const d = await one<{ name: string; phone: string | null }>(tx, sql`SELECT name, phone FROM drivers WHERE id = ${v.driverId}::uuid`);
    if (!d) throw new WeighbridgeError('driver_not_found', {}, 404);
    driverName = d.name;
    driverPhone = d.phone;
  }
  await tx.execute(sql`UPDATE weighbridge_transactions SET reference_no = ${v.referenceNo}, driver_name = ${driverName}, driver_phone = ${driverPhone}, notes = ${v.notes} WHERE id = ${t.id}::uuid`);
  await rememberDriver(tx, driverName, driverPhone, now);
  const after = { referenceNo: v.referenceNo, driverName, driverPhone, notes: v.notes };
  await addEvent(tx, t.id, 'details_changed', ctx.actor, now, after);
  await ports.writeAudit(tx, { action: 'weighbridge.transaction.details', entityType: 'weighbridge_transaction', entityId: t.id, before: { referenceNo: t.referenceNo, driverName: t.driverName, driverPhone: t.driverPhone, notes: t.notes }, after, summary: { reportNo: t.reportNo }, actor: ctx.actor, at: now });
  return lockTransaction(tx, t.id);
}

/** Cancels a visit that has not been closed. Nothing was posted to stock before the close, so nothing needs undoing. */
export async function cancelTransaction(tx: Executor, raw: unknown, ctx: Ctx, ports: LedgerPorts = sqlPorts): Promise<TransactionRow> {
  need(ctx.actor, PERMISSION.cancel);
  const parsed = cancelSchema.safeParse(raw);
  if (!parsed.success) throw invalid(parsed.error.issues);
  const now = ctx.now ?? new Date();
  const t = await lockTransaction(tx, parsed.data.transactionId);
  if (t.status === 'cancelled') return t;
  if (!canCancel(t.status)) throw new WeighbridgeError('cancel_not_allowed', { status: t.status }, 409);
  await tx.execute(sql`UPDATE weighbridge_transactions SET status = 'cancelled', cancel_reason = ${parsed.data.reason}, cancelled_at = ${iso(now)}::timestamptz WHERE id = ${t.id}::uuid`);
  await addEvent(tx, t.id, 'cancelled', ctx.actor, now, { reason: parsed.data.reason, from: t.status });
  await ports.writeAudit(tx, { action: 'weighbridge.transaction.cancel', entityType: 'weighbridge_transaction', entityId: t.id, before: { status: t.status }, after: { status: 'cancelled' }, summary: { reportNo: t.reportNo }, reason: parsed.data.reason, actor: ctx.actor, at: now });
  return lockTransaction(tx, t.id);
}

// ---------------------------------------------------------------- reads

type Names = Partial<Record<'en' | 'hi' | 'am' | 'om', string>>;
export interface OnSiteRow {
  id: string; reportNo: string; type: TransactionType; status: TransactionStatus; partyId: string; partyNames: Names; itemId: string; itemNames: Names;
  plateFront: string | null; plateRear: string | null; arrivedAt: Date; arrivalKg: string; driverName: string | null; openedAt: Date;
}
/** Vehicles that have passed the first weighing and not yet the second. Oldest first. */
export async function listOnSite(opts: { tx?: Executor } = {}): Promise<OnSiteRow[]> {
  return rows<OnSiteRow>(opts.tx ?? (db as unknown as Executor), sql`
    SELECT t.id, t.report_no AS "reportNo", t.type, t.status, t.party_id AS "partyId", p.names AS "partyNames", t.item_id AS "itemId", i.names AS "itemNames",
      t.plate_front_confirmed AS "plateFront", t.plate_rear_confirmed AS "plateRear", a.captured_at AS "arrivedAt", a.weight_kg::text AS "arrivalKg",
      t.driver_name AS "driverName", t.opened_at AS "openedAt"
    FROM weighbridge_transactions t
    JOIN parties p ON p.id = t.party_id JOIN items i ON i.id = t.item_id
    JOIN weighbridge_passes a ON a.transaction_id = t.id AND a.pass_no = 1
    WHERE t.status = 'arrival_done' ORDER BY a.captured_at, t.report_no`);
}

/** Pairs the plate seen at departure with a vehicle on site; falls back to the pick-list. */
export async function matchOnSite(plate: string | null | undefined, opts: { threshold?: number; tx?: Executor } = {}): Promise<MatchResult> {
  const executor = opts.tx ?? (db as unknown as Executor);
  const threshold = opts.threshold ?? (await loadWeighbridgeSettings(executor)).plateThreshold;
  const list = await listOnSite({ tx: executor });
  const entries: OnSiteEntry[] = list.map((r) => ({ id: r.id, reportNo: r.reportNo, plateFront: r.plateFront, plateRear: r.plateRear, openedAt: r.arrivedAt }));
  return matchOpenTransaction(plate, entries, threshold);
}

export interface TransactionFilters {
  q?: string; status?: TransactionStatus; type?: TransactionType; partyId?: string; itemId?: string;
  /** Visit history of one registry row. A visit keeps the driver as text, so a driver is matched on name and phone. */
  vehicleId?: string; driverId?: string;
  /** Anyone who opened, weighed or closed the visit. */
  operatorId?: string;
  /** Whether an operator changed something that was read: the weight, or a plate or text reading. */
  corrections?: boolean;
  /** Plant calendar days, YYYY-MM-DD, inclusive. */
  from?: string; to?: string;
}
export interface TransactionSummary {
  id: string; reportNo: string; type: TransactionType; status: TransactionStatus; partyId: string; partyNames: Names; itemId: string; itemNames: Names;
  plate: string | null; driverName: string | null; netKg: string | null; openedAt: Date; closedAt: Date | null;
}
const SORTS = { opened_at: 't.opened_at', closed_at: 't.closed_at', report_no: 't.report_no', net_kg: 't.net_kg', status: 't.status' } as const;
export type TransactionSort = keyof typeof SORTS;

/** True for a weighing (alias `cp`) whose weight or reading was corrected by a person. */
export const CORRECTED_PASS = sql.raw(`(cp.weight_source = 'ocr_corrected' OR EXISTS (SELECT 1 FROM ocr_confirmations oc WHERE oc.status = 'overridden' AND oc.reading_id IN (
  SELECT cp.scale_reading_id UNION ALL SELECT unnest(ARRAY[ci.plate_reading_id, ci.weight_reading_id, ci.text_reading_id]) FROM weighbridge_pass_images ci WHERE ci.pass_id = cp.id)))`);

/**
 * The conditions every list, export and report shares, so the same filters always pick the same visits.
 * Expects `weighbridge_transactions t` joined to `parties p`. `day` is the column the from/to days apply to.
 */
export function transactionWhere(filters: TransactionFilters, timeZone: string, day: 'opened_at' | 'closed_at' = 'opened_at'): SQL {
  const q = clean(filters.q) ? like(clean(filters.q)!) : null;
  const operator = filters.operatorId ?? null;
  const at = sql.raw(`(t.${day} AT TIME ZONE `);
  const corrected = sql`(EXISTS (SELECT 1 FROM weighbridge_passes cp WHERE cp.transaction_id = t.id AND ${CORRECTED_PASS})
    OR EXISTS (SELECT 1 FROM weighbridge_events ce WHERE ce.transaction_id = t.id AND ce.kind = 'weight_corrected'))`;
  return sql`
    (${q}::text IS NULL OR t.report_no ILIKE ${q} OR COALESCE(t.plate_front_confirmed, '') ILIKE ${q} OR COALESCE(t.plate_rear_confirmed, '') ILIKE ${q}
        OR COALESCE(t.driver_name, '') ILIKE ${q} OR COALESCE(t.reference_no, '') ILIKE ${q} OR p.names::text ILIKE ${q} OR p.code::text ILIKE ${q})
      AND (${filters.status ?? null}::text IS NULL OR t.status = ${filters.status ?? null})
      AND (${filters.type ?? null}::text IS NULL OR t.type = ${filters.type ?? null})
      AND (${filters.partyId ?? null}::uuid IS NULL OR t.party_id = ${filters.partyId ?? null}::uuid)
      AND (${filters.itemId ?? null}::uuid IS NULL OR t.item_id = ${filters.itemId ?? null}::uuid)
      AND (${filters.vehicleId ?? null}::uuid IS NULL OR t.vehicle_id = ${filters.vehicleId ?? null}::uuid)
      AND (${filters.driverId ?? null}::uuid IS NULL OR EXISTS (SELECT 1 FROM drivers d WHERE d.id = ${filters.driverId ?? null}::uuid
        AND lower(d.name) = lower(t.driver_name) AND COALESCE(d.phone, '') = COALESCE(t.driver_phone, '')))
      AND (${operator}::uuid IS NULL OR t.opened_by = ${operator}::uuid OR t.closed_by = ${operator}::uuid
        OR EXISTS (SELECT 1 FROM weighbridge_passes wp WHERE wp.transaction_id = t.id AND wp.operator_id = ${operator}::uuid))
      ${filters.corrections === undefined ? sql`` : filters.corrections ? sql`AND ${corrected}` : sql`AND NOT ${corrected}`}
      AND (${filters.from ?? null}::date IS NULL OR ${at}${timeZone})::date >= ${filters.from ?? null}::date)
      AND (${filters.to ?? null}::date IS NULL OR ${at}${timeZone})::date <= ${filters.to ?? null}::date)`;
}

export async function listTransactions(
  filters: TransactionFilters = {},
  opts: { limit?: number; offset?: number; sort?: TransactionSort; direction?: 'asc' | 'desc'; timeZone?: string; tx?: Executor } = {},
): Promise<{ rows: TransactionSummary[]; total: number }> {
  const executor = opts.tx ?? (db as unknown as Executor);
  const tz = opts.timeZone ?? serverEnv().DEFAULT_TIMEZONE;
  const where = sql`WHERE ${transactionWhere(filters, tz)}`;
  const order = sql.raw(`${SORTS[opts.sort ?? 'opened_at']} ${opts.direction === 'asc' ? 'ASC' : 'DESC'} NULLS LAST, t.report_no DESC`);
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const list = await rows<TransactionSummary>(executor, sql`
    SELECT t.id, t.report_no AS "reportNo", t.type, t.status, t.party_id AS "partyId", p.names AS "partyNames", t.item_id AS "itemId", i.names AS "itemNames",
      COALESCE(t.plate_front_confirmed, t.plate_rear_confirmed) AS plate, t.driver_name AS "driverName", t.net_kg::text AS "netKg", t.opened_at AS "openedAt", t.closed_at AS "closedAt"
    FROM weighbridge_transactions t JOIN parties p ON p.id = t.party_id JOIN items i ON i.id = t.item_id ${where}
    ORDER BY ${order} LIMIT ${limit} OFFSET ${Math.max(opts.offset ?? 0, 0)}`);
  const total = await one<{ n: string }>(executor, sql`SELECT count(*)::text AS n FROM weighbridge_transactions t JOIN parties p ON p.id = t.party_id ${where}`);
  return { rows: list, total: Number(total?.n ?? 0) };
}
