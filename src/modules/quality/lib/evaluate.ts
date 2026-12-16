import Decimal from 'decimal.js';

export type Comparison = 'min' | 'max' | 'range' | 'reported_only' | 'equals';
export type ValueResult = 'pass' | 'fail' | 'reported';
export interface Limit { comparison: Comparison; limitMin?: string | null; limitMax?: string | null; expectedText?: string | null }

/** Limits are inclusive. A missing or unreadable value never passes. */
export function judge(raw: string, limit: Limit): ValueResult {
  if (limit.comparison === 'reported_only') return 'reported';
  const text = raw.trim();
  if (text === '') return 'fail';
  if (limit.comparison === 'equals' && limit.expectedText) return text.toLowerCase() === limit.expectedText.trim().toLowerCase() ? 'pass' : 'fail';
  if (!/^-?\d+(\.\d+)?$/.test(text)) return 'fail';
  const value = new Decimal(text);
  const { comparison, limitMin: lo, limitMax: hi } = limit;
  if (comparison === 'min') return lo != null && value.gte(lo) ? 'pass' : 'fail';
  if (comparison === 'max') return hi != null && value.lte(hi) ? 'pass' : 'fail';
  if (comparison === 'equals') return lo != null && value.eq(lo) ? 'pass' : 'fail';
  return lo != null && hi != null && value.gte(lo) && value.lte(hi) ? 'pass' : 'fail';
}

export function overallResult(results: readonly ValueResult[]): 'pass' | 'fail' | 'pending' {
  if (results.length === 0) return 'pending';
  return results.includes('fail') ? 'fail' : 'pass';
}
