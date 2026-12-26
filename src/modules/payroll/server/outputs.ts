// Reads a finished run for its payslips, register, bank file and journal. Only approved and locked runs leave the system.
import { serverEnv } from '@/config/env';
import { dec } from '@/lib/decimal';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { PayrollError, type PayStep } from '../lib/engine';
import { readBank, type BankAccount } from '../lib/bank';
import type { BankRow } from '../lib/outputs';
import type { LineAttendance, Names, PayrollConfig, RunStatus } from '../lib/types';
import { decryptBank } from './bank-crypto';
import { payrollConfig } from './config';

export interface FinishedRun {
  id: string; number: string; status: Extract<RunStatus, 'approved' | 'locked'>; periodName: string; from: string; to: string;
  approvedBy: string | null; lockedAt: string | null; exclusions: { key: string }[];
}
export interface SlipLine {
  lineId: string; employeeId: string; code: string; names: Names; department: Names | null; designation: Names | null;
  attendance: LineAttendance; leftOut: number; steps: (PayStep & { names?: Names })[];
  gross: string; deductions: string; net: string; employer: string; advanceBalance: string;
}

export async function finishedRun(tx: Executor, runId: string): Promise<FinishedRun> {
  const run = await one<Omit<FinishedRun, 'status'> & { status: RunStatus }>(tx, sql`
    SELECT r.id, r.number, r.status, r.exclusions, p.name AS "periodName", p.from_date::text AS "from", p.to_date::text AS "to",
      u.full_name AS "approvedBy", r.locked_at AS "lockedAt"
    FROM payroll_runs r JOIN pay_periods p ON p.id = r.period_id LEFT JOIN users u ON u.id = r.approved_by WHERE r.id = ${runId}::uuid`);
  if (!run) throw Object.assign(new PayrollError('run_not_found'), { status: 404 });
  if (run.status !== 'approved' && run.status !== 'locked') throw new PayrollError('run_not_final');
  return run as FinishedRun;
}

type Stored = {
  lineId: string; employeeId: string; code: string; names: Names; department: Names | null; designation: Names | null; versionId: string;
  attendance: LineAttendance; gross: string; deductions: string; net: string; breakdown: { steps: PayStep[]; employer?: string; recovered?: string; advanceBalanceAfter?: string };
};

