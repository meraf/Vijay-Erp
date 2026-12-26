import { describe, expect, it } from 'vitest';
import { adjustmentInput } from './adjustment';
import { compareSteps, delta, missingSince } from './diff';
import { computePay, type PayInput } from './engine';
import { fitsMonthlyPay, periodDays, suggestedEnd } from './period';

describe('pay periods', () => {
  it('counts both ends and suggests the last day', () => {
    expect(periodDays('2026-03-01', '2026-03-31')).toBe(31);
    expect(suggestedEnd('2026-02-01', 'monthly')).toBe('2026-02-28');
    expect(suggestedEnd('2028-02-01', 'monthly')).toBe('2028-02-29');
    expect(suggestedEnd('2026-12-26', 'monthly')).toBe('2027-01-25');
    expect(suggestedEnd('2026-12-28', 'weekly')).toBe('2027-01-03');
    expect(suggestedEnd('2026-03-01', 'fortnightly')).toBe('2026-03-14');
    expect(suggestedEnd('2026-03-01', 'custom')).toBeNull();
    expect(suggestedEnd('', 'monthly')).toBeNull();
  });
  it('keeps every monthly suggestion about a month long', () => {
    for (let t = Date.UTC(2027, 0, 1); t < Date.UTC(2029, 0, 1); t += 86_400_000) {
      const from = new Date(t).toISOString().slice(0, 10);
      expect(fitsMonthlyPay(from, suggestedEnd(from, 'monthly')!), from).toBe(true);
    }
    expect(fitsMonthlyPay('2026-05-01', '2026-05-07')).toBe(false);
  });
});

describe('comparison with the previous run', () => {
  it('groups adjustments by component and shows both sides', () => {
    const rows = compareSteps([{ key: 'basic', amount: '110.00' }, { key: 'adj:2', adjusts: 'basic', amount: '5.00' }], [{ key: 'basic', amount: '100.00' }, { key: 'tax', amount: '10.00' }], 2);
    expect(rows).toEqual([
      { key: 'basic', amount: '110.00', previous: '100.00', change: '10.00' },
      { key: 'adj:basic', amount: '5.00', previous: '0.00', change: '5.00' },
      { key: 'tax', amount: '0.00', previous: '10.00', change: '-10.00' },
    ]);
    expect(delta('0.30', '0.10', 2)).toBe('0.20');
    expect(missingSince([{ employeeId: 'a' }], [{ employeeId: 'a' }, { employeeId: 'b' }])).toEqual([{ employeeId: 'b' }]);
  });
});

describe('adjustments in the engine', () => {
  const input: PayInput = {
    payType: 'monthly', baseRate: '1000', hoursPerDay: '8', payableDays: '30', periodDays: '30',
    minutes: { regular: 0, overtime: 0, night: 0, weekend: 0, holiday: 0 }, rounding: { mode: 'half_up', places: 2 },
    components: [
      { key: 'basic', kind: 'earning', calc: 'basic', sort: 10 },
      { key: 'pension', kind: 'deduction', calc: 'percent_of', ref: 'basic', rate: '10', sort: 20 },
      { key: 'tax', kind: 'deduction', calc: 'percent_of', ref: 'gross', rate: '10', sort: 30 },
    ],
  };
  const pay = (key: string, amount: string) => computePay({ ...input, adjustments: [{ id: 'x', key, amount, reason: 'fix' }] });

  it('lets percentages of the component and of gross see the correction', () => {
    expect(pay('basic', '100')).toMatchObject({ gross: '1100.00', deductions: '220.00', net: '880.00' });
    expect(pay('basic', '-100')).toMatchObject({ gross: '900.00', deductions: '180.00' });
  });
  it('adds an unnamed earning before deductions are worked out', () => {
    expect(pay('other', '50')).toMatchObject({ gross: '1050.00', deductions: '205.00' });
  });
  it('refunds a deduction with a negative amount without touching gross', () => {
    expect(pay('tax', '-20')).toMatchObject({ gross: '1000.00', deductions: '180.00', net: '820.00' });
  });
  it('refuses to take earnings below zero', () => {
    expect(() => pay('basic', '-2000')).toThrowError(expect.objectContaining({ code: 'negative_net' }));
  });
});

describe('adjustment input', () => {
  const base = { employeeId: '0190f000-0000-7000-8000-000000000001', periodId: '0190f000-0000-7000-8000-000000000002', componentKey: 'other', amount: '-12.5', reason: 'entered twice' };
  it('takes a signed decimal and refuses zero, exponents and a missing reason', () => {
    expect(adjustmentInput.safeParse(base).success).toBe(true);
    for (const amount of ['0', '-0.00', '1e3', '', '1.2345']) expect(adjustmentInput.safeParse({ ...base, amount }).success, amount).toBe(false);
    expect(adjustmentInput.safeParse({ ...base, reason: '  a ' }).success).toBe(false);
  });
});
