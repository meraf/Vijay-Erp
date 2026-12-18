/** Decimal text handling for NumberField. Values are always plain strings with Latin digits and '.' as separator; never floats. */

const DIGIT_SETS: ReadonlyArray<readonly [number, number]> = [
  [0x0966, 0x096f], // Devanagari
  [0x0660, 0x0669], // Arabic-Indic
  [0x06f0, 0x06f9], // Extended Arabic-Indic
  [0xff10, 0xff19], // Full-width
];

export function toLatinDigits(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    const set = DIGIT_SETS.find(([lo, hi]) => code >= lo && code <= hi);
    out += set ? String(code - set[0]) : ch;
  }
  return out;
}

export interface DecimalOptions {
  /** Maximum digits after the decimal point. */
  decimals: number;
  allowNegative: boolean;
}

export interface DecimalResult {
  value: string;
  /** More decimal digits than allowed: the caller must keep the previous value. */
  overflow: boolean;
}

/**
 * Turns typed or pasted text into a canonical decimal string. Accepts "1,234.567", "1.234,567", "1 234,5", "1'234.5",
 * Devanagari/Arabic digits. Intermediate states ('', '-', '12.') are kept so typing feels natural.
 */
export function normalizeDecimalInput(raw: string, opts: DecimalOptions): DecimalResult {
  let text = toLatinDigits(raw).replace(/[\s\u00a0\u202f'’_]/g, '').replace(/[−–]/g, '-');
  let negative = false;
  if (text.startsWith('-')) {
    negative = opts.allowNegative;
    text = text.slice(1);
  }
  text = text.replace(/[^0-9.,]/g, '');

  const lastDot = text.lastIndexOf('.');
  const lastComma = text.lastIndexOf(',');
  let decimalAt = -1;
  if (lastDot >= 0 && lastComma >= 0) {
    decimalAt = Math.max(lastDot, lastComma); // both present: the last one is the decimal separator
  } else if (lastDot >= 0) {
    decimalAt = text.indexOf('.') === lastDot ? lastDot : -1; // repeated dots are thousands separators
  } else if (lastComma >= 0 && text.indexOf(',') === lastComma) {
    const after = text.length - lastComma - 1;
    const before = text.slice(0, lastComma);
    // "1,234" is thousands (en/hi/am style); "1,5" and "0,125" are decimal commas.
    decimalAt = after === 3 && before.length >= 1 && before.length <= 3 && before !== '0' ? -1 : lastComma;
  }

  let intPart = decimalAt >= 0 ? text.slice(0, decimalAt) : text;
  const fracPart = decimalAt >= 0 ? text.slice(decimalAt + 1).replace(/[.,]/g, '') : '';
  intPart = intPart.replace(/[.,]/g, '').replace(/^0+(?=\d)/, '');

  if (fracPart.length > opts.decimals) return { value: '', overflow: true };
  let value = decimalAt >= 0 && opts.decimals > 0 ? `${intPart === '' ? '0' : intPart}.${fracPart}` : intPart;
  if (negative && value !== '') value = `-${value}`;
  else if (negative) value = '-';
  return { value, overflow: false };
}

/** Cleans a value on blur: drops a dangling '.', a lone '-', and '-0'. */
export function finalizeDecimal(value: string): string {
  let v = value;
  if (v === '-' || v === '') return '';
  if (v.endsWith('.')) v = v.slice(0, -1);
  if (/^-0(\.0*)?$/.test(v)) v = v.slice(1);
  return v;
}
