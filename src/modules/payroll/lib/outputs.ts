/** What the payslip, register, bank and accounting outputs are built from. Pure, so the money adds up under test. */
import { dec } from '@/lib/decimal';
import type { PayStep } from './engine';
import type { Names } from './types';
import type { BankAccount, BankField, BankTemplate } from './bank';

/** Component names the app ships in four languages (messages/<locale>/paycomponents.json). */
export const STANDARD_COMPONENTS = ['basic', 'overtime', 'night_allowance', 'weekend_holiday_pay', 'allowance', 'deduction', 'advance_recovery', 'net_pay'] as const;
/** PDF layout is slow on long documents, so a bulk file holds at most this many payslips; larger runs come in parts. */
export const PAYSLIPS_PER_FILE = 100;

export const isStandard = (key: string) => (STANDARD_COMPONENTS as readonly string[]).includes(key);

/** The admin's name in the wanted language, else the shipped translation, else the admin's English name. */
export function componentLabel(key: string, names: Names | undefined, locale: string, shipped: (key: string) => string) {
  return names?.[locale] || (isStandard(key) ? shipped(key) : '') || names?.en || key;
}

export interface OutputStep extends PayStep { names?: Names }
export const stepKey = (s: { key: string; adjusts?: string }) => s.adjusts ?? s.key;

export function splitSteps(steps: readonly OutputStep[]) {
  return {
    earnings: steps.filter((s) => s.kind === 'earning'),
    deductions: steps.filter((s) => s.kind === 'deduction' || s.kind === 'advance_recovery'),
    employer: steps.filter((s) => s.kind === 'employer_contribution'),
  };
}
export const sum = (values: readonly string[], places: number) => values.reduce((a, v) => a.plus(v), dec('0')).toFixed(places);

export interface JournalLine { department: string; key: string; kind: 'earning' | 'deduction' | 'advance_recovery' | 'employer_contribution' | 'employer_payable' | 'net_pay'; debit: string; credit: string }

/**
 * A balanced journal per department: earnings and employer contributions are costs (debit); deductions, advance
 * recoveries, employer contributions owed and net pay are credits. A negative amount moves to the other side.
 */
export function journal(lines: readonly { department: string; steps: readonly PayStep[]; net: string }[], places: number): JournalLine[] {
  const totals = new Map<string, { department: string; key: string; kind: JournalLine['kind']; amount: ReturnType<typeof dec> }>();
  const add = (department: string, key: string, kind: JournalLine['kind'], amount: string) => {
    const id = JSON.stringify([department, kind, key]);
    const found = totals.get(id) ?? { department, key, kind, amount: dec('0') };
    found.amount = found.amount.plus(amount);
    totals.set(id, found);
  };
  for (const line of lines) {
    for (const s of line.steps) {
      add(line.department, stepKey(s), s.kind, s.amount);
      if (s.kind === 'employer_contribution') add(line.department, stepKey(s), 'employer_payable', s.amount);
    }
    add(line.department, 'net_pay', 'net_pay', line.net);
  }
  const debitSide = (kind: JournalLine['kind']) => kind === 'earning' || kind === 'employer_contribution';
  const zero = dec('0').toFixed(places);
  return [...totals.values()].filter((t) => !t.amount.isZero())
    .sort((a, b) => a.department.localeCompare(b.department) || Number(!debitSide(a.kind)) - Number(!debitSide(b.kind)) || a.key.localeCompare(b.key))
    .map((t) => {
      const debit = debitSide(t.kind) !== t.amount.isNegative();
      const amount = t.amount.abs().toFixed(places);
      return { department: t.department, key: t.key, kind: t.kind, debit: debit ? amount : zero, credit: debit ? zero : amount };
    });
}

export interface BankRow {
  code: string; name: string; account: BankAccount; amount: string; currency: string;
  periodName: string; from: string; to: string; runNumber: string;
}
const value = (row: BankRow, field: BankField, constant = ''): string => ({
  employee_code: row.code, employee_name: row.name, account_name: row.account.accountName || row.name, account_number: row.account.accountNumber,
  bank_name: row.account.bankName, branch: row.account.branch, amount: row.amount, currency: row.currency, period_name: row.periodName,
  period_from: row.from, period_to: row.to, run_number: row.runNumber, reference: `${row.runNumber}-${row.code}`, constant,
})[field];

/** Text that a spreadsheet would run as a formula gets a leading quote; amounts stay numbers. */
export function bankCsv(template: BankTemplate, rows: readonly BankRow[], guard: (text: string) => string): string {
  const separator = template.delimiter === 'tab' ? '\t' : template.delimiter;
  const field = (text: string) => (text.includes(separator) || /["\r\n]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);
  const out = template.header ? [template.columns.map((c) => field(guard(c.header))).join(separator)] : [];
  for (const row of rows) {
    out.push(template.columns.map((c) => { const text = value(row, c.field, c.value); return field(c.field === 'amount' ? text : guard(text)); }).join(separator));
  }
  return `${template.bom ? '\uFEFF' : ''}${out.join('\r\n')}\r\n`;
}
