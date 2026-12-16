import { describe, expect, it } from 'vitest';
import { judge, overallResult } from './evaluate';
import { evaluateFormula } from './expression';

describe('formula', () => {
  it('computes carbon equivalent and ratios', () => {
    expect(evaluateFormula('c + mn / 6', { c: '0.2', mn: '0.9' }).toString()).toBe('0.35');
    expect(evaluateFormula('round(rm / reh, 2)', { rm: '650', reh: '540' }).toString()).toBe('1.2');
  });
  it.each(['process.exit()', 'constructor', '__proto__', 'a;1', '1 +', '1/0', 'round(1, 99)', 'eval(1)'])('rejects %s', (src) => {
    expect(() => evaluateFormula(src, { a: '1' })).toThrow();
  });
});

describe('judge', () => {
  it('uses inclusive limits and never passes blanks', () => {
    expect(judge('500', { comparison: 'min', limitMin: '500' })).toBe('pass');
    expect(judge('0.051', { comparison: 'max', limitMax: '0.05' })).toBe('fail');
    expect(judge('', { comparison: 'range', limitMin: '1', limitMax: '2' })).toBe('fail');
    expect(overallResult(['pass', 'reported', 'fail'])).toBe('fail');
    expect(overallResult([])).toBe('pending');
  });
});
