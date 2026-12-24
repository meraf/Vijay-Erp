import { describe, expect, it } from 'vitest';
import { computePay, type PayInput } from './lib/engine';
import { decryptBank, encryptBank } from './server/bank-crypto';

const input: PayInput = {
  payType: 'monthly', baseRate: '3000', hoursPerDay: '8', payableDays: '30', periodDays: '30',
  minutes: { regular: 0, overtime: 0, night: 0, weekend: 0, holiday: 0 },
  rounding: { mode: 'half_up', places: 2 },
  components: [
    { key: 'basic', kind: 'earning', sort: 1, calc: 'basic' },
    { key: 'bonus', kind: 'earning', sort: 2, calc: 'formula', formula: 'min(basic * 0.1, 250) + payable_days' },
  ],
};

describe('payroll server helpers', () => {
  it('evaluates a formula component with a cap', () => {
    expect(computePay(input).gross).toBe('3280.00');
  });
  it('rejects an unknown name in a formula', () => {
    const bad = { ...input, components: [{ key: 'x', kind: 'earning' as const, sort: 1, calc: 'formula' as const, formula: 'nope + 1' }] };
    expect(() => computePay(bad)).toThrow('formula_invalid');
  });
  it('round-trips bank details only for the same employee', () => {
    const secret = 's'.repeat(32);
    const stored = encryptBank('IFSC123 / 456', 'emp-1', secret);
    expect(decryptBank(stored, 'emp-1', secret)).toBe('IFSC123 / 456');
    expect(() => decryptBank(stored, 'emp-2', secret)).toThrow('bank_unreadable');
  });
});
