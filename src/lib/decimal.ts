import { Decimal } from 'decimal.js';

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
/** Numbers are deliberately excluded: quantities and money are never JS floats. */
export type DecimalInput = string | Decimal;

export function dec(value: DecimalInput): Decimal {
  const d = new D(typeof value === 'string' ? value.trim() : value);
  if (!d.isFinite()) throw new RangeError('invalid_decimal');
  return d;
}
export const add = (a: DecimalInput, b: DecimalInput) => dec(a).plus(dec(b));
export const sub = (a: DecimalInput, b: DecimalInput) => dec(a).minus(dec(b));
export const mul = (a: DecimalInput, b: DecimalInput) => dec(a).times(dec(b));
export function div(a: DecimalInput, b: DecimalInput) {
  const divisor = dec(b);
  if (divisor.isZero()) throw new RangeError('division_by_zero');
  return dec(a).div(divisor);
}
export const cmp = (a: DecimalInput, b: DecimalInput) => dec(a).cmp(dec(b));
export const toDb = (value: DecimalInput, scale = 3) => dec(value).toFixed(scale);
