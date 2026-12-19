import { unitCreateSchema, unitPatchSchema } from '../lib/schemas';
import { BASE_UNIT_OF, type UnitRecord } from '../lib/types';
import type { Names } from '../lib/names';
import { MasterdataError } from './errors';
import { audit, one, rows, sql, type Ctx, type Executor } from './shared';
import type { z } from 'zod';

const UNIT_SELECT = sql`u.code, u.names, u.dimension, u.is_system AS "isSystem", c.factor::text AS factor`;

const clean = (r: UnitRecord): UnitRecord => ({ ...r, factor: r.factor === null ? null : trimFactor(r.factor) });
/** numeric(24,12) comes back with 12 decimals; show the shortest exact text. */
const trimFactor = (f: string) => (f.includes('.') ? f.replace(/0+$/, '').replace(/\.$/, '') : f);

export async function listUnits(tx: Executor): Promise<UnitRecord[]> {
  const list = await rows<UnitRecord>(tx, sql`SELECT ${UNIT_SELECT} FROM units u LEFT JOIN unit_conversions c ON c.from_unit = u.code ORDER BY u.dimension, u.is_system DESC, u.code`);
  return list.map(clean);
}
export const unitMap = async (tx: Executor): Promise<Map<string, UnitRecord>> => new Map((await listUnits(tx)).map((u) => [u.code, u]));

async function getUnit(tx: Executor, code: string): Promise<UnitRecord> {
  const r = await one<UnitRecord>(tx, sql`SELECT ${UNIT_SELECT} FROM units u LEFT JOIN unit_conversions c ON c.from_unit = u.code WHERE u.code = ${code}`);
  if (!r) throw new MasterdataError('unit_not_found', { unit: code }, 404);
  return clean(r);
}

/** Adds a unit and its conversion to the base unit of its dimension (kg, pcs or m). Units are never deleted. */
export async function createUnit(tx: Executor, input: z.output<typeof unitCreateSchema>, ctx: Ctx): Promise<UnitRecord> {
  if (await one(tx, sql`SELECT 1 FROM units WHERE code = ${input.code}`)) throw new MasterdataError('unit_exists', { unit: input.code }, 409);
  await tx.execute(sql`INSERT INTO units (code, names, dimension, is_system) VALUES (${input.code}, ${JSON.stringify(input.names)}::jsonb, ${input.dimension}, false)`);
  await tx.execute(sql`INSERT INTO unit_conversions (from_unit, to_unit, factor) VALUES (${input.code}, ${BASE_UNIT_OF[input.dimension]}, ${input.factor}::numeric)`);
  const created = await getUnit(tx, input.code);
  await audit(tx, ctx, { action: 'masterdata.unit.create', entityType: 'unit', entityId: input.code, after: created });
  return created;
}

/** Changes how many base units one unit is. Seeded units keep their factor (a tonne is always 1000 kg). */
export async function setConversion(tx: Executor, code: string, factor: string, ctx: Ctx): Promise<UnitRecord> {
  const before = await getUnit(tx, code);
  if (before.isSystem) throw new MasterdataError('system_unit_locked', { unit: code }, 409);
  await tx.execute(sql`UPDATE unit_conversions SET factor = ${factor}::numeric WHERE from_unit = ${code}`);
  const after = await getUnit(tx, code);
  if (before.factor !== after.factor) await audit(tx, ctx, { action: 'masterdata.unit.conversion', entityType: 'unit', entityId: code, before: { factor: before.factor }, after: { factor: after.factor } });
  return after;
}

/** Names may be completed or corrected for any unit, system units included. */
export async function setUnitNames(tx: Executor, code: string, names: Names, ctx: Ctx): Promise<UnitRecord> {
  const before = await getUnit(tx, code);
  await tx.execute(sql`UPDATE units SET names = ${JSON.stringify(names)}::jsonb WHERE code = ${code}`);
  const after = await getUnit(tx, code);
  if (JSON.stringify(before.names) !== JSON.stringify(after.names)) await audit(tx, ctx, { action: 'masterdata.unit.update', entityType: 'unit', entityId: code, before: { names: before.names }, after: { names: after.names } });
  return after;
}

export async function updateUnit(tx: Executor, code: string, patch: z.output<typeof unitPatchSchema>, ctx: Ctx): Promise<UnitRecord> {
  let unit = await getUnit(tx, code);
  if (patch.factor !== undefined) unit = await setConversion(tx, code, patch.factor, ctx);
  if (patch.names !== undefined) unit = await setUnitNames(tx, code, patch.names, ctx);
  return unit;
}
