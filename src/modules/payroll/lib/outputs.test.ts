import { describe, expect, it } from 'vitest';
import { dec } from '@/lib/decimal';
import { guardFormula } from '@/modules/reports/csv';
import { bankTemplates, DEFAULT_BANK_TEMPLATES } from './bank';
import { bankCsv, journal, type BankRow } from './outputs';

const step = (key: string, kind: 'earning' | 'deduction' | 'employer_contribution' | 'advance_recovery', amount: string) =>
  ({ key, kind, amount, base: '0', factor: '1' });

describe('accounting journal', () => {
  it('balances, including employer contributions and a negative correction', () => {
    const lines = journal([{ department: 'Mill', net: '850.00', steps: [
      step('basic', 'earning', '1000.00'), step('tax', 'deduction', '100.00'), step('advance_recovery', 'advance_recovery', '50.00'),
      step('pension', 'employer_contribution', '110.00'), { ...step('adj:1', 'deduction', '0.00'), adjusts: 'tax' },
    ] }], 2);
    const total = (side: 'debit' | 'credit') => lines.reduce((a, l) => a.plus(l[side]), dec('0')).toFixed(2);
    expect(total('debit')).toBe(total('credit'));
    expect(total('debit')).toBe('1110.00');
  });
});

describe('bank file', () => {
  const row: BankRow = { code: 'E1', name: '=Abebe, K', amount: '850.00', currency: 'ETB', periodName: 'March', from: '2026-03-01', to: '2026-03-31',
    runNumber: 'PR-1', account: { accountNumber: '100200', accountName: '', bankName: 'CBE', branch: '' } };
  it('quotes the separator and stops formulas', () => {
    const csv = bankCsv(DEFAULT_BANK_TEMPLATES[0]!, [row], guardFormula);
    expect(csv).toContain('100200');
    expect(csv).not.toMatch(/,=Abebe/);
    expect(csv).toContain('850.00');
    expect(csv).toContain('PR-1-E1');
  });
  it('needs an account number and an amount column', () => {
    const bad = [{ ...DEFAULT_BANK_TEMPLATES[0]!, columns: [{ header: 'A', field: 'account_number' as const }] }];
    expect(bankTemplates.safeParse(bad).success).toBe(false);
  });
});
