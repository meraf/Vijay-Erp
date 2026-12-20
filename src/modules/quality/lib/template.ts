import Decimal from 'decimal.js';
import { judge, overallResult, type Limit } from './evaluate';
import { evaluateFormula, FormulaError } from './expression';
import { QualityError, type Comparison, type FrozenParam, type ValueResult, type ValueType } from './types';

const NUMBER = /^-?\d+(\.\d+)?$/;
export const isNumberText = (text: string): boolean => NUMBER.test(text.trim());

export interface LimitInput { comparison: Comparison; limitMin?: string | null; limitMax?: string | null; expectedText?: string | null }

/** Returns an error code when the limit does not make sense for the parameter type, otherwise null. */
export function validateLimit(valueType: ValueType, def: LimitInput): string | null {
  const num = (v: string | null | undefined) => v != null && isNumberText(v);
  const { comparison: c } = def;
  if (c === 'reported_only') return null;
  if (valueType === 'text' || valueType === 'pass_fail') {
    if (c !== 'equals') return 'limit_not_allowed';
    return (def.expectedText ?? '').trim() ? null : 'limit_missing';
  }
  if (c === 'min') return num(def.limitMin) ? null : 'limit_missing';
  if (c === 'max') return num(def.limitMax) ? null : 'limit_missing';
  if (c === 'equals') return num(def.limitMin) ? null : 'limit_missing';
  if (!num(def.limitMin) || !num(def.limitMax)) return 'limit_missing';
  return new Decimal(def.limitMin!).lte(def.limitMax!) ? null : 'limit_range_invalid';
}

/** Checks a formula against the keys it may use. Syntax and unknown names are refused; a division by zero for the probe values is not. */
export function checkFormula(formula: string, knownKeys: readonly string[]): string | null {
  for (const probe of ['1', '2', '7']) {
    const vars = Object.fromEntries(knownKeys.map((k) => [k, probe]));
    try { evaluateFormula(formula, vars); return null; } catch (e) {
      if (!(e instanceof FormulaError)) return 'formula_invalid';
      if (e.code === 'div_zero') continue;
      return e.code === 'unknown_ref' ? 'formula_unknown_ref' : 'formula_invalid';
    }
  }
  return null;
}

export const toLimit = (p: FrozenParam): Limit => ({ comparison: p.comparison, limitMin: p.limitMin, limitMax: p.limitMax, expectedText: p.expectedText });

/** Normalises a typed value: numbers must be plain decimals, pass/fail must be pass or fail. Blank stays blank. */
export function normaliseValue(p: FrozenParam, raw: string): string {
  const text = raw.trim();
  if (text === '') return '';
  if (p.valueType === 'numeric') {
    if (!isNumberText(text)) throw new QualityError('value_not_number', { key: p.key });
    return text;
  }
  if (p.valueType === 'pass_fail') {
    const low = text.toLowerCase();
    if (low !== 'pass' && low !== 'fail') throw new QualityError('value_not_pass_fail', { key: p.key });
    return low;
  }
  return text;
}

/** Fills the computed parameters of one sample. A computed value whose inputs are missing or invalid is left out. */
export function computeSample(params: readonly FrozenParam[], entered: Readonly<Record<string, string>>): Record<string, string> {
  const values: Record<string, string> = { ...entered };
  const computed = params.filter((p) => p.valueType === 'computed' && p.formula);
  for (const p of computed) delete values[p.key];
  for (let pass = 0; pass < computed.length; pass++) {
    let progressed = false;
    for (const p of computed) {
      if (values[p.key] !== undefined) continue;
      const vars = Object.fromEntries(Object.entries(values).filter(([, v]) => isNumberText(v)));
      try {
        values[p.key] = evaluateFormula(p.formula!, vars).toDecimalPlaces(p.decimals, Decimal.ROUND_HALF_UP).toFixed(p.decimals);
        progressed = true;
      } catch (e) {
        if (!(e instanceof FormulaError)) throw e;
      }
    }
    if (!progressed) break;
  }
  return values;
}

export interface SampleInput { sampleNo: number; values: Readonly<Record<string, string>> }
export interface JudgedValue { sampleNo: number; key: string; parameterId: string; rawValue: string; numericValue: string | null; result: ValueResult }
export interface Judgement { values: JudgedValue[]; overall: 'pass' | 'fail' | 'pending'; missing: { sampleNo: number; key: string }[] }

/**
 * Computes, judges and summarises a set of samples. Blank values are not stored. A parameter that is not `reported_only` and has
 * no value in some sample is reported as missing, and the overall result stays `pending` until nothing is missing.
 */
export function judgeSamples(params: readonly FrozenParam[], samples: readonly SampleInput[]): Judgement {
  const sorted = [...params].sort((a, b) => a.sort - b.sort);
  const values: JudgedValue[] = [];
  const missing: { sampleNo: number; key: string }[] = [];
  for (const s of [...samples].sort((a, b) => a.sampleNo - b.sampleNo)) {
    const entered: Record<string, string> = {};
    for (const p of sorted) if (p.valueType !== 'computed') entered[p.key] = normaliseValue(p, s.values[p.key] ?? '');
    const full = computeSample(sorted, entered);
    for (const p of sorted) {
      const raw = full[p.key] ?? '';
      if (raw === '') { if (p.comparison !== 'reported_only') missing.push({ sampleNo: s.sampleNo, key: p.key }); continue; }
      values.push({
        sampleNo: s.sampleNo, key: p.key, parameterId: p.parameterId, rawValue: raw,
        numericValue: (p.valueType === 'numeric' || p.valueType === 'computed') && isNumberText(raw) ? new Decimal(raw).toFixed(6) : null,
        result: judge(raw, toLimit(p)),
      });
    }
  }
  const overall = missing.length > 0 || values.length === 0 ? 'pending' : overallResult(values.map((v) => v.result));
  return { values, overall, missing };
}
