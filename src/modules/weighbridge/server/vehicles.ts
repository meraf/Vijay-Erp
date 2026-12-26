import { db } from '@/db/client';
import { newId } from '@/lib/ids';
import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { clean, like } from '@/modules/batches/server/util';
import type { Names } from '@/modules/masterdata/lib/names';
import { PERMISSION, WeighbridgeError, type DriverSort, type DriverStatus, type VehicleSort } from '../lib/constants';
import { plateKey } from '../lib/match';
import { driverSchema, vehicleSchema } from '../lib/schema';
import { iso, need, type Ctx } from './common';

export interface VehicleRow {
  id: string; plateNormalized: string; plateDisplay: string; vehicleType: string | null; defaultPartyId: string | null;
  notes: string | null; lastSeenAt: Date | null; visits: number; partyCode: string | null; partyNames: Names | null;
}
const VEHICLE_COLS = sql.raw(`v.id, v.plate_normalized AS "plateNormalized", v.plate_display AS "plateDisplay", v.vehicle_type AS "vehicleType",
  v.default_party_id AS "defaultPartyId", v.notes, v.last_seen_at AS "lastSeenAt",
  (SELECT p.code::text FROM parties p WHERE p.id = v.default_party_id) AS "partyCode",
  (SELECT p.names FROM parties p WHERE p.id = v.default_party_id) AS "partyNames",
  (SELECT count(*)::int FROM weighbridge_transactions t WHERE t.vehicle_id = v.id AND t.status = 'closed') AS visits`);

export function validPlate(raw: string): string {
  const key = plateKey(raw);
  if (!/^[A-Z0-9]{2,20}$/.test(key)) throw new WeighbridgeError('plate_invalid', { plate: raw });
  return key;
}

/** Finds or creates the vehicle for a confirmed plate and stamps when it was last seen. */
export async function ensureVehicle(tx: Executor, plate: string, now: Date): Promise<{ id: string; plateDisplay: string }> {
  const key = validPlate(plate);
  const row = await one<{ id: string; plateDisplay: string }>(tx, sql`
    INSERT INTO vehicles (id, plate_normalized, plate_display, last_seen_at) VALUES (${newId()}::uuid, ${key}, ${key}, ${iso(now)}::timestamptz)
    ON CONFLICT (plate_normalized) DO UPDATE SET last_seen_at = GREATEST(vehicles.last_seen_at, EXCLUDED.last_seen_at)
    RETURNING id, plate_display AS "plateDisplay"`);
  return row!;
}

export interface VehicleFilters { q?: string; partyId?: string }
const VEHICLE_ORDER: Record<VehicleSort, string> = { last_seen: 'v.last_seen_at', plate: 'v.plate_normalized', visits: 'visits' };

export async function listVehicles(filters: VehicleFilters = {}, opts: { limit?: number; offset?: number; sort?: VehicleSort; direction?: 'asc' | 'desc'; tx?: Executor } = {}): Promise<{ rows: VehicleRow[]; total: number }> {
  const executor = opts.tx ?? (db as unknown as Executor);
  const q = filters.q?.trim() ? like(plateKey(filters.q) || filters.q.trim()) : null;
  const where = sql`WHERE (${q}::text IS NULL OR v.plate_normalized ILIKE ${q} OR v.plate_display ILIKE ${q} OR COALESCE(v.notes, '') ILIKE ${q}) AND (${filters.partyId ?? null}::uuid IS NULL OR v.default_party_id = ${filters.partyId ?? null}::uuid)`;
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const order = sql.raw(`${VEHICLE_ORDER[opts.sort ?? 'last_seen']} ${opts.direction === 'asc' ? 'ASC' : 'DESC'} NULLS LAST, v.plate_normalized`);
  const list = await rows<VehicleRow>(executor, sql`SELECT ${VEHICLE_COLS} FROM vehicles v ${where} ORDER BY ${order} LIMIT ${limit} OFFSET ${Math.max(opts.offset ?? 0, 0)}`);
  const total = await one<{ n: string }>(executor, sql`SELECT count(*)::text AS n FROM vehicles v ${where}`);
  return { rows: list, total: Number(total?.n ?? 0) };
}
export const getVehicle = (id: string, opts: { tx?: Executor } = {}) =>
  one<VehicleRow>(opts.tx ?? (db as unknown as Executor), sql`SELECT ${VEHICLE_COLS} FROM vehicles v WHERE v.id = ${id}::uuid`);

