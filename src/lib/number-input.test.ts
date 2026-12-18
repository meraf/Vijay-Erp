import { describe, expect, it } from 'vitest';
import { finalizeDecimal, normalizeDecimalInput } from './number-input';

const o = { decimals: 3, allowNegative: false };
const n = (s: string, opts = o) => normalizeDecimalInput(s, opts);

describe('normalizeDecimalInput', () => {
  it('keeps intermediate typing states', () => {
    expect(n('').value).toBe('');
    expect(n('12.').value).toBe('12.');
    expect(n('.').value).toBe('0.');
    expect(n('007').value).toBe('7');
  });
  it('handles thousands and decimal separators from pasted text', () => {
    expect(n('1,234.567').value).toBe('1234.567');
    expect(n('1.234,567').value).toBe('1234.567');
    expect(n('1 234,5').value).toBe('1234.5');
    expect(n("1'234.5").value).toBe('1234.5');
    expect(n('12,345,678').value).toBe('12345678');
    expect(n('1,234').value).toBe('1234');
    expect(n('1,5').value).toBe('1.5');
    expect(n('0,125').value).toBe('0.125');
  });
  it('converts Devanagari and Arabic digits', () => {
    expect(n('१२३.५').value).toBe('123.5');
    expect(n('٤٥٫٥'.replace('٫', '.')).value).toBe('45.5');
  });
  it('rejects too many decimals instead of rounding', () => {
    expect(n('1.2345')).toEqual({ value: '', overflow: true });
    expect(n('5.5', { decimals: 0, allowNegative: false }).overflow).toBe(true);
  });
  it('blocks negatives unless allowed', () => {
    expect(n('-5').value).toBe('5');
    expect(n('-5', { decimals: 3, allowNegative: true }).value).toBe('-5');
    expect(n('-', { decimals: 3, allowNegative: true }).value).toBe('-');
  });
  it('strips letters', () => {
    expect(n('12abc.5').value).toBe('12.5');
  });
});

describe('finalizeDecimal', () => {
  it('cleans dangling input', () => {
    expect(finalizeDecimal('12.')).toBe('12');
    expect(finalizeDecimal('-')).toBe('');
    expect(finalizeDecimal('-0')).toBe('0');
    expect(finalizeDecimal('3.50')).toBe('3.50');
  });
});
