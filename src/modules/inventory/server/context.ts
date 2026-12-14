import { z } from 'zod';
import type { Unit } from '@/modules/masterdata/lib/convert';
import { DEFAULT_SETTINGS, InventoryError, SETTING_KEYS, type InventorySettings, type ItemType } from '../lib/types';
import { toBaseQuantity, type ItemUnitRules } from '../lib/units';
import { jsonb, one, rows, sql, type Executor } from './sql';

export interface ItemRow extends ItemUnitRules {
  id: string;
  code: string;
  names: Partial<Record<'en' | 'hi' | 'am' | 'om', string>>;
  type: ItemType;
  baseUnit: string;
  isActive: boolean;
  batchTracked: boolean;
  minStock: string | null;
}

export async function loadItem(tx: Executor, itemId: string): Promise<ItemRow> {
  const row = await one<Omit<ItemRow, 'kgPerMetre' | 'kgPerPiece' | 'standardLengthM' | 'bundlePieces'> & { kgPerMetre: string | null; kgPerPiece: string | null; standardLengthM: string | null; bundlePieces: number | null }>(tx, sql`
    SELECT id, code::text AS code, names, type, base_unit AS "baseUnit", allowed_units AS "allowedUnits", is_active AS "isActive",
      batch_tracked AS "batchTracked", min_stock AS "minStock", kg_per_metre AS "kgPerMetre", kg_per_piece AS "kgPerPiece",
      standard_length_m AS "standardLengthM", bundle_pieces AS "bundlePieces"
    FROM items WHERE id = ${itemId}::uuid`);
  if (!row) throw new InventoryError('item_not_found', {}, 404);
  return row;
}

export async function loadUnit(tx: Executor, code: string): Promise<Unit> {
  const row = await one<Unit>(tx, sql`
    SELECT u.code, u.dimension, c.factor::text AS factor FROM units u LEFT JOIN unit_conversions c ON c.from_unit = u.code WHERE u.code = ${code}`);
  if (!row) throw new InventoryError('unit_not_allowed');
  return row;
}

/** Entered quantity -> base quantity for this item, loading the unit rows. */
export async function resolveBase(tx: Executor, item: ItemRow, quantity: string, unitCode?: string) {
  const [from, base] = await Promise.all([loadUnit(tx, unitCode ?? item.baseUnit), loadUnit(tx, item.baseUnit)]);
  return { ...toBaseQuantity(quantity, from, base, item), enteredUnit: from.code, baseUnit: base.code, from, base };
}

const settingSchemas = {
  negativeStockPolicy: z.enum(['deny', 'warn', 'allow']),
  lotStrategy: z.enum(['fifo', 'explicit']),
  scrapRequiresWeighbridge: z.boolean(),
  quantityDecimals: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
};
/** Global inventory settings from app_settings; a missing or invalid value falls back to its default. */
export async function loadSettings(tx: Executor): Promise<InventorySettings> {
  const found = await rows<{ key: string; value: unknown }>(tx, sql`
    SELECT key, value FROM app_settings WHERE scope = 'global' AND key IN (SELECT jsonb_array_elements_text(${jsonb(Object.values(SETTING_KEYS))}))`);
  const result: InventorySettings = { ...DEFAULT_SETTINGS };
  for (const name of Object.keys(SETTING_KEYS) as (keyof typeof SETTING_KEYS)[]) {
    const raw = found.find((r) => r.key === SETTING_KEYS[name])?.value;
    const parsed = settingSchemas[name].safeParse(raw);
    if (parsed.success) (result as unknown as Record<string, unknown>)[name] = parsed.data;
  }
  return result;
}