/** Registers a vehicle ahead of its first visit, or edits one (type, usual party, notes). */
export async function saveVehicle(tx: Executor, raw: unknown, ctx: Ctx, ports: LedgerPorts = sqlPorts): Promise<VehicleRow> {
  need(ctx.actor, PERMISSION.operate);
  const parsed = vehicleSchema.safeParse(raw);
  if (!parsed.success) throw new WeighbridgeError('invalid_input', { issues: parsed.error.issues.map((i) => i.path.join('.')) });
  const v = parsed.data;
  const key = validPlate(v.plate);
  const now = ctx.now ?? new Date();
  if (v.defaultPartyId) {
    const party = await one<{ id: string }>(tx, sql`SELECT id FROM parties WHERE id = ${v.defaultPartyId}::uuid`);
    if (!party) throw new WeighbridgeError('party_not_found', {}, 404);
  }
  type Snapshot = { plate: string; vehicleType: string | null; defaultPartyId: string | null; notes: string | null };
  const snapshot = sql.raw(`plate_normalized AS plate, vehicle_type AS "vehicleType", default_party_id AS "defaultPartyId", notes`);
  const before = v.id
    ? await one<Snapshot>(tx, sql`SELECT ${snapshot} FROM vehicles WHERE id = ${v.id}::uuid FOR UPDATE`)
    : await one<Snapshot>(tx, sql`SELECT ${snapshot} FROM vehicles WHERE plate_normalized = ${key}`);
  const notes = clean(v.notes);
  const after: Snapshot = { plate: key, vehicleType: v.vehicleType ?? null, defaultPartyId: v.defaultPartyId ?? null, notes };
  let id: string;
  if (v.id) {
    if (!before) throw new WeighbridgeError('vehicle_not_found', {}, 404);
    if (before.plate !== key) {
      // Past visits and their reports carry the old plate, so only an unused registration can be corrected.
      const used = await one<{ id: string }>(tx, sql`SELECT id FROM weighbridge_transactions WHERE vehicle_id = ${v.id}::uuid LIMIT 1`);
      if (used) throw new WeighbridgeError('plate_locked', {}, 409);
      const other = await one<{ id: string }>(tx, sql`SELECT id FROM vehicles WHERE plate_normalized = ${key}`);
      if (other) throw new WeighbridgeError('vehicle_exists', { plate: key }, 409);
    }
    await tx.execute(sql`UPDATE vehicles SET plate_normalized = ${key}, plate_display = ${key}, vehicle_type = ${after.vehicleType}, default_party_id = ${after.defaultPartyId}::uuid, notes = ${notes} WHERE id = ${v.id}::uuid`);
    id = v.id;
  } else {
    const conflict = v.createOnly
      ? sql`DO NOTHING`
      : sql`DO UPDATE SET vehicle_type = EXCLUDED.vehicle_type, default_party_id = EXCLUDED.default_party_id, notes = EXCLUDED.notes`;
    const row = await one<{ id: string }>(tx, sql`
      INSERT INTO vehicles (id, plate_normalized, plate_display, vehicle_type, default_party_id, notes)
      VALUES (${newId()}::uuid, ${key}, ${key}, ${after.vehicleType}, ${after.defaultPartyId}::uuid, ${notes})
      ON CONFLICT (plate_normalized) ${conflict}
      RETURNING id`);
    if (!row) throw new WeighbridgeError('vehicle_exists', { plate: key }, 409);
    id = row.id;
  }
  await ports.writeAudit(tx, {
    action: before ? 'weighbridge.vehicle.update' : 'weighbridge.vehicle.create', entityType: 'vehicle', entityId: id,
    summary: { plate: key }, before: before ?? undefined, after, actor: ctx.actor, at: now,
  });
  return (await getVehicle(id, { tx }))!;
}

export interface DriverRow { id: string; name: string; phone: string | null; idNote: string | null; isActive: boolean; lastSeenAt: Date | null }
const DRIVER_COLS = sql.raw(`id, name, phone, id_note AS "idNote", is_active AS "isActive", last_seen_at AS "lastSeenAt"`);

export interface DriverFilters { q?: string; status?: DriverStatus; includeInactive?: boolean }
const DRIVER_ORDER: Record<DriverSort, string> = { last_seen: 'last_seen_at', name: 'lower(name)' };

