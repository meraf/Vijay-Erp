import { describe, expect, it } from 'vitest';
import { parseIntegrityScope, printDecision } from './print';

describe('printDecision', () => {
  it('gives the first print without a watermark', () => expect(printDecision(0, false)).toEqual({ allowed: true }));
  it('watermarks a reprint', () => expect(printDecision(1, true)).toEqual({ allowed: true, watermark: 'reprint' }));
  it('refuses a reprint without the right', () => expect(printDecision(2, false).allowed).toBe(false));
});

describe('parseIntegrityScope', () => {
  const code = (input: Parameters<typeof parseIntegrityScope>[0]) => {
    try { parseIntegrityScope(input); return null; } catch (e) { return (e as { code: string }).code; }
  };
  it('accepts a visit or a range', () => {
    expect(parseIntegrityScope({ report: ' WB-1 ' })).toEqual({ kind: 'report', report: 'WB-1' });
    expect(parseIntegrityScope({ from: '2026-12-01', to: '2026-12-31' })).toEqual({ kind: 'range', from: '2026-12-01', to: '2026-12-31' });
  });
  it('rejects bad ranges', () => {
    expect(code({})).toBe('integrity_scope_invalid');
    expect(code({ from: '2026-12-02', to: '2026-12-01' })).toBe('integrity_scope_invalid');
    expect(code({ from: '2026-02-31', to: '2026-03-02' })).toBe('integrity_scope_invalid');
    expect(code({ from: '2026-11-30', to: '2026-12-31' })).toBe('integrity_range_too_long');
  });
});
