import { cmp, dec, toDb } from '@/lib/decimal';

export interface AllocationLine { batchId: string | null; itemId: string; weightKg: string }
export type AllocationCheck =
  | { ok: true; sumKg: string; diffKg: string }
  | { ok: false; code: 'allocation_invalid' | 'allocation_mismatch'; params: Record<string, string> };

/**
 * Finished product sold by weight is split across batches. The split must add up to the net weight
 * within the tolerance setting (kg). Lines must be positive and each batch may appear once.
 */
export function checkAllocations(netKg: string, lines: AllocationLine[], toleranceKg: string): AllocationCheck {
  if (lines.length === 0) return { ok: false, code: 'allocation_invalid', params: { reason: 'empty' } };
  const seen = new Set<string>();
  let sum = dec('0');
  for (const line of lines) {
    const key = `${line.itemId}|${line.batchId ?? ''}`;
    if (seen.has(key)) return { ok: false, code: 'allocation_invalid', params: { reason: 'duplicate' } };
    seen.add(key);
    if (cmp(line.weightKg, '0') <= 0) return { ok: false, code: 'allocation_invalid', params: { reason: 'weight' } };
    sum = sum.plus(line.weightKg);
  }
  const diff = sum.minus(netKg);
  if (diff.abs().gt(toleranceKg)) {
    return { ok: false, code: 'allocation_mismatch', params: { netKg: toDb(netKg), sumKg: toDb(sum), diffKg: toDb(diff), toleranceKg: toDb(toleranceKg) } };
  }
  return { ok: true, sumKg: toDb(sum), diffKg: toDb(diff) };
}