function driverWhere(filters: DriverFilters) {
  const q = filters.q?.trim() ? like(filters.q.trim()) : null;
  const status = filters.status ?? (filters.includeInactive ? 'all' : 'active');
  return sql`WHERE (${q}::text IS NULL OR name ILIKE ${q} OR COALESCE(phone, '') ILIKE ${q}) AND (${status}::text = 'all' OR is_active = (${status}::text = 'active'))`;
}

export async function listDrivers(opts: DriverFilters & { sort?: DriverSort; direction?: 'asc' | 'desc'; limit?: number; offset?: number; tx?: Executor } = {}): Promise<DriverRow[]> {
  const order = sql.raw(`${DRIVER_ORDER[opts.sort ?? 'last_seen']} ${opts.direction === 'asc' ? 'ASC' : 'DESC'} NULLS LAST, name, id`);
  return rows<DriverRow>(opts.tx ?? (db as unknown as Executor), sql`
    SELECT ${DRIVER_COLS} FROM drivers ${driverWhere(opts)}
    ORDER BY ${order} LIMIT ${Math.min(Math.max(opts.limit ?? 50, 1), 200)} OFFSET ${Math.max(opts.offset ?? 0, 0)}`);
}

export async function countDrivers(filters: DriverFilters = {}, opts: { tx?: Executor } = {}): Promise<number> {
  const total = await one<{ n: string }>(opts.tx ?? (db as unknown as Executor), sql`SELECT count(*)::text AS n FROM drivers ${driverWhere(filters)}`);
  return Number(total?.n ?? 0);
}

/** Creates or edits a driver in the reusable list. */
export async function saveDriver(tx: Executor, raw: unknown, ctx: Ctx, ports: LedgerPorts = sqlPorts): Promise<DriverRow> {
  need(ctx.actor, PERMISSION.operate);
  const parsed = driverSchema.safeParse(raw);
  if (!parsed.success) throw new WeighbridgeError('invalid_input', { issues: parsed.error.issues.map((i) => i.path.join('.')) });
  const d = parsed.data;
  const now = ctx.now ?? new Date();
  const id = d.id ?? newId();
  type Snapshot = { name: string; phone: string | null; isActive: boolean; idNote: string | null };
  const before = d.id
    ? await one<Snapshot>(tx, sql`SELECT name, phone, is_active AS "isActive", id_note AS "idNote" FROM drivers WHERE id = ${d.id}::uuid FOR UPDATE`)
    : null;
  if (d.id && !before) throw new WeighbridgeError('driver_not_found', {}, 404);
  const same = await one<{ id: string }>(tx, sql`SELECT id FROM drivers WHERE lower(name) = lower(${d.name}) AND COALESCE(phone, '') = COALESCE(${d.phone}::text, '') AND id <> ${id}::uuid`);
  if (same) throw new WeighbridgeError('driver_exists', {}, 409);
  if (d.id) {
    await tx.execute(sql`UPDATE drivers SET name = ${d.name}, phone = ${d.phone}, id_note = ${d.idNote}, is_active = ${d.isActive} WHERE id = ${id}::uuid`);
  } else {
    await tx.execute(sql`INSERT INTO drivers (id, name, phone, id_note, is_active) VALUES (${id}::uuid, ${d.name}, ${d.phone}, ${d.idNote}, ${d.isActive})`);
  }
  // The ID note itself stays out of the permanent log; only the fact that it changed is recorded.
  await ports.writeAudit(tx, {
    action: d.id ? 'weighbridge.driver.update' : 'weighbridge.driver.create', entityType: 'driver', entityId: id, summary: { name: d.name },
    before: before ? { name: before.name, phone: before.phone, isActive: before.isActive } : undefined,
    after: { name: d.name, phone: d.phone, isActive: d.isActive, ...(before && (before.idNote ?? null) !== d.idNote ? { idNoteChanged: true } : {}) },
    actor: ctx.actor, at: now,
  });
  return (await one<DriverRow>(tx, sql`SELECT ${DRIVER_COLS} FROM drivers WHERE id = ${id}::uuid`))!;
}

/** Remembers a driver typed in at the gate so the next visit can pick them from the list. */
export async function rememberDriver(tx: Executor, name: string | null, phone: string | null, now: Date): Promise<void> {
  if (!name) return;
  await tx.execute(sql`
    INSERT INTO drivers (id, name, phone, last_seen_at) VALUES (${newId()}::uuid, ${name}, ${phone}, ${iso(now)}::timestamptz)
    ON CONFLICT (lower(name), COALESCE(phone, '')) DO UPDATE SET last_seen_at = EXCLUDED.last_seen_at`);
}
