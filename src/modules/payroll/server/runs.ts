import { dec } from '@/lib/decimal';
import { newId } from '@/lib/ids';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { writeAudit } from '@/modules/audit/server';
import { allocateNumber } from '@/modules/numbering/server';
import { getVerifiedAttendance, recomputeRange } from '@/modules/attendance/server/days';
import { blockingDays, computePay, pickEffective, PayrollError, type PayComponent, type PayInput } from '../lib/engine';

type Ctx = { actor: { userId: string | null; label: string }; now?: Date };
export interface CalcInput { periodId: string; hoursPerDay: string; places: number; mode: 'half_up' | 'up' | 'down'; exclusions: { key: string; reason: string }[] }
const audit = (tx: Executor, ctx: Ctx, action: string, id: string, after: unknown) =>
  writeAudit(tx, { action, entityType: 'payroll', entityId: id, actor: { userId: ctx.actor.userId, label: ctx.actor.label }, at: ctx.now ?? new Date(), after });

export async function createPeriod(tx: Executor, p: { name: string; from: string; to: string }, ctx: Ctx) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(727276)`);
  if (await one(tx, sql`SELECT 1 AS x FROM pay_periods WHERE from_date <= ${p.to}::date AND to_date >= ${p.from}::date`)) throw new PayrollError('period_overlap');
  const id = newId();
  await tx.execute(sql`INSERT INTO pay_periods (id, name, from_date, to_date) VALUES (${id}::uuid, ${p.name}, ${p.from}::date, ${p.to}::date)`);
  await audit(tx, ctx, 'payroll.period.create', id, p);
  return { id };
}
export const listPeriods = (tx: Executor) => rows(tx, sql`SELECT id, name, from_date::text AS "from", to_date::text AS "to", status FROM pay_periods ORDER BY from_date DESC LIMIT 100`);
export const listRuns = (tx: Executor) => rows(tx, sql`SELECT r.id, r.number, r.status, r.totals, r.exclusions, p.name AS period FROM payroll_runs r JOIN pay_periods p ON p.id = r.period_id ORDER BY r.number DESC LIMIT 100`);

async function componentsFor(tx: Executor, ruleSetId: string, date: string) {
  const versions = await rows<{ id: string; effectiveFrom: string }>(tx, sql`SELECT id, effective_from::text AS "effectiveFrom" FROM pay_rule_versions WHERE rule_set_id = ${ruleSetId}::uuid`);
  const version = pickEffective(versions, date);
  if (!version) throw new PayrollError('no_rules');
  const list = await rows<Record<string, unknown>>(tx, sql`SELECT key, kind, sort, calculation AS calc, formula, base_ref AS ref, rate::text AS rate,
    amount::text AS amount, min_amount::text AS min, max_amount::text AS max, slabs FROM pay_components WHERE version_id = ${version.id}::uuid`);
  const components = list.map((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== null)) as unknown as PayComponent);
  return { versionId: version.id, components };
}

/** Creates the period's run, or recalculates it while it is not yet approved. */
export async function calculateRun(tx: Executor, input: CalcInput, ctx: Ctx) {
  const period = await one<{ from: string; to: string }>(tx, sql`SELECT from_date::text AS "from", to_date::text AS "to" FROM pay_periods WHERE id = ${input.periodId}::uuid FOR UPDATE`);
  if (!period) throw new PayrollError('period_not_found');
  const old = await one<{ id: string; status: string }>(tx, sql`SELECT id, status FROM payroll_runs WHERE period_id = ${input.periodId}::uuid`);
  if (old && !['draft', 'calculated', 'under_review'].includes(old.status)) throw new PayrollError('run_state');
  const now = ctx.now ?? new Date();
  const id = old?.id ?? newId();
  if (!old) await tx.execute(sql`INSERT INTO payroll_runs (id, number, period_id) VALUES (${id}::uuid, ${await allocateNumber(tx, 'payroll_run', now)}, ${input.periodId}::uuid)`);
  await tx.execute(sql`DELETE FROM payroll_run_lines WHERE run_id = ${id}::uuid`);

  const profiles = await rows<{ employeeId: string; payType: PayInput['payType']; baseRate: string; ruleSetId: string; overrides: Record<string, Partial<PayComponent>> }>(tx, sql`
    SELECT DISTINCT ON (p.employee_id) p.employee_id AS "employeeId", p.pay_type AS "payType", p.base_rate::text AS "baseRate",
      p.rule_set_id AS "ruleSetId", p.component_overrides AS overrides
    FROM employee_pay_profiles p JOIN employees e ON e.id = p.employee_id
    WHERE p.effective_from <= ${period.to}::date AND e.join_date <= ${period.to}::date AND (e.end_date IS NULL OR e.end_date >= ${period.from}::date)
    ORDER BY p.employee_id, p.effective_from DESC`);
  if (!profiles.length) throw new PayrollError('no_profiles');
  const ids = profiles.map((p) => p.employeeId);
  await recomputeRange(tx, period.from, period.to, { employeeIds: ids, now });
  const unverified = await rows<{ key: string }>(tx, sql`SELECT employee_id::text || ':' || work_date::text AS key FROM attendance_days
    WHERE NOT verified AND work_date BETWEEN ${period.from}::date AND ${period.to}::date`);
  const blocked = blockingDays(unverified.map((u) => u.key).filter((k) => ids.includes(k.split(':')[0]!)), input.exclusions);
  const days = await getVerifiedAttendance(tx, ids, period.from, period.to);
  const periodDays = (Date.parse(period.to) - Date.parse(period.from)) / 86_400_000 + 1;
  let gross = dec('0'), deductions = dec('0'), net = dec('0');

  for (const p of profiles) {
    const mine = days.filter((d) => d.employeeId === p.employeeId);
    const sum = (k: 'regularMinutes' | 'overtimeMinutes' | 'nightMinutes') => mine.reduce((n, d) => n + d[k], 0);
    const rules = await componentsFor(tx, p.ruleSetId, period.to);
    // Attendance days do not yet split out weekend or holiday minutes: refuse rather than pay zero.
    if (rules.components.some((c) => c.ref === 'weekend' || c.ref === 'holiday' || /(weekend|holiday)_minutes/.test(c.formula ?? ''))) throw new PayrollError('minutes_unsupported');
    const adv = await one<{ balance: string; due: string }>(tx, sql`SELECT COALESCE(sum(balance),0)::text AS balance,
      COALESCE(sum(LEAST(balance, (recovery_plan->>'perPeriod')::numeric)),0)::text AS due FROM advances WHERE employee_id = ${p.employeeId}::uuid AND issued_on <= ${period.to}::date`);
    const components = rules.components.map((c) => ({ ...c, ...p.overrides[c.key], ...(c.kind === 'advance_recovery' ? { calc: 'fixed' as const, amount: adv!.due } : {}) }));
    const payableDays = String(mine.filter((d) => ['present', 'leave', 'holiday', 'weekly_off'].includes(d.status)).length);
    const minutes = { regular: sum('regularMinutes'), overtime: sum('overtimeMinutes'), night: sum('nightMinutes'), weekend: 0, holiday: 0 };
    const r = computePay({ payType: p.payType, baseRate: p.baseRate, hoursPerDay: input.hoursPerDay, payableDays, periodDays: String(periodDays),
      minutes, components, advanceBalance: adv!.balance, rounding: { mode: input.mode, places: input.places } });
    await tx.execute(sql`INSERT INTO payroll_run_lines (id, run_id, employee_id, attendance, rule_version_id, gross, deductions, net, breakdown)
      VALUES (${newId()}::uuid, ${id}::uuid, ${p.employeeId}::uuid, ${jsonb({ ...minutes, payableDays, periodDays })}, ${rules.versionId}::uuid,
      ${r.gross}::numeric, ${r.deductions}::numeric, ${r.net}::numeric, ${jsonb(r)})`);
    gross = gross.plus(r.gross); deductions = deductions.plus(r.deductions); net = net.plus(r.net);
  }
  const totals = { employees: profiles.length, gross: gross.toFixed(input.places), deductions: deductions.toFixed(input.places), net: net.toFixed(input.places), blocked };
  await tx.execute(sql`UPDATE payroll_runs SET status = 'calculated', totals = ${jsonb(totals)}, exclusions = ${jsonb(input.exclusions)},
    calculated_at = ${now.toISOString()}::timestamptz, calculated_by = ${ctx.actor.userId}::uuid WHERE id = ${id}::uuid`);
  await audit(tx, ctx, 'payroll.run.calculate', id, { ...totals, exclusions: input.exclusions });
  return { id, totals };
}

async function lockedRow(tx: Executor, id: string, status: string) {
  const run = await one<{ status: string; periodId: string; blocked: string[] }>(tx, sql`SELECT status, period_id AS "periodId", COALESCE(totals->'blocked','[]') AS blocked FROM payroll_runs WHERE id = ${id}::uuid FOR UPDATE`);
  if (!run) throw new PayrollError('run_not_found');
  if (run.status !== status) throw new PayrollError('run_state');
  return run;
}
export async function approveRun(tx: Executor, id: string, ctx: Ctx) {
  const run = await lockedRow(tx, id, 'calculated');
  if (run.blocked.length) throw new PayrollError('unverified_days', { count: String(run.blocked.length) });
  await tx.execute(sql`UPDATE payroll_runs SET status = 'approved', approved_by = ${ctx.actor.userId}::uuid WHERE id = ${id}::uuid`);
  await tx.execute(sql`UPDATE pay_periods SET status = 'approved' WHERE id = ${run.periodId}::uuid`);
  await audit(tx, ctx, 'payroll.run.approve', id, {});
  return { id };
}
/** Books advance recoveries (oldest first), then locks the run and its period. */
export async function lockRun(tx: Executor, id: string, ctx: Ctx) {
  const run = await lockedRow(tx, id, 'approved');
  const lines = await rows<{ id: string; employeeId: string; recovered: string }>(tx, sql`SELECT id, employee_id AS "employeeId", breakdown->>'recovered' AS recovered FROM payroll_run_lines WHERE run_id = ${id}::uuid`);
  for (const line of lines) {
    let left = dec(line.recovered);
    if (left.lte(0)) continue;
    const open = await rows<{ id: string; balance: string; per: string }>(tx, sql`SELECT id, balance::text AS balance, recovery_plan->>'perPeriod' AS per FROM advances
      WHERE employee_id = ${line.employeeId}::uuid AND balance > 0 ORDER BY issued_on, id FOR UPDATE`);
    for (const a of open) {
      const cap = dec(a.balance).lt(a.per) ? dec(a.balance) : dec(a.per);
      const take = left.lt(cap) ? left : cap;
      if (take.lte(0)) break;
      await tx.execute(sql`INSERT INTO advance_recoveries (id, advance_id, run_line_id, amount) VALUES (${newId()}::uuid, ${a.id}::uuid, ${line.id}::uuid, ${take.toFixed(3)}::numeric)`);
      await tx.execute(sql`UPDATE advances SET balance = balance - ${take.toFixed(3)}::numeric WHERE id = ${a.id}::uuid`);
      left = left.minus(take);
    }
    if (left.gt(0)) throw new PayrollError('run_state');
  }
  await tx.execute(sql`UPDATE pay_periods SET status = 'locked' WHERE id = ${run.periodId}::uuid`);
  await tx.execute(sql`UPDATE payroll_runs SET status = 'locked', locked_at = ${(ctx.now ?? new Date()).toISOString()}::timestamptz WHERE id = ${id}::uuid`);
  await audit(tx, ctx, 'payroll.run.lock', id, {});
  return { id };
}
