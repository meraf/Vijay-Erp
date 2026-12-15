import { add, cmp, dec, div, mul, sub, toDb } from '@/lib/decimal';
import { BatchError, MAX_BUNDLES_PER_OUTPUT } from './types';

/** Sum of decimal strings, 3 places. */
export const sumQty = (values: readonly string[]): string => toDb(values.reduce((acc, v) => add(acc, v), dec('0')));

/** Weight in kg from a quantity and its unit's factor to kg; null when the unit is not a mass unit. */
export const toKg = (qty: string, factorToKg: string | null | undefined): string | null =>
  factorToKg ? toDb(mul(qty, factorToKg)) : null;

/** Output weight / consumed weight x 100, two places. null when nothing mass-based was consumed. */
export function yieldPercent(outputKg: string, consumedKg: string): string | null {
  if (cmp(consumedKg, '0') <= 0) return null;
  return toDb(mul(div(outputKg, consumedKg), '100'), 2);
}
export const lossKg = (consumedKg: string, outputKg: string): string => toDb(sub(consumedKg, outputKg));

export interface BundleSpec { pieces: number; weightKg: string; lengthM: string | null }
export type BundlePlan =
  | { mode: 'generate'; count: number; piecesPerBundle: number; lengthM?: string | null }
  | { mode: 'manual'; bundles: { pieces: number; weightKg?: string | null; lengthM?: string | null }[] };

/** Splits a total over parts in proportion to `pieces`, rounding down to 3 places; the last part takes the remainder, so the parts add up exactly. */
export function allocateWeights(totalKg: string, pieces: readonly number[]): string[] {
  const totalPieces = pieces.reduce((a, b) => a + b, 0);
  if (pieces.length === 0 || totalPieces <= 0) throw new BatchError('bundle_plan_invalid');
  let used = dec('0');
  return pieces.map((p, index) => {
    const share = index === pieces.length - 1
      ? sub(totalKg, used)
      : dec(mul(totalKg, String(p)).div(totalPieces)).toDecimalPlaces(3, 1 /* ROUND_DOWN */);
    if (cmp(share, '0') <= 0) throw new BatchError('bundle_weight_too_small');
    used = used.plus(share);
    return toDb(share);
  });
}

/**
 * Turns the operator's plan into bundle rows that add up exactly to the recorded output (pieces and kg).
 *  - generate: `count` full bundles of `piecesPerBundle`; pieces left over form one smaller last bundle.
 *  - manual: every bundle is listed; weights are either all given (and must add up) or all left out (shared by pieces).
 */
export function planBundles(plan: BundlePlan, total: { pieces: number; weightKg: string }, defaultLengthM: string | null = null): BundleSpec[] {
  let sizes: { pieces: number; weightKg?: string | null; lengthM?: string | null }[];
  if (plan.mode === 'generate') {
    const full = plan.count * plan.piecesPerBundle;
    if (!Number.isInteger(plan.count) || !Number.isInteger(plan.piecesPerBundle) || plan.count < 1 || plan.piecesPerBundle < 1) throw new BatchError('bundle_plan_invalid');
    if (full > total.pieces) throw new BatchError('bundle_pieces_mismatch', { expected: total.pieces, got: full });
    sizes = Array.from({ length: plan.count }, () => ({ pieces: plan.piecesPerBundle, lengthM: plan.lengthM }));
    if (total.pieces > full) sizes.push({ pieces: total.pieces - full, lengthM: plan.lengthM });
  } else {
    sizes = plan.bundles;
  }
  if (sizes.length === 0 || sizes.length > MAX_BUNDLES_PER_OUTPUT) throw new BatchError('bundle_plan_invalid', { max: MAX_BUNDLES_PER_OUTPUT });
  if (sizes.some((s) => !Number.isInteger(s.pieces) || s.pieces < 1)) throw new BatchError('bundle_plan_invalid');
  const pieces = sizes.reduce((a, s) => a + s.pieces, 0);
  if (pieces !== total.pieces) throw new BatchError('bundle_pieces_mismatch', { expected: total.pieces, got: pieces });

  const given = sizes.filter((s) => s.weightKg != null && s.weightKg !== '');
  let weights: string[];
  if (given.length === 0) {
    weights = allocateWeights(total.weightKg, sizes.map((s) => s.pieces));
  } else if (given.length === sizes.length) {
    weights = sizes.map((s) => toDb(s.weightKg!));
    if (weights.some((w) => cmp(w, '0') <= 0)) throw new BatchError('bundle_weight_too_small');
    const sum = sumQty(weights);
    if (cmp(sum, total.weightKg) !== 0) throw new BatchError('bundle_weight_mismatch', { expected: toDb(total.weightKg), got: sum });
  } else {
    throw new BatchError('bundle_plan_invalid');
  }
  return sizes.map((s, i) => ({ pieces: s.pieces, weightKg: weights[i]!, lengthM: s.lengthM ? toDb(s.lengthM) : defaultLengthM }));
}
