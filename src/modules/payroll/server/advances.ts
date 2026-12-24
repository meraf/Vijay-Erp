import { dec } from '@/lib/decimal';
import { newId } from '@/lib/ids';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { writeAudit } from '@/modules/audit/server';
import type { AdvanceInput } from '../lib/advance';
import { PayrollError } from '../lib/engine';

type Ctx = { actor: { userId: string | null; label: string }; now?: Date };

export async function createAdvance(tx: Executor, input: AdvanceInput, ctx: Ctx) {
  if (dec(input.perPeriod).gt(input.amount)) throw new PayrollError('installment_too_high');
  const employee = await one(tx, sql`SELECT id FROM employees WHERE id = ${input.employeeId}::uuid AND status = 'active'`);
  if (!employee) throw new PayrollError('employee_not_found');
  const id = newId();
  const plan = { perPeriod: input.perPeriod };
  await tx.execute(sql`INSERT INTO advances (id, employee_id, amount, issued_on, recovery_plan, balance)
    VALUES (${id}::uuid, ${input.employeeId}::uuid, ${input.amount}::numeric, ${input.issuedOn}::date, ${jsonb(plan)}, ${input.amount}::numeric)`);
  await writeAudit(tx, { action: 'payroll.advance.create', entityType: 'advance', entityId: id,
    actor: { userId: ctx.actor.userId, label: ctx.actor.label }, at: ctx.now ?? new Date(), after: input });
  return { id };
}

export function listAdvances(tx: Executor) {
  return rows(tx, sql`SELECT id, employee_id AS "employeeId", amount::text AS amount, balance::text AS balance,
    issued_on::text AS "issuedOn", recovery_plan AS "recoveryPlan" FROM advances ORDER BY issued_on DESC, id DESC LIMIT 200`);
}
