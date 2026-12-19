import type { z } from 'zod';
import type { categorySchema } from '../lib/schemas';
import type { CategoryRecord } from '../lib/types';
import { MasterdataError } from './errors';
import { audit, newId, one, rows, sql, type Ctx, type Executor } from './shared';

const SELECT = sql`id, names, is_active AS "isActive"`;

export async function listItemCategories(tx: Executor, status: 'active' | 'inactive' | 'all' = 'all'): Promise<CategoryRecord[]> {
  const where = status === 'all' ? sql`TRUE` : sql`is_active = ${status === 'active'}`;
  return rows<CategoryRecord>(tx, sql`SELECT ${SELECT} FROM item_categories WHERE ${where} ORDER BY lower(names->>'en')`);
}

export async function getItemCategory(tx: Executor, id: string): Promise<CategoryRecord> {
  const r = await one<CategoryRecord>(tx, sql`SELECT ${SELECT} FROM item_categories WHERE id = ${id}::uuid`);
  if (!r) throw new MasterdataError('category_not_found', {}, 404);
  return r;
}

async function assertNameFree(tx: Executor, en: string, exceptId?: string) {
  const dup = await one(tx, sql`SELECT 1 FROM item_categories WHERE lower(names->>'en') = lower(${en}) AND id <> ${exceptId ?? '00000000-0000-0000-0000-000000000000'}::uuid`);
  if (dup) throw new MasterdataError('category_exists', { name: en }, 409);
}

export async function createItemCategory(tx: Executor, input: z.output<typeof categorySchema>, ctx: Ctx): Promise<CategoryRecord> {
  await assertNameFree(tx, input.names.en);
  const id = newId();
  await tx.execute(sql`INSERT INTO item_categories (id, names) VALUES (${id}::uuid, ${JSON.stringify(input.names)}::jsonb)`);
  const created = await getItemCategory(tx, id);
  await audit(tx, ctx, { action: 'masterdata.category.create', entityType: 'item_category', entityId: id, after: created });
  return created;
}

export async function updateItemCategory(tx: Executor, id: string, input: z.output<typeof categorySchema>, ctx: Ctx): Promise<CategoryRecord> {
  const before = await getItemCategory(tx, id);
  await assertNameFree(tx, input.names.en, id);
  await tx.execute(sql`UPDATE item_categories SET names = ${JSON.stringify(input.names)}::jsonb WHERE id = ${id}::uuid`);
  const after = await getItemCategory(tx, id);
  if (JSON.stringify(before.names) !== JSON.stringify(after.names)) await audit(tx, ctx, { action: 'masterdata.category.update', entityType: 'item_category', entityId: id, before, after });
  return after;
}

/** Categories are only switched off; items keep pointing at them. */
export async function setItemCategoryActive(tx: Executor, id: string, active: boolean, ctx: Ctx): Promise<CategoryRecord> {
  const before = await getItemCategory(tx, id);
  if (before.isActive === active) return before;
  await tx.execute(sql`UPDATE item_categories SET is_active = ${active} WHERE id = ${id}::uuid`);
  const after = await getItemCategory(tx, id);
  await audit(tx, ctx, { action: active ? 'masterdata.category.activate' : 'masterdata.category.deactivate', entityType: 'item_category', entityId: id, before: { isActive: before.isActive }, after: { isActive: active } });
  return after;
}
