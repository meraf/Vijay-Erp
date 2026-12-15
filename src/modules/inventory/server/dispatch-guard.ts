/**
 * Dispatch guards: checks that must pass before stock leaves the plant.
 *
 * Designed integration point. A guard is `{ key, check }`; `check` returns the violations it finds (empty = fine).
 * `assertDispatchable` runs every guard in `dispatchGuards` and throws one `dispatch_blocked` error that lists all violations.
 * Chapter 6 registers the availability guard; Chapter 7 adds the batch-release guard (finished product leaves only from a released batch).
 * Weighbridge dispatch (Chapter 11) and the dispatch screen call `assertDispatchable` before `postStockMovement`,
 * and `afterDispatch` after it, in the same transaction, so batch statuses follow what was shipped.
 */
import { cmp, dec, toDb } from '@/lib/decimal';
import { syncDispatchStatus } from '@/modules/batches/server/dispatch-sync';
import { batchReleaseGuard } from '@/modules/batches/server/guard';
import { InventoryError, type Actor, type InventorySettings } from '../lib/types';
import { loadItem, loadSettings, resolveBase } from './context';
import { getStockOnHand } from './ledger';
import type { Executor } from './sql';

/** `batchId` omitted or null means the unbatched stock of the item. */
export interface DispatchLine { itemId: string; quantity: string; unit?: string; batchId?: string | null }
export interface NormalizedDispatchLine { itemId: string; batchId: string | null; qtyBase: string; baseUnit: string }
export interface DispatchViolation { guard: string; code: string; itemId: string; batchId: string | null; params: Record<string, string> }
export interface DispatchGuard {
  key: string;
  check(tx: Executor, lines: NormalizedDispatchLine[], settings: InventorySettings): Promise<DispatchViolation[]>;
}

const availability: DispatchGuard = {
  key: 'availability',
  async check(tx, lines, settings) {
    if (settings.negativeStockPolicy !== 'deny') return [];
    const wanted = new Map<string, NormalizedDispatchLine>();
    for (const line of lines) {
      const key = `${line.itemId}|${line.batchId ?? ''}`;
      const seen = wanted.get(key);
      wanted.set(key, seen ? { ...seen, qtyBase: toDb(dec(seen.qtyBase).plus(line.qtyBase)) } : line);
    }
    const violations: DispatchViolation[] = [];
    for (const line of wanted.values()) {
      const available = await getStockOnHand(line.itemId, { batchId: line.batchId, tx });
      if (cmp(available, line.qtyBase) < 0) {
        violations.push({ guard: 'availability', code: 'insufficient_stock', itemId: line.itemId, batchId: line.batchId, params: { available, requested: line.qtyBase, unit: line.baseUnit } });
      }
    }
    return violations;
  },
};

export const dispatchGuards: DispatchGuard[] = [availability, batchReleaseGuard];

export async function assertDispatchable(tx: Executor, lines: DispatchLine[]): Promise<void> {
  const settings = await loadSettings(tx);
  const normalized: NormalizedDispatchLine[] = [];
  for (const line of lines) {
    const item = await loadItem(tx, line.itemId);
    const { qtyBase, baseUnit } = await resolveBase(tx, item, line.quantity, line.unit);
    normalized.push({ itemId: item.id, batchId: line.batchId ?? null, qtyBase, baseUnit });
  }
  const violations: DispatchViolation[] = [];
  for (const guard of dispatchGuards) violations.push(...(await guard.check(tx, normalized, settings)));
  if (violations.length > 0) throw new InventoryError('dispatch_blocked', { violations }, 409);
}

/** What `afterDispatch` needs to know about a posted movement (a `StockMovement` fits). */
export interface PostedMovementRef { kind: string; batchId: string | null }

/**
 * Call after posting dispatch movements (or reversing one), inside the same transaction.
 * Moves each affected batch to `partially_dispatched`, `dispatched`, or back to `released`, from what was really shipped.
 */
export async function afterDispatch(tx: Executor, movements: readonly PostedMovementRef[], ctx: { actor: Actor; now?: Date }): Promise<void> {
  const batchIds = movements.filter((m) => m.batchId && (m.kind === 'dispatch' || m.kind === 'reversal')).map((m) => m.batchId!);
  await syncDispatchStatus(tx, batchIds, ctx);
}
