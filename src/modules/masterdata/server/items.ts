import { dec } from '@/lib/decimal';
import { normalizeItem } from '../lib/rules';
import { issuesToErrors, itemCreateSchema, type ItemInput, type ItemListQuery, type ItemPatch } from '../lib/schemas';
import { toData } from '../lib/csv';
import type { ItemData, ItemRecord } from '../lib/types';
import { MasterdataError } from './errors';
import { audit, dbArray, escapeLike, isReferenced, newId, one, rows, sql, throwFirst, type Ctx, type Executor } from './shared';
import { unitMap } from './units';

const ITEM_SELECT = sql`i.id, i.code::text AS code, i.names, i.type, i.category_id AS "categoryId", i.base_unit AS "baseUnit",
  i.allowed_units AS "allowedUnits", i.min_stock::text AS "minStock", i.batch_tracked AS "batchTracked", i.is_active AS "isActive", i.notes,
  i.grade, i.scrap_grade AS "scrapGrade", i.diameter_mm::text AS "diameterMm", i.kg_per_metre::text AS "kgPerMetre", i.kg_per_piece::text AS "kgPerPiece",
  i.standard_length_m::text AS "standardLengthM", i.bundle_pieces AS "bundlePieces", i.created_at::text AS "createdAt", i.updated_at::text AS "updatedAt"`;
export { ITEM_SELECT };

const SORTS = { code: sql`i.code`, name: sql`lower(i.names->>'en')`, type: sql`i.type`, updated: sql`i.updated_at` } as const;

export interface Page<T> { rows: T[]; total: number; page: number; pageSize: number }

export async function listItems(tx: Executor, q: ItemListQuery): Promise<Page<ItemRecord>> {
  const where = [sql`TRUE`];
  if (q.q) { const like = `%${escapeLike(q.q)}%`; where.push(sql`(i.code::text ILIKE ${like} OR i.names::text ILIKE ${like})`); }
  if (q.type) where.push(sql`i.type = ${q.type}`);
  if (q.categoryId) where.push(sql`i.category_id = ${q.categoryId}::uuid`);
  if (q.status !== 'all') where.push(sql`i.is_active = ${q.status === 'active'}`);
  const cond = sql.join(where, sql` AND `);
  const order = q.dir === 'desc' ? sql`DESC` : sql`ASC`;
  const total = Number((await one<{ n: string }>(tx, sql`SELECT count(*)::text AS n FROM items i WHERE ${cond}`))?.n ?? 0);
  const list = await rows<ItemRecord>(tx, sql`SELECT ${ITEM_SELECT} FROM items i WHERE ${cond} ORDER BY ${SORTS[q.sort]} ${order}, i.code ASC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`);
  return { rows: list, total, page: q.page, pageSize: q.pageSize };
}

export async function allItems(tx: Executor): Promise<ItemRecord[]> {
  return rows<ItemRecord>(tx, sql`SELECT ${ITEM_SELECT} FROM items i ORDER BY i.code`);
}

export async function getItem(tx: Executor, id: string): Promise<ItemRecord> {
  const r = await one<ItemRecord>(tx, sql`SELECT ${ITEM_SELECT} FROM items i WHERE i.id = ${id}::uuid`);
  if (!r) throw new MasterdataError('item_not_found', {}, 404);
  return r;
}

async function assertCategory(tx: Executor, categoryId: string | null) {
  if (!categoryId) return;
  const c = await one<{ isActive: boolean }>(tx, sql`SELECT is_active AS "isActive" FROM item_categories WHERE id = ${categoryId}::uuid`);
  if (!c) throw new MasterdataError('category_not_found', { field: 'categoryId' }, 422);
}

const writeColumns = (id: string, d: ItemData) => ({
  id, code: d.code, names: JSON.stringify(d.names), type: d.type, categoryId: d.categoryId, baseUnit: d.baseUnit, minStock: d.minStock, batchTracked: d.batchTracked,
  notes: d.notes, grade: d.grade, scrapGrade: d.scrapGrade, diameterMm: d.diameterMm, kgPerMetre: d.kgPerMetre, kgPerPiece: d.kgPerPiece,
  standardLengthM: d.standardLengthM, bundlePieces: d.bundlePieces,
});

/** Inserts an already validated item. Shared by the API and the CSV import. */
export async function insertItem(tx: Executor, data: ItemData, active = true): Promise<string> {
  const id = newId();
  const c = writeColumns(id, data);
  await tx.execute(sql`
    INSERT INTO items (id, code, names, type, category_id, base_unit, allowed_units, min_stock, batch_tracked, is_active, notes, grade, scrap_grade, diameter_mm, kg_per_metre, kg_per_piece, standard_length_m, bundle_pieces)
    VALUES (${c.id}::uuid, ${c.code}, ${c.names}::jsonb, ${c.type}, ${c.categoryId}::uuid, ${c.baseUnit}, ${dbArray(data.allowedUnits)}, ${c.minStock}::numeric, ${c.batchTracked}, ${active}, ${c.notes},
      ${c.grade}, ${c.scrapGrade}, ${c.diameterMm}::numeric, ${c.kgPerMetre}::numeric, ${c.kgPerPiece}::numeric, ${c.standardLengthM}::numeric, ${c.bundlePieces}::int)`);
  return id;
}

