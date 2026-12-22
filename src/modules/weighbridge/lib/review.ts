import { checkAllocations, type AllocationLine } from './allocation';
import { NOT_OVERRIDABLE, type Flag } from './constants';

export function reviewState(v: {
  status: string; openFlags: Flag[]; needsAllocation: boolean; netKg: string; lines: AllocationLine[]; toleranceKg: string;
}) {
  // Half-typed weights must not reach the decimal parser.
  const complete = v.lines.every((l) => l.batchId && /^\d+(\.\d{1,3})?$/.test(l.weightKg));
  const check = v.needsAllocation && v.lines.length > 0 && complete ? checkAllocations(v.netKg, v.lines, v.toleranceKg) : null;
  const blocked = v.openFlags.some((f) => f.blocking && !f.resolved);
  return {
    check,
    overridable: v.openFlags.filter((f) => f.blocking && !f.resolved && !NOT_OVERRIDABLE.includes(f.code)),
    canClose: v.status === 'departure_done' && !blocked && (!v.needsAllocation || check?.ok === true),
  };
}