/** The run's lines in employee-code order, or one employee's. Component names come from the rule version used. */
export async function runLines(tx: Executor, run: FinishedRun, employeeId?: string): Promise<SlipLine[]> {
  const stored = await rows<Stored>(tx, sql`
    SELECT l.id AS "lineId", l.employee_id AS "employeeId", e.code, e.names, d.names AS department, g.names AS designation,
      l.rule_version_id AS "versionId", l.attendance, l.gross::text AS gross, l.deductions::text AS deductions, l.net::text AS net, l.breakdown
    FROM payroll_run_lines l JOIN employees e ON e.id = l.employee_id
      LEFT JOIN departments d ON d.id = e.department_id LEFT JOIN designations g ON g.id = e.designation_id
    WHERE l.run_id = ${run.id}::uuid ${employeeId ? sql`AND l.employee_id = ${employeeId}::uuid` : sql``} ORDER BY e.code`);
  if (!stored.length) return [];
  const versions = [...new Set(stored.map((l) => l.versionId))];
  const components = await rows<{ versionId: string; key: string; names: Names; sort: number }>(tx, sql`
    SELECT version_id AS "versionId", key, names, sort FROM pay_components
    WHERE version_id IN (${sql.join(versions.map((v) => sql`${v}::uuid`), sql`, `)})`);
  const named = new Map(components.map((c) => [`${c.versionId}:${c.key}`, c.names]));
  // Runs not locked yet (and runs locked before the balance was kept) work it out from what is booked.
  const balances = new Map<string, string>();
  const missing = stored.filter((l) => l.breakdown.advanceBalanceAfter === undefined).map((l) => l.employeeId);
  if (missing.length) {
    const list = sql.join(missing.map((id) => sql`${id}::uuid`), sql`, `);
    const open = await rows<{ employeeId: string; balance: string }>(tx, run.status === 'approved'
      ? sql`SELECT employee_id AS "employeeId", sum(balance)::text AS balance FROM advances
          WHERE employee_id IN (${list}) AND issued_on <= ${run.to}::date GROUP BY employee_id`
      : sql`SELECT a.employee_id AS "employeeId", sum(a.amount - COALESCE((SELECT sum(v.amount) FROM advance_recoveries v
            JOIN payroll_run_lines l ON l.id = v.run_line_id JOIN payroll_runs r ON r.id = l.run_id JOIN pay_periods p ON p.id = r.period_id
            WHERE v.advance_id = a.id AND p.to_date <= ${run.to}::date), 0))::text AS balance
          FROM advances a WHERE a.employee_id IN (${list}) AND a.issued_on <= ${run.to}::date GROUP BY a.employee_id`);
    for (const o of open) balances.set(o.employeeId, o.balance);
  }
  return stored.map((l) => {
    // An approved run has not booked its recovery yet, so it comes off the open balance here.
    const computed = dec(balances.get(l.employeeId) ?? '0').minus(run.status === 'approved' ? (l.breakdown.recovered ?? '0') : '0');
    return {
      lineId: l.lineId, employeeId: l.employeeId, code: l.code, names: l.names, department: l.department, designation: l.designation,
      attendance: l.attendance, leftOut: run.exclusions.filter((e) => e.key.startsWith(`${l.employeeId}:`)).length,
      steps: l.breakdown.steps.map((s) => ({ ...s, names: named.get(`${l.versionId}:${s.adjusts ?? s.key}`) })),
      gross: l.gross, deductions: l.deductions, net: l.net, employer: l.breakdown.employer ?? '0',
      advanceBalance: l.breakdown.advanceBalanceAfter ?? (computed.isNegative() ? '0' : computed.toString()),
    };
  });
}

export type Omitted = { employeeId: string; code: string; names: Names; reason: 'no_bank' | 'check_bank' | 'nothing_due' };

/** Who goes into the bank file and who does not, with the current account of each. */
export async function bankData(tx: Executor, runId: string, locale: string) {
  const run = await finishedRun(tx, runId);
  const config: PayrollConfig = await payrollConfig(tx);
  const lines = await runLines(tx, run);
  const accounts = await rows<{ employeeId: string; stored: string | null }>(tx, sql`
    SELECT DISTINCT ON (employee_id) employee_id AS "employeeId", bank_details_encrypted AS stored FROM employee_pay_profiles
    WHERE employee_id IN (SELECT employee_id FROM payroll_run_lines WHERE run_id = ${runId}::uuid)
    ORDER BY employee_id, effective_from DESC`);
  const byEmployee = new Map(accounts.map((a) => [a.employeeId, a.stored]));
  const paid: BankRow[] = [];
  const omitted: Omitted[] = [];
  for (const l of lines) {
    const skip = (reason: Omitted['reason']) => omitted.push({ employeeId: l.employeeId, code: l.code, names: l.names, reason });
    if (dec(l.net).lte(0)) { skip('nothing_due'); continue; }
    const stored = byEmployee.get(l.employeeId);
    if (!stored) { skip('no_bank'); continue; }
    let account: BankAccount | null;
    try {
      account = readBank(decryptBank(stored, l.employeeId, serverEnv().APP_SECRET));
    } catch (e) {
      if (e instanceof PayrollError) throw new PayrollError(e.code, { employee: l.code });
      throw e;
    }
    if (!account) { skip('check_bank'); continue; }
    paid.push({ code: l.code, name: l.names[locale as keyof Names] || l.names.en || l.code, account, amount: dec(l.net).toFixed(config.places),
      currency: config.currencyCode, periodName: run.periodName, from: run.from, to: run.to, runNumber: run.number });
  }
  const total = paid.reduce((a, r) => a.plus(r.amount), dec('0')).toFixed(config.places);
  return { run, config, rows: paid, omitted, total };
}
