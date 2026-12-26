// Dated corrections. A locked period is never edited: the correction is paid in a period that is still open.
import { newId } from '@/lib/ids';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { PayrollError } from '../lib/engine';
import type { AdjustmentOptions, AdjustmentRow, Names } from '../lib/types';
import type { AdjustmentInput } from '../lib/adjustment';
import { componentsFor } from './compute';
import { eligibleProfiles } from './eligibility';
import { audit, payrollLock, today, type Ctx } from './runs';

const CLOSED = ['approved', 'locked'];

async function openPeriod(tx: Executor, periodId: string) {
  const p = await one<{ id: string; from: string; to: string; status: string }>(tx, sql`SELECT id, from_date::text AS "from", to_date::text AS "to", status FROM pay_periods WHERE id = ${periodId}::uuid FOR UPDATE`);
  if (!p) throw new PayrollError('period_not_found');
  if (CLOSED.includes(p.status)) throw new PayrollError('adjustment_closed');
  return p;
}
/** A changed adjustment makes a calculation (and a first approval) out of date. */
const reopen = (tx: Executor, periodId: string) => tx.execute(sql`UPDATE payroll_runs SET status = 'draft', first_approved_by = NULL, first_approved_at = NULL
  WHERE period_id = ${periodId}::uuid AND status IN ('calculated','under_review')`);

/** Employees the period pays, each with the components that can be corrected. */
export async function adjustmentOptions(tx: Executor, periodId: string): Promise<AdjustmentOptions> {
  const period = await one<{ from: string; to: string }>(tx, sql`SELECT from_date::text AS "from", to_date::text AS "to" FROM pay_periods WHERE id = ${periodId}::uuid`);
  if (!period) throw new PayrollError('period_not_found');
  const sets = new Map<string, { key: string; names: Names }[]>();
  const employees = [];
  for (const p of await eligibleProfiles(tx, period)) {
    let list = sets.get(p.ruleSetId);
    if (!list) {
      try {
        list = (await componentsFor(tx, p.ruleSetId, period.to)).components.filter((c) => c.kind !== 'advance_recovery').map((c) => ({ key: c.key, names: c.names }));
      } catch (e) {
        if (!(e instanceof PayrollError)) throw e;
        list = [];
      }
      sets.set(p.ruleSetId, list);
    }
    employees.push({ employeeId: p.employeeId, code: p.code, names: p.names, components: list });
  }
  return { employees: employees.sort((a, b) => a.code.localeCompare(b.code)) };
}

export async function createAdjustment(tx: Executor, input: AdjustmentInput, ctx: Ctx) {
  if (!ctx.actor.userId) throw Object.assign(new PayrollError('user_required'), { status: 403 });
  await payrollLock(tx);
  const period = await openPeriod(tx, input.periodId);
  const person = (await eligibleProfiles(tx, period)).find((p) => p.employeeId === input.employeeId);
  if (!person) throw new PayrollError('adjustment_no_profile');
  if (input.componentKey !== 'other') {
    const { components } = await componentsFor(tx, person.ruleSetId, period.to);
    if (!components.some((c) => c.key === input.componentKey && c.kind !== 'advance_recovery')) throw new PayrollError('adjustment_component');
  }
  const id = newId();
  const on = await today(tx, ctx.now ?? new Date());
  await tx.execute(sql`INSERT INTO payroll_adjustments (id, employee_id, period_id, component_key, amount, reason, created_by, adjusted_on)
    VALUES (${id}::uuid, ${input.employeeId}::uuid, ${input.periodId}::uuid, ${input.componentKey}, ${input.amount}::numeric, ${input.reason}, ${ctx.actor.userId}::uuid, ${on}::date)`);
  await reopen(tx, input.periodId);
  await audit(tx, ctx, 'payroll.adjustment.create', id, input);
  return { id };
}

export async function removeAdjustment(tx: Executor, id: string, ctx: Ctx) {
  await payrollLock(tx);
  const row = await one<{ periodId: string; employeeId: string; componentKey: string; amount: string; reason: string }>(tx, sql`
    SELECT period_id AS "periodId", employee_id AS "employeeId", component_key AS "componentKey", amount::text AS amount, reason FROM payroll_adjustments WHERE id = ${id}::uuid`);
  if (!row) throw new PayrollError('adjustment_not_found');
  await openPeriod(tx, row.periodId);
  await tx.execute(sql`DELETE FROM payroll_adjustments WHERE id = ${id}::uuid`);
  await reopen(tx, row.periodId);
  await audit(tx, ctx, 'payroll.adjustment.remove', id, row);
  return { id };
}

export const listAdjustments = (tx: Executor) => rows<AdjustmentRow>(tx, sql`
  SELECT a.id, a.employee_id AS "employeeId", e.code, e.names, a.period_id AS "periodId", p.name AS period, a.component_key AS "componentKey",
    (SELECT c.names FROM pay_components c JOIN pay_rule_versions v ON v.id = c.version_id WHERE c.key = a.component_key ORDER BY v.effective_from DESC LIMIT 1) AS "componentNames",
    a.amount::text AS amount, a.reason, a.adjusted_on::text AS "adjustedOn", cu.full_name AS "createdBy", au.full_name AS "approvedBy",
    p.status IN ('approved','locked') AS closed
  FROM payroll_adjustments a JOIN employees e ON e.id = a.employee_id JOIN pay_periods p ON p.id = a.period_id
    LEFT JOIN users cu ON cu.id = a.created_by LEFT JOIN users au ON au.id = a.approved_by
  ORDER BY a.adjusted_on DESC, a.id DESC LIMIT 500`);
