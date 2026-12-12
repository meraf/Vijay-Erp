import { dec, type DecimalInput, mul, toDb } from '@/lib/decimal';

export interface Unit { code: string; dimension: 'mass' | 'count' | 'length'; factor: string | null }
export interface ItemFactors { kgPerMetre?: string | null; kgPerPiece?: string | null; standardLengthM?: string | null; bundlePieces?: number | null }

function need(value: string | null | undefined): string {
  if (!value) throw new RangeError('no_conversion');
  return value;
}

/** Converts between units; crossing dimensions uses the item's weight per metre or piece. */
export function convertQuantity(value: DecimalInput, from: Unit, to: Unit, item: ItemFactors = {}): string {
  if (from.code === to.code) return toDb(value);
  const factor = (u: Unit) => need(u.code === 'bundle' ? item.bundlePieces?.toString() : u.factor);
  let amount = dec(value).times(factor(from));
  let divisor = dec(factor(to));
  if (from.dimension !== to.dimension) {
    const kgPer = (u: Unit) => {
      if (u.dimension === 'mass') return '1';
      if (u.dimension === 'length') return need(item.kgPerMetre);
      if (item.kgPerPiece) return item.kgPerPiece;
      return mul(need(item.kgPerMetre), need(item.standardLengthM)).toFixed();
    };
    amount = amount.times(kgPer(from));
    divisor = divisor.times(kgPer(to));
  }
  return toDb(amount.div(divisor));
}
