// Who a period pays, who it leaves out and which of their days are still unverified.
import { rows, sql, type Executor } from '@/modules/inventory/server/sql';
import type { PayComponent, PayInput } from '../lib/engine';
import type { MissingEmployee, Names, UnverifiedDay } from '../lib/types';

export interface Profile {
  employeeId: string; code: string; names: Names; payType: PayInput['payType']; baseRate: string; ruleSetId: string;
  overrides: Record<string, Partial<PayComponent>>;
}
type Span = { from: string; to: string };

/** Latest profile per employee employed in the period. Someone who is no longer active needs an end date. */
export const eligibleProfiles = (tx: Executor, p: Span) => rows<Profile>(tx, sql`
  SELECT DISTINCT ON (p.employee_id) p.employee_id AS "employeeId", e.code, e.names, p.pay_type AS "payType", p.base_rate::text AS "baseRate",
    p.rule_set_id AS "ruleSetId", p.component_overrides AS overrides
  FROM employee_pay_profiles p JOIN employees e ON e.id = p.employee_id
  WHERE p.effective_from <= ${p.to}::date AND e.join_date <= ${p.to}::date AND (e.end_date IS NULL OR e.end_date >= ${p.from}::date)
    AND (e.status = 'active' OR e.end_date IS NOT NULL)
  ORDER BY p.employee_id, p.effective_from DESC`);

/** Employed in the period but not paid by the run, with the reason. */
export const missingEmployees = (tx: Executor, p: Span) => rows<MissingEmployee>(tx, sql`
  SELECT e.id AS "employeeId", e.code, e.names,
    CASE WHEN e.status <> 'active' AND e.end_date IS NULL THEN 'no_end_date' ELSE 'no_profile' END AS reason
  FROM employees e
  WHERE e.join_date <= ${p.to}::date AND (e.end_date IS NULL OR e.end_date >= ${p.from}::date)
    AND (e.status = 'active' OR e.end_date IS NOT NULL OR EXISTS (SELECT 1 FROM employee_pay_profiles x WHERE x.employee_id = e.id))
    AND NOT ((e.status = 'active' OR e.end_date IS NOT NULL)
      AND EXISTS (SELECT 1 FROM employee_pay_profiles x WHERE x.employee_id = e.id AND x.effective_from <= ${p.to}::date))
  ORDER BY e.code`);

export async function unverifiedDays(tx: Executor, p: Span, employeeIds: string[]) {
  if (!employeeIds.length) return [];
  const list = await rows<Omit<UnverifiedDay, 'key'>>(tx, sql`
    SELECT d.employee_id AS "employeeId", e.code, e.names, d.work_date::text AS "workDate", d.flags
    FROM attendance_days d JOIN employees e ON e.id = d.employee_id
    WHERE NOT d.verified AND d.work_date BETWEEN ${p.from}::date AND ${p.to}::date
      AND d.work_date >= e.join_date AND (e.end_date IS NULL OR d.work_date <= e.end_date)
      AND d.employee_id IN (${sql.join(employeeIds.map((id) => sql`${id}::uuid`), sql`, `)})
    ORDER BY d.work_date, e.code`);
  return list.map((d) => ({ ...d, key: `${d.employeeId}:${d.workDate}` }));
}
