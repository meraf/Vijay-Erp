// Everything the run screen shows for one period, read without changing anything.
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { PayrollError, type PayStep } from '../lib/engine';
import { missingSince } from '../lib/diff';
import type { Exclusion, LineAttendance, Names, RunDetail, RunLine, Unapplied } from '../lib/types';
import { payrollConfig } from './config';
import { eligibleProfiles, missingEmployees, unverifiedDays } from './eligibility';
import { today } from './runs';

type StoredLine = {
  employeeId: string; code: string; names: Names; versionId: string; attendance: LineAttendance; gross: string; deductions: string; net: string;
  breakdown: { steps: PayStep[]; flags?: string[]; employer?: string };
};
const linesOf = (tx: Executor, runId: string) => rows<StoredLine>(tx, sql`
  SELECT l.employee_id AS "employeeId", e.code, e.names, l.rule_version_id AS "versionId", l.attendance, l.gross::text AS gross,
    l.deductions::text AS deductions, l.net::text AS net, l.breakdown
  FROM payroll_run_lines l JOIN employees e ON e.id = l.employee_id WHERE l.run_id = ${runId}::uuid ORDER BY e.code`);

export async function runDetail(tx: Executor, periodId: string, now = new Date()): Promise<RunDetail> {
  const period = await one<{ id: string; name: string; from: string; to: string; status: RunDetail['period']['status'] }>(tx, sql`
    SELECT id, name, from_date::text AS "from", to_date::text AS "to", status FROM pay_periods WHERE id = ${periodId}::uuid`);
  if (!period) throw Object.assign(new PayrollError('period_not_found'), { status: 404 });
  const run = await one<NonNullable<RunDetail['run']> & { exclusions: Exclusion[] }>(tx, sql`
    SELECT r.id, r.number, r.status, r.totals, r.exclusions, r.calculated_at AS "calculatedAt", r.locked_at AS "lockedAt", cu.full_name AS "calculatedBy",
      r.first_approved_by AS "firstApprovedById", fu.full_name AS "firstApprovedBy", au.full_name AS "approvedBy", r.approved_at AS "approvedAt"
    FROM payroll_runs r LEFT JOIN users cu ON cu.id = r.calculated_by LEFT JOIN users fu ON fu.id = r.first_approved_by
      LEFT JOIN users au ON au.id = r.approved_by WHERE r.period_id = ${periodId}::uuid`);
  const config = await payrollConfig(tx);
  const stored = run ? await linesOf(tx, run.id) : [];
  const editable = !run || !['approved', 'locked'].includes(run.status);

  // After approval the verification panel is history: nothing on it can change the pay any more.
  const profiles = editable ? await eligibleProfiles(tx, period) : [];
  const unverified = editable ? await unverifiedDays(tx, period, profiles.map((p) => p.employeeId)) : [];
  const missing = editable ? await missingEmployees(tx, period) : [];
  const paid = new Set(profiles.map((p) => p.employeeId));
  const unapplied = editable ? (await rows<Unapplied>(tx, sql`SELECT a.id AS "adjustmentId", e.id AS "employeeId", e.code, e.names
    FROM payroll_adjustments a JOIN employees e ON e.id = a.employee_id WHERE a.period_id = ${periodId}::uuid ORDER BY e.code`)).filter((a) => !paid.has(a.employeeId)) : [];

  const prior = await one<{ id: string; number: string; net: string }>(tx, sql`
    SELECT r.id, r.number, r.totals->>'net' AS net FROM payroll_runs r JOIN pay_periods p ON p.id = r.period_id
    WHERE r.status IN ('approved','locked') AND p.to_date < ${period.from}::date ORDER BY p.to_date DESC LIMIT 1`);
  const before = prior ? await linesOf(tx, prior.id) : [];
  const byEmployee = new Map(before.map((l) => [l.employeeId, l]));

  const versions = [...new Set([...stored, ...before].map((l) => l.versionId))];
  const names = versions.length ? await rows<{ versionId: string; key: string; names: Names }>(tx, sql`SELECT version_id AS "versionId", key, names FROM pay_components
    WHERE version_id IN (${sql.join(versions.map((v) => sql`${v}::uuid`), sql`, `)})`) : [];
  const namesFor = (...ids: (string | undefined)[]) => Object.fromEntries(names.filter((n) => ids.includes(n.versionId)).map((n) => [n.key, n.names]));

  const lines: RunLine[] = stored.map((l) => {
    const old = byEmployee.get(l.employeeId);
    return {
      employeeId: l.employeeId, code: l.code, names: l.names, gross: l.gross, deductions: l.deductions, net: l.net, employer: l.breakdown.employer ?? '0',
      attendance: l.attendance, steps: l.breakdown.steps, flags: l.breakdown.flags ?? [],
      componentNames: namesFor(old?.versionId, l.versionId),
      previous: old ? { net: old.net, steps: old.breakdown.steps } : null,
    };
  });
  const { exclusions = [], ...head } = run ?? {};
  return {
    period: { ...period, ended: period.to < (await today(tx, now)) },
    run: run ? (head as NonNullable<RunDetail['run']>) : null,
    exclusions, unverified, missing, unapplied, lines,
    previous: prior ? { number: prior.number, net: prior.net, removed: run && run.status !== 'draft' ? missingSince(stored, before).map((l) => ({ employeeId: l.employeeId, code: l.code, names: l.names, net: l.net })) : [] } : null,
    config,
  };
}
