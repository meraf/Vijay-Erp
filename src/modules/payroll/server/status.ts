import { one, sql, type Executor } from '@/modules/inventory/server/sql';
import { plantDate } from '@/modules/batches/lib/shifts';
import type { RunStatus } from '../lib/types';

export type PayrollStatus = { periodId: string; period: string; runStatus: RunStatus | null; unverified: number } | null;

/**
 * The oldest period that has started and is not locked (the one to work on); when all are locked, the newest.
 * Today's days are left out of the count: a shift still running is not overdue.
 */
export async function payrollStatus(ex: Executor, timeZone: string, now = new Date()): Promise<PayrollStatus> {
  const today = plantDate(now, timeZone);
  const period = await one<{ periodId: string; period: string; from: string; to: string; runStatus: RunStatus | null }>(ex, sql`
    SELECT p.id AS "periodId", p.name AS period, p.from_date::text AS "from", p.to_date::text AS "to", r.status AS "runStatus"
    FROM pay_periods p LEFT JOIN payroll_runs r ON r.period_id = p.id
    ORDER BY (p.status <> 'locked' AND p.from_date <= ${today}::date) DESC,
      CASE WHEN p.status <> 'locked' THEN p.from_date END ASC, p.from_date DESC LIMIT 1`);
  if (!period) return null;
  const n = await one<{ n: number }>(ex, sql`SELECT count(*)::int AS n FROM attendance_days
    WHERE NOT verified AND work_date BETWEEN ${period.from}::date AND ${period.to}::date AND work_date < ${today}::date`);
  return { periodId: period.periodId, period: period.period, runStatus: period.runStatus, unverified: n?.n ?? 0 };
}
