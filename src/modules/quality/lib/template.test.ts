import { describe, expect, it } from 'vitest';
import { EXAMPLE_NAMES, EXAMPLE_PARAMS } from './example-template';
import { checkFormula, computeSample, isNumberText, judgeSamples, normaliseValue, validateLimit } from './template';
import { QualityError, type FrozenParam } from './types';

const base = { names: { en: 'x' }, group: 'chemical', unit: null, decimals: 2, formula: null, limitMin: null, limitMax: null, expectedText: null } as const;
const P = (key: string, sort: number, extra: Partial<FrozenParam>): FrozenParam => ({ ...base, parameterId: `id-${key}`, key, valueType: 'numeric', comparison: 'reported_only', sort, ...extra }) as FrozenParam;
const params: FrozenParam[] = [
  P('c', 10, { comparison: 'max', limitMax: '0.24', decimals: 3 }),
  P('reh', 20, { comparison: 'min', limitMin: '500' }),
  P('rm', 30, {}),
  P('rm_reh', 40, { valueType: 'computed', formula: 'rm / reh', comparison: 'min', limitMin: '1.08', decimals: 2 }),
  P('bend', 50, { valueType: 'pass_fail', comparison: 'equals', expectedText: 'pass' }),
];
const ok = { c: '0.2', reh: '520', rm: '600', bend: 'pass' };

describe('validateLimit', () => {
  it('checks limits per comparison and type', () => {
    expect(validateLimit('numeric', { comparison: 'min', limitMin: '500' })).toBeNull();
    expect(validateLimit('numeric', { comparison: 'max' })).toBe('limit_missing');
    expect(validateLimit('numeric', { comparison: 'range', limitMin: '3', limitMax: '2' })).toBe('limit_range_invalid');
    expect(validateLimit('pass_fail', { comparison: 'min', limitMin: '1' })).toBe('limit_not_allowed');
    expect(validateLimit('pass_fail', { comparison: 'equals', expectedText: 'pass' })).toBeNull();
    expect(validateLimit('numeric', { comparison: 'reported_only' })).toBeNull();
  });
});

describe('checkFormula', () => {
  it('accepts known keys and refuses unknown or broken formulas', () => {
    expect(checkFormula('rm / reh', ['rm', 'reh'])).toBeNull();
    expect(checkFormula('rm / nope', ['rm', 'reh'])).toBe('formula_unknown_ref');
    expect(checkFormula('rm /', ['rm'])).toBe('formula_invalid');
  });
});

describe('values', () => {
  it('normalises numbers and pass/fail', () => {
    expect(isNumberText(' 12.50 ')).toBe(true);
    expect(isNumberText('1e5')).toBe(false);
    expect(normaliseValue(params[0]!, ' 0.2 ')).toBe('0.2');
    expect(normaliseValue(params[4]!, 'PASS')).toBe('pass');
    expect(normaliseValue(params[0]!, '')).toBe('');
    expect(() => normaliseValue(params[0]!, 'abc')).toThrow(QualityError);
    expect(() => normaliseValue(params[4]!, 'maybe')).toThrow(QualityError);
  });
  it('fills computed values and leaves them out when inputs are missing', () => {
    expect(computeSample(params, { rm: '600', reh: '500' }).rm_reh).toBe('1.20');
    expect(computeSample(params, { rm: '600' }).rm_reh).toBeUndefined();
    expect(computeSample(params, { rm: '600', reh: '500', rm_reh: '9' }).rm_reh).toBe('1.20');
  });
});

describe('judgeSamples', () => {
  it('passes a complete good sample', () => {
    const j = judgeSamples(params, [{ sampleNo: 1, values: ok }]);
    expect(j.overall).toBe('pass');
    expect(j.missing).toEqual([]);
    expect(j.values.find((v) => v.key === 'rm_reh')).toMatchObject({ rawValue: '1.15', result: 'pass', numericValue: '1.150000' });
    expect(j.values.find((v) => v.key === 'rm')?.result).toBe('reported');
  });
  it('fails when any value in any sample fails', () => {
    const j = judgeSamples(params, [{ sampleNo: 1, values: ok }, { sampleNo: 2, values: { ...ok, c: '0.3' } }]);
    expect(j.overall).toBe('fail');
  });
  it('stays pending while a required value is missing and ignores blank reported-only values', () => {
    const j = judgeSamples(params, [{ sampleNo: 1, values: { ...ok, reh: '' , rm: ''} }]);
    expect(j.overall).toBe('pending');
    expect(j.missing).toEqual(expect.arrayContaining([{ sampleNo: 1, key: 'reh' }, { sampleNo: 1, key: 'rm_reh' }]));
    expect(j.missing.some((m) => m.key === 'rm')).toBe(false);
  });
  it('is pending without samples', () => {
    expect(judgeSamples(params, []).overall).toBe('pending');
  });
});

describe('example template', () => {
  it('is labelled as an example and its limits are valid', () => {
    expect(EXAMPLE_NAMES.en).toContain('Example only');
    for (const ex of EXAMPLE_PARAMS) {
      expect(validateLimit(ex.valueType, ex)).toBeNull();
      if (ex.formula) expect(checkFormula(ex.formula, EXAMPLE_PARAMS.filter((p) => p.key !== ex.key).map((p) => p.key))).toBeNull();
    }
    expect(EXAMPLE_PARAMS.map((p) => p.key)).toEqual(['c', 'p', 's', 'ce', 'reh', 'rm', 'rm_reh', 'agt', 'bend', 'mass_per_metre']);
  });
});
