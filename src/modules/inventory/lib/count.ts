import { cmp, dec, sub, toDb } from '@/lib/decimal';

export type CountStatus = 'draft' | 'counting' | 'review' | 'approved' | 'cancelled';
const NEXT: Record<CountStatus, CountStatus[]> = {
  draft: ['counting', 'cancelled'],
  counting: ['review', 'cancelled'],
  review: ['approved', 'counting', 'cancelled'],
  approved: [],
  cancelled: [],
};
export const canTransition = (from: CountStatus, to: CountStatus) => NEXT[from].includes(to);

/** Counted minus the quantity in the system when counting started. Positive means more stock than expected. */
export const countVariance = (snapshot: string, counted: string) => toDb(sub(counted, snapshot));
/** How far the system balance moved since the snapshot (movements posted while counting). */
export const countDrift = (snapshot: string, current: string) => toDb(sub(current, snapshot));
export const varianceKind = (variance: string): 'over' | 'short' | 'match' => (cmp(variance, '0') > 0 ? 'over' : cmp(variance, '0') < 0 ? 'short' : 'match');

export interface CountLineLike { snapshotQty: string | null; countedQty: string | null }
export function summarizeCount(lines: CountLineLike[]) {
  let counted = 0, over = 0, short = 0, match = 0;
  for (const l of lines) {
    if (l.countedQty === null || l.snapshotQty === null) continue;
    counted++;
    const k = varianceKind(countVariance(l.snapshotQty, l.countedQty));
    if (k === 'over') over++; else if (k === 'short') short++; else match++;
  }
  return { total: lines.length, counted, over, short, match, complete: counted === lines.length && lines.length > 0 };
}
/** Absolute value, for the movement that posts a variance. */
export const absQty = (value: string) => toDb(dec(value).abs());
