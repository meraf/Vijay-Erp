import { cmp, dec, toDb } from '@/lib/decimal';
import { convertQuantity, type ItemFactors, type Unit } from '@/modules/masterdata/lib/convert';
import { InventoryError } from './types';

export interface ItemUnitRules extends ItemFactors { allowedUnits: string[] }

/** Entered quantity and unit -> quantity in the item's base unit (3 decimals), or an InventoryError. */
export function toBaseQuantity(quantity: string, from: Unit, base: Unit, item: ItemUnitRules): { qtyBase: string; enteredQty: string } {
  let entered;
  try { entered = dec(quantity); } catch { throw new InventoryError('invalid_input'); }
  if (entered.lte(0)) throw new InventoryError('invalid_input');
  if (entered.decimalPlaces() > 3) throw new InventoryError('too_many_decimals');
  if (from.code !== base.code && item.allowedUnits.length > 0 && !item.allowedUnits.includes(from.code)) throw new InventoryError('unit_not_allowed');
  let qtyBase: string;
  try {
    qtyBase = convertQuantity(quantity, from, base, item);
  } catch (error) {
    if (error instanceof RangeError && error.message === 'no_conversion') throw new InventoryError('no_conversion');
    throw error;
  }
  if (cmp(qtyBase, '0') <= 0) throw new InventoryError('quantity_too_small');
  return { qtyBase, enteredQty: toDb(entered) };
}
