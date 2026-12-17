import { cmp } from '@/lib/decimal';
import { BUYABLE_ITEM_TYPES, SELLABLE_ITEM_TYPES, SOURCE_TYPE, WeighbridgeError, type TransactionType } from './constants';
import type { AllocationLine } from './allocation';

export interface StockPlanInput {
  transactionId: string;
  reportNo: string;
  type: TransactionType;
  itemId: string;
  itemType: string;
  batchTracked: boolean;
  partyId: string;
  netKg: string;
  allocations: AllocationLine[];
}
export interface PlannedLine {
  kind: 'receipt' | 'dispatch';
  itemId: string;
  quantity: string;
  unit: 'kg';
  batchId: string | null;
  partyId: string;
  sourceType: typeof SOURCE_TYPE;
  sourceId: string;
  /** The lot of a receipt is numbered with the report number so the lot and the report find each other. */
  lotNo: string | null;
  supplierLotNo: string | null;
  notes: string;
}

/**
 * What the close posts to the stock ledger, decided from the transaction alone (no database).
 * Buy: one receipt of the net weight, lot number = report number.
 * Sell scrap or raw material: one dispatch of the net weight from the unbatched stock.
 * Sell finished product: one dispatch per allocation, each against its batch (a product that is not batch-tracked takes one line for the net weight).
 * A net of zero posts nothing.
 */
export function planStock(input: StockPlanInput): { kind: 'receipt' | 'dispatch'; lines: PlannedLine[] } {
  const { type, itemType, netKg, allocations } = input;
  const allowed: readonly string[] = type === 'buy' ? BUYABLE_ITEM_TYPES : SELLABLE_ITEM_TYPES;
  if (!allowed.includes(itemType)) throw new WeighbridgeError('item_not_allowed', { type, itemType });
  const base = { unit: 'kg' as const, partyId: input.partyId, sourceType: SOURCE_TYPE as typeof SOURCE_TYPE, sourceId: input.transactionId };
  const notes = input.reportNo;
  if (cmp(netKg, '0') <= 0) return { kind: type === 'buy' ? 'receipt' : 'dispatch', lines: [] };

  if (type === 'buy') {
    if (allocations.length > 0) throw new WeighbridgeError('allocation_not_allowed');
    return { kind: 'receipt', lines: [{ ...base, kind: 'receipt', itemId: input.itemId, quantity: netKg, batchId: null, lotNo: input.reportNo, supplierLotNo: input.reportNo, notes }] };
  }
  if (itemType !== 'finished_product') {
    if (allocations.length > 0) throw new WeighbridgeError('allocation_not_allowed');
    return { kind: 'dispatch', lines: [{ ...base, kind: 'dispatch', itemId: input.itemId, quantity: netKg, batchId: null, lotNo: null, supplierLotNo: null, notes }] };
  }
  if (allocations.length === 0) {
    if (input.batchTracked) throw new WeighbridgeError('allocation_required');
    return { kind: 'dispatch', lines: [{ ...base, kind: 'dispatch', itemId: input.itemId, quantity: netKg, batchId: null, lotNo: null, supplierLotNo: null, notes }] };
  }
  return { kind: 'dispatch', lines: allocations.map((a) => ({ ...base, kind: 'dispatch', itemId: a.itemId, quantity: a.weightKg, batchId: a.batchId, lotNo: null, supplierLotNo: null, notes })) };
}
