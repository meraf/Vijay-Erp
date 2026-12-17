import { describe, expect, it } from 'vitest';
import { blockingDays, computePay, pickEffective, type PayInput } from './engine';

const input: PayInput = {
  payType: 'monthly', baseRate: '30000', hoursPerDay: '8', payableDays: '15', periodDays: '30',
  minutes: { regular: 7200, overtime: 120, night: 0, weekend: 0, holiday: 0 },
  rounding: { mode: 'half_up', places: 2 }, advanceBalance: '500',
  components: [
    { key: 'basic', kind: 'earning', sort: 1, calc: 'basic' },
    { key: 'overtime', kind: 'earning', sort: 2, calc: 'hours', ref: 'overtime', rate: '2' },
    { key: 'tax', kind: 'deduction', sort: 1, calc: 'slab', ref: 'gross', slabs: [{ upTo: '10000', percent: '0' }, { upTo: null, percent: '10' }] },
    { key: 'advance', kind: 'advance_recovery', sort: 1, calc: 'fixed', amount: '2000' },
  ],
};
describe('payroll engine', () => {
  it('prorates, pays overtime, applies slabs and caps recovery at the balance', () => {
    expect(computePay(input)).toMatchObject({ gross: '15500.00', deductions: '1050.00', net: '14450.00', recovered: '500.00' });
  });
  it('charges nothing at a slab boundary', () => {
    const r = computePay({ ...input, payableDays: '10', minutes: { ...input.minutes, overtime: 0 } });
    expect(r.steps.find((s) => s.key === 'tax')?.amount).toBe('0.00');
  });
  it('selects the effective version and gates unverified days', () => {
    const v = [{ effectiveFrom: '2026-01-01' }, { effectiveFrom: '2026-07-01' }];
    expect(pickEffective(v, '2026-06-30')).toBe(v[0]);
    expect(blockingDays(['a', 'b'], [{ key: 'a', reason: 'sick note' }, { key: 'b', reason: ' ' }])).toEqual(['b']);
  });
});