export async function updateItemRow(tx: Executor, id: string, data: ItemData, active?: boolean | null): Promise<void> {
  const c = writeColumns(id, data);
  await tx.execute(sql`
    UPDATE items SET code = ${c.code}, names = ${c.names}::jsonb, type = ${c.type}, category_id = ${c.categoryId}::uuid, base_unit = ${c.baseUnit},
      allowed_units = ${dbArray(data.allowedUnits)}, min_stock = ${c.minStock}::numeric, batch_tracked = ${c.batchTracked}, notes = ${c.notes}, grade = ${c.grade},
      scrap_grade = ${c.scrapGrade}, diameter_mm = ${c.diameterMm}::numeric, kg_per_metre = ${c.kgPerMetre}::numeric, kg_per_piece = ${c.kgPerPiece}::numeric,
      standard_length_m = ${c.standardLengthM}::numeric, bundle_pieces = ${c.bundlePieces}::int${active === null || active === undefined ? sql`` : sql`, is_active = ${active}`}
    WHERE id = ${id}::uuid`);
}

async function assertCodeFree(tx: Executor, code: string, exceptId?: string) {
  const dup = await one(tx, sql`SELECT 1 FROM items WHERE code = ${code} AND id <> ${exceptId ?? '00000000-0000-0000-0000-000000000000'}::uuid`);
  if (dup) throw new MasterdataError('code_taken', { field: 'code', code }, 409);
}

export async function createItem(tx: Executor, input: ItemInput, ctx: Ctx): Promise<ItemRecord> {
  const checked = itemCreateSchema.safeParse(input);
  if (!checked.success) throwFirst(issuesToErrors(checked.error));
  const { value, errors } = normalizeItem(checked.data!, await unitMap(tx));
  throwFirst(errors);
  const data = value!;
  await assertCodeFree(tx, data.code);
  await assertCategory(tx, data.categoryId);
  const id = await insertItem(tx, data);
  const created = await getItem(tx, id);
  await audit(tx, ctx, { action: 'masterdata.item.create', entityType: 'item', entityId: id, summary: { code: data.code }, after: toData(created) });
  return created;
}

export async function updateItem(tx: Executor, id: string, patch: ItemPatch, ctx: Ctx): Promise<ItemRecord> {
  const before = await getItem(tx, id);
  const merged: Record<string, unknown> = { ...toData(before) };
  for (const [k, v] of Object.entries(patch)) merged[k] = v;
  // A cleared field is sent as null; the schema treats absent and null alike.
  for (const k of Object.keys(merged)) if (merged[k] === null) delete merged[k];
  const checked = itemCreateSchema.safeParse(merged);
  if (!checked.success) throwFirst(issuesToErrors(checked.error));
  const { value, errors } = normalizeItem(checked.data!, await unitMap(tx));
  throwFirst(errors);
  const data = value!;
  if (data.code.toLowerCase() === before.code.toLowerCase()) data.code = before.code;
  if (JSON.stringify(data) === JSON.stringify(toData(before))) return before;
  if (data.code !== before.code) await assertCodeFree(tx, data.code, id);
  await assertCategory(tx, data.categoryId);
  const lockedChange = (['type', 'baseUnit'] as const).find((f) => data[f] !== before[f]);
  if (lockedChange && (await isReferenced(tx, 'items', id))) throw new MasterdataError('item_in_use', { field: lockedChange }, 409);
  await updateItemRow(tx, id, data);
  const after = await getItem(tx, id);
  await audit(tx, ctx, { action: 'masterdata.item.update', entityType: 'item', entityId: id, summary: { code: data.code }, before: toData(before), after: toData(after) });
  return after;
}

/** Items are switched off, never deleted. An item that still has stock stays active until the stock is gone. */
export async function deactivateItem(tx: Executor, id: string, active: boolean, ctx: Ctx): Promise<ItemRecord> {
  const before = await getItem(tx, id);
  if (before.isActive === active) return before;
  if (!active) {
    const stock = await one<{ qty: string }>(tx, sql`SELECT COALESCE(SUM(qty_base), 0)::text AS qty FROM stock_balances WHERE item_id = ${id}::uuid`);
    if (stock && !dec(stock.qty).isZero()) throw new MasterdataError('item_has_stock', { qty: stock.qty, unit: before.baseUnit }, 409);
  }
  await tx.execute(sql`UPDATE items SET is_active = ${active} WHERE id = ${id}::uuid`);
  const after = await getItem(tx, id);
  await audit(tx, ctx, { action: active ? 'masterdata.item.activate' : 'masterdata.item.deactivate', entityType: 'item', entityId: id, summary: { code: before.code }, before: { isActive: before.isActive }, after: { isActive: active } });
  return after;
}
