import { db } from '@/db/client';
import { newId } from '@/lib/ids';
import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { clean, like } from '@/modules/batches/server/util';
import { PERMISSION, WeighbridgeError } from '../lib/constants';
import { plateKey } from '../lib/match';
import { driverSchema, vehicleSchema } from '../lib/schema';
import { iso, need, type Ctx } from './common';

export interface VehicleRow {
  id: string; plateNormalized: string; plateDisplay: string; vehicleType: string | null; defaultPartyId: string | null;
  notes: string | null; lastSeenAt: Date | null; visits: number;
}
const VEHICLE_COLS = sql.raw(`v.id, v.plate_normalized AS "plateNormalized", v.plate_display AS "plateDisplay", v.vehicle_type AS "vehicleType",
  v.default_party_id AS "defaultPartyId", v.notes, v.last_seen_at AS "lastSeenAt",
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
export async function listVehicles(filters: VehicleFilters = {}, opts: { limit?: number; offset?: number; tx?: Executor } = {}): Promise<{ rows: VehicleRow[]; total: number }> {
  const executor = opts.tx ?? (db as unknown as Executor);
  const q = filters.q?.trim() ? like(plateKey(filters.q) || filters.q.trim()) : null;
  const where = sql`WHERE (${q}::text IS NULL OR v.plate_normalized ILIKE ${q} OR v.plate_display ILIKE ${q} OR COALESCE(v.notes, '') ILIKE ${q}) AND (${filters.partyId ?? null}::uuid IS NULL OR v.default_party_id = ${filters.partyId ?? null}::uuid)`;
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const list = await rows<VehicleRow>(executor, sql`SELECT ${VEHICLE_COLS} FROM vehicles v ${where} ORDER BY v.last_seen_at DESC NULLS LAST, v.plate_normalized LIMIT ${limit} OFFSET ${Math.max(opts.offset ?? 0, 0)}`);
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
  const before = await one<{ id: string }>(tx, sql`SELECT id FROM vehicles WHERE plate_normalized = ${key}`);
  const row = await one<{ id: string }>(tx, sql`
    INSERT INTO vehicles (id, plate_normalized, plate_display, vehicle_type, default_party_id, notes)
    VALUES (${newId()}::uuid, ${key}, ${key}, ${v.vehicleType ?? null}, ${v.defaultPartyId ?? null}::uuid, ${clean(v.notes)})
    ON CONFLICT (plate_normalized) DO UPDATE SET vehicle_type = EXCLUDED.vehicle_type, default_party_id = EXCLUDED.default_party_id, notes = EXCLUDED.notes
    RETURNING id`);
  await ports.writeAudit(tx, { action: before ? 'weighbridge.vehicle.update' : 'weighbridge.vehicle.create', entityType: 'vehicle', entityId: row!.id, summary: { plate: key }, actor: ctx.actor, at: now });
  return (await getVehicle(row!.id, { tx }))!;
}

export interface DriverRow { id: string; name: string; phone: string | null; idNote: string | null; isActive: boolean; lastSeenAt: Date | null }
const DRIVER_COLS = sql.raw(`id, name, phone, id_note AS "idNote", is_active AS "isActive", last_seen_at AS "lastSeenAt"`);

export async function listDrivers(opts: { q?: string; includeInactive?: boolean; limit?: number; tx?: Executor } = {}): Promise<DriverRow[]> {
  const q = opts.q?.trim() ? like(opts.q.trim()) : null;
  return rows<DriverRow>(opts.tx ?? (db as unknown as Executor), sql`
    SELECT ${DRIVER_COLS} FROM drivers WHERE (${q}::text IS NULL OR name ILIKE ${q} OR COALESCE(phone, '') ILIKE ${q}) AND (${opts.includeInactive ?? false} OR is_active)
    ORDER BY last_seen_at DESC NULLS LAST, name LIMIT ${Math.min(Math.max(opts.limit ?? 50, 1), 200)}`);
}

/** Creates or edits a driver in the reusable list. */
export async function saveDriver(tx: Executor, raw: unknown, ctx: Ctx, ports: LedgerPorts = sqlPorts): Promise<DriverRow> {
  need(ctx.actor, PERMISSION.operate);
  const parsed = driverSchema.safeParse(raw);
  if (!parsed.success) throw new WeighbridgeError('invalid_input', { issues: parsed.error.issues.map((i) => i.path.join('.')) });
  const d = parsed.data;
  const now = ctx.now ?? new Date();
  const id = d.id ?? newId();
  if (d.id) {
    const found = await one<{ id: string }>(tx, sql`SELECT id FROM drivers WHERE id = ${d.id}::uuid`);
    if (!found) throw new WeighbridgeError('driver_not_found', {}, 404);
    await tx.execute(sql`UPDATE drivers SET name = ${d.name}, phone = ${d.phone}, id_note = ${d.idNote}, is_active = ${d.isActive} WHERE id = ${id}::uuid`);
  } else {
    const same = await one<{ id: string }>(tx, sql`SELECT id FROM drivers WHERE lower(name) = lower(${d.name}) AND COALESCE(phone, '') = COALESCE(${d.phone}::text, '')`);
    if (same) throw new WeighbridgeError('driver_exists', {}, 409);
    await tx.execute(sql`INSERT INTO drivers (id, name, phone, id_note, is_active) VALUES (${id}::uuid, ${d.name}, ${d.phone}, ${d.idNote}, ${d.isActive})`);
  }
  await ports.writeAudit(tx, { action: d.id ? 'weighbridge.driver.update' : 'weighbridge.driver.create', entityType: 'driver', entityId: id, summary: { name: d.name }, actor: ctx.actor, at: now });
  return (await one<DriverRow>(tx, sql`SELECT ${DRIVER_COLS} FROM drivers WHERE id = ${id}::uuid`))!;
}

/** Remembers a driver typed in at the gate so the next visit can pick them from the list. */
export async function rememberDriver(tx: Executor, name: string | null, phone: string | null, now: Date): Promise<void> {
  if (!name) return;
  await tx.execute(sql`
    INSERT INTO drivers (id, name, phone, last_seen_at) VALUES (${newId()}::uuid, ${name}, ${phone}, ${iso(now)}::timestamptz)
    ON CONFLICT (lower(name), COALESCE(phone, '')) DO UPDATE SET last_seen_at = EXCLUDED.last_seen_at`);
}
