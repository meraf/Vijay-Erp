import { add, cmp, dec, sub, toDb } from '@/lib/decimal';
import { InventoryError } from './types';

export interface OpenLot { id: string; lotNo: string; receivedAt: Date | string; remaining: string }
export interface Allocation { lotId: string | null; quantity: string }
export interface LotPick { lotId: string; quantity: string }

const time = (d: Date | string) => new Date(d).getTime();
/** Oldest first; lot number and id make the order total, so replays give the same answer. */
export const fifoOrder = (a: OpenLot, b: OpenLot) =>
  time(a.receivedAt) - time(b.receivedAt) || (a.lotNo < b.lotNo ? -1 : a.lotNo > b.lotNo ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Takes `quantity` from the oldest lots. Whatever the lots cannot cover is returned as `unallocated`. */
export function allocateFifo(lots: OpenLot[], quantity: string): { allocations: Allocation[]; unallocated: string } {
  let left = dec(quantity);
  const allocations: Allocation[] = [];
  for (const lot of [...lots].sort(fifoOrder)) {
    if (left.lte(0)) break;
    const available = dec(lot.remaining);
    if (available.lte(0)) continue;
    const take = left.lt(available) ? left : available;
    allocations.push({ lotId: lot.id, quantity: toDb(take) });
    left = left.minus(take);
  }
  return { allocations, unallocated: toDb(left) };
}

/** Validates explicit picks (already in base units): known lots, enough left in each, total equal to `quantity`. */
export function allocateExplicit(lots: OpenLot[], picks: LotPick[], quantity: string, unit = ''): Allocation[] {
  const byId = new Map(lots.map((l) => [l.id, l]));
  const taken = new Map<string, string>();
  let total = dec('0');
  for (const pick of picks) {
    const lot = byId.get(pick.lotId);
    if (!lot) throw new InventoryError('lot_not_found');
    if (cmp(pick.quantity, '0') <= 0) throw new InventoryError('invalid_input');
    const sum = add(taken.get(pick.lotId) ?? '0', pick.quantity);
    if (cmp(sum, lot.remaining) > 0) throw new InventoryError('lot_insufficient', { available: toDb(sub(lot.remaining, taken.get(pick.lotId) ?? '0')), unit });
    taken.set(pick.lotId, toDb(sum));
    total = total.plus(pick.quantity);
  }
  if (!total.eq(quantity)) throw new InventoryError('picks_mismatch');
  return [...taken].map(([lotId, q]) => ({ lotId, quantity: q }));
}
