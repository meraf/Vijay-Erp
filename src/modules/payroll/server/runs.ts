import { dec } from '@/lib/decimal';
import { newId } from '@/lib/ids';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { writeAudit } from '@/modules/audit/server';
import { allocateNumber } from '@/modules/numbering/server';
import { plantDate } from '@/modules/batches/lib/shifts';
import { plantZone } from '@/modules/attendance/server/common';
import { PayrollError } from '../lib/engine';
import { MAX_PERIOD_DAYS, periodDays } from '../lib/period';
import type { Exclusion, PeriodRow, RunRow, RunStatus, RunTotals } from '../lib/types';
import { computeLines, type Params } from './compute';
import { payrollConfig } from './config';
import { eligibleProfiles, unverifiedDays } from './eligibility';
import { recomputeRange } from '@/modules/attendance/server/days';

export type Ctx = { actor: { userId: string | null; label: string; can?: (p: string) => boolean }; now?: Date };
export interface CalcInput { periodId: string; exclusions: Exclusion[] }
export const audit = (tx: Executor, ctx: Ctx, action: string, id: string, after: unknown) =>
  writeAudit(tx, { action, entityType: 'payroll', entityId: id, actor: { userId: ctx.actor.userId, label: ctx.actor.label }, at: ctx.now ?? new Date(), after });
/** Every change to periods, runs and adjustments takes this lock, so two users cannot interleave. */
export const payrollLock = (tx: Executor) => tx.execute(sql`SELECT pg_advisory_xact_lock(727277)`);
export const today = async (tx: Executor, now: Date) => plantDate(now, await plantZone(tx));

export async function createPeriod(tx: Executor, p: { name: string; from: string; to: string }, ctx: Ctx) {
  if (p.to < p.from) throw new PayrollError('invalid_period');
  if (periodDays(p.from, p.to) > MAX_PERIOD_DAYS) throw new PayrollError('period_too_long', { max: String(MAX_PERIOD_DAYS) });
  await payrollLock(tx);
  if (await one(tx, sql`SELECT 1 AS x FROM pay_periods WHERE from_date <= ${p.to}::date AND to_date >= ${p.from}::date`)) throw new PayrollError('period_overlap');
  const id = newId();
  await tx.execute(sql`INSERT INTO pay_periods (id, name, from_date, to_date) VALUES (${id}::uuid, ${p.name}, ${p.from}::date, ${p.to}::date)`);
  await audit(tx, ctx, 'payroll.period.create', id, p);
  return { id };
}

/** Only a period nothing has been calculated or entered for, so a mistyped date can be put right. */
export async function deletePeriod(tx: Executor, id: string, ctx: Ctx) {
  await payrollLock(tx);
  const period = await one<{ name: string; from: string; to: string }>(tx, sql`SELECT name, from_date::text AS "from", to_date::text AS "to" FROM pay_periods WHERE id = ${id}::uuid`);
  if (!period) throw new PayrollError('period_not_found');
  if (await one(tx, sql`SELECT 1 AS x FROM payroll_runs WHERE period_id = ${id}::uuid UNION ALL SELECT 1 FROM payroll_adjustments WHERE period_id = ${id}::uuid`)) throw new PayrollError('period_in_use');
  await tx.execute(sql`DELETE FROM pay_periods WHERE id = ${id}::uuid`);
  await audit(tx, ctx, 'payroll.period.delete', id, period);
  return { id };
}

export const listPeriods = (tx: Executor) => rows<PeriodRow>(tx, sql`SELECT p.id, p.name, p.from_date::text AS "from", p.to_date::text AS "to", p.status,
  r.id AS "runId", r.number AS "runNumber", r.status AS "runStatus", r.totals->>'net' AS net
  FROM pay_periods p LEFT JOIN payroll_runs r ON r.period_id = p.id ORDER BY p.from_date DESC LIMIT 200`);

export const listRuns = (tx: Executor) => rows<RunRow>(tx, sql`SELECT r.id, r.number, r.status, r.totals, p.id AS "periodId", p.name AS period,
  p.from_date::text AS "from", p.to_date::text AS "to", u.full_name AS "approvedBy", r.approved_at AS "approvedAt", r.locked_at AS "lockedAt"
  FROM payroll_runs r JOIN pay_periods p ON p.id = r.period_id LEFT JOIN users u ON u.id = r.approved_by ORDER BY p.from_date DESC LIMIT 200`);

interface PeriodDates { id: string; from: string; to: string }
async function periodById(tx: Executor, id: string) {
  const period = await one<PeriodDates>(tx, sql`SELECT id, from_date::text AS "from", to_date::text AS "to" FROM pay_periods WHERE id = ${id}::uuid FOR UPDATE`);
  if (!period) throw new PayrollError('period_not_found');
  return period;
}

/** Brings attendance up to date for the verification panel. Writes only attendance days. */
export async function checkAttendance(tx: Executor, periodId: string, ctx: Ctx) {
  const period = await periodById(tx, periodId);
  const ids = (await eligibleProfiles(tx, period)).map((p) => p.employeeId);
  if (ids.length) await recomputeRange(tx, period.from, period.to, { employeeIds: ids, now: ctx.now });
  return { unverified: (await unverifiedDays(tx, period, ids)).length };
}

/** Creates the period's run, or recalculates it while it is not yet approved. */
export async function calculateRun(tx: Executor, input: CalcInput, ctx: Ctx) {
  await payrollLock(tx);
  const period = await periodById(tx, input.periodId);
  const old = await one<{ id: string; status: RunStatus; exclusions: Exclusion[] }>(tx, sql`SELECT id, status, exclusions FROM payroll_runs WHERE period_id = ${input.periodId}::uuid FOR UPDATE`);
  if (old && !['draft', 'calculated', 'under_review'].includes(old.status)) throw new PayrollError('run_state');
  // Leaving a day out of pay is an approver's decision; anyone who may calculate can keep an earlier one.
  const kept = new Set((old?.exclusions ?? []).map((e) => `${e.key}\n${e.reason}`));
  if (input.exclusions.some((e) => !kept.has(`${e.key}\n${e.reason}`)) && ctx.actor.can && !ctx.actor.can('payroll.approve')) {
    throw Object.assign(new PayrollError('exclude_forbidden'), { status: 403 });
  }
  const now = ctx.now ?? new Date();
  const config = await payrollConfig(tx);
  const params: Params = { hoursPerDay: config.hoursPerDay, places: config.places, mode: config.mode };
  const id = old?.id ?? newId();
  if (!old) await tx.execute(sql`INSERT INTO payroll_runs (id, number, period_id) VALUES (${id}::uuid, ${await allocateNumber(tx, 'payroll_run', now)}, ${period.id}::uuid)`);
  const computed = await computeLines(tx, period, params, input.exclusions, now);
  await tx.execute(sql`DELETE FROM payroll_run_lines WHERE run_id = ${id}::uuid`);
  let gross = dec('0'), deductions = dec('0'), net = dec('0'), employer = dec('0');
  for (const l of computed.lines) {
    const r = l.result;
    await tx.execute(sql`INSERT INTO payroll_run_lines (id, run_id, employee_id, attendance, rule_version_id, gross, deductions, net, breakdown)
      VALUES (${newId()}::uuid, ${id}::uuid, ${l.employeeId}::uuid, ${jsonb(l.attendance)}, ${l.versionId}::uuid,
      ${r.gross}::numeric, ${r.deductions}::numeric, ${r.net}::numeric, ${jsonb({ ...r, flags: l.flags })})`);
    gross = gross.plus(r.gross); deductions = deductions.plus(r.deductions); net = net.plus(r.net); employer = employer.plus(r.employer);
  }
  const f = (d: typeof gross) => d.toFixed(params.places);
  const totals: RunTotals = { employees: computed.lines.length, gross: f(gross), deductions: f(deductions), net: f(net), employer: f(employer), fingerprint: computed.fingerprint };
  await tx.execute(sql`UPDATE payroll_runs SET status = 'calculated', totals = ${jsonb(totals)}, params = ${jsonb(params)}, exclusions = ${jsonb(input.exclusions)},
    calculated_at = ${now.toISOString()}::timestamptz, calculated_by = ${ctx.actor.userId}::uuid,
    first_approved_by = NULL, first_approved_at = NULL, approved_by = NULL, approved_at = NULL WHERE id = ${id}::uuid`);
  await tx.execute(sql`UPDATE pay_periods SET status = 'processing' WHERE id = ${period.id}::uuid`);
  await audit(tx, ctx, 'payroll.run.calculate', id, { ...totals, params, exclusions: input.exclusions });
  return { id, totals };
}

async function lockedRun(tx: Executor, id: string, allowed: RunStatus[]) {
  await payrollLock(tx);
  const run = await one<{ status: RunStatus; periodId: string; totals: RunTotals; params: Params; exclusions: Exclusion[]; firstApprovedBy: string | null }>(tx, sql`
    SELECT status, period_id AS "periodId", totals, params, exclusions, first_approved_by AS "firstApprovedBy" FROM payroll_runs WHERE id = ${id}::uuid FOR UPDATE`);
  if (!run) throw new PayrollError('run_not_found');
  if (!allowed.includes(run.status)) throw new PayrollError('run_state');
  return run;
}

/**
 * Approves a calculated run after working it out again: anything that changed since the review
 * (attendance, rules, profiles, advances, adjustments) sends it back to be recalculated.
 */
export async function approveRun(tx: Executor, id: string, ctx: Ctx) {
  if (!ctx.actor.userId) throw Object.assign(new PayrollError('user_required'), { status: 403 });
  const run = await lockedRun(tx, id, ['calculated', 'under_review']);
  const now = ctx.now ?? new Date();
  const period = await periodById(tx, run.periodId);
  if (period.to >= (await today(tx, now))) throw new PayrollError('period_not_ended');
  // One approved run at a time: a second one would count the same advance balance twice.
  const open = await one<{ number: string }>(tx, sql`SELECT number FROM payroll_runs WHERE status = 'approved' AND id <> ${id}::uuid LIMIT 1`);
  if (open) throw new PayrollError('lock_first', { number: open.number });
  const computed = await computeLines(tx, period, run.params, run.exclusions, now);
  if (computed.blocked.length) throw new PayrollError('unverified_days', { count: String(computed.blocked.length) });
  if (computed.unapplied.length) throw new PayrollError('adjustment_unapplied', { count: String(computed.unapplied.length) });
  if (computed.fingerprint !== run.totals.fingerprint) throw new PayrollError('run_stale');
  const at = now.toISOString();
  const config = await payrollConfig(tx);
  if (config.secondApprover && run.status === 'calculated') {
    await tx.execute(sql`UPDATE payroll_runs SET status = 'under_review', first_approved_by = ${ctx.actor.userId}::uuid, first_approved_at = ${at}::timestamptz WHERE id = ${id}::uuid`);
    await audit(tx, ctx, 'payroll.run.approve_first', id, {});
    return { id, status: 'under_review' as const };
  }
  if (config.secondApprover && run.firstApprovedBy === ctx.actor.userId) throw new PayrollError('same_approver');
  await tx.execute(sql`UPDATE payroll_runs SET status = 'approved', approved_by = ${ctx.actor.userId}::uuid, approved_at = ${at}::timestamptz WHERE id = ${id}::uuid`);
  await tx.execute(sql`UPDATE payroll_adjustments SET approved_by = ${ctx.actor.userId}::uuid WHERE period_id = ${run.periodId}::uuid`);
  await tx.execute(sql`UPDATE pay_periods SET status = 'approved' WHERE id = ${run.periodId}::uuid`);
  await audit(tx, ctx, 'payroll.run.approve', id, {});
  return { id, status: 'approved' as const };
}

/** Books advance recoveries (oldest first), then locks the run and its period. */
export async function lockRun(tx: Executor, id: string, ctx: Ctx) {
  const run = await lockedRun(tx, id, ['approved']);
  const period = await periodById(tx, run.periodId);
  const lines = await rows<{ id: string; employeeId: string; recovered: string }>(tx, sql`SELECT id, employee_id AS "employeeId", breakdown->>'recovered' AS recovered FROM payroll_run_lines WHERE run_id = ${id}::uuid`);
  for (const line of lines) {
    let left = dec(line.recovered);
    if (left.lte(0)) continue;
    const open = await rows<{ id: string; balance: string; per: string }>(tx, sql`SELECT id, balance::text AS balance, recovery_plan->>'perPeriod' AS per FROM advances
      WHERE employee_id = ${line.employeeId}::uuid AND balance > 0 AND issued_on <= ${period.to}::date ORDER BY issued_on, id FOR UPDATE`);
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
  // What each person still owes right after this pay, kept so a payslip printed next year shows the same figure.
  await tx.execute(sql`UPDATE payroll_run_lines l SET breakdown = l.breakdown || jsonb_build_object('advanceBalanceAfter',
    (SELECT COALESCE(sum(a.balance), 0)::text FROM advances a WHERE a.employee_id = l.employee_id AND a.issued_on <= ${period.to}::date))
    WHERE l.run_id = ${id}::uuid`);
  await tx.execute(sql`UPDATE pay_periods SET status = 'locked' WHERE id = ${run.periodId}::uuid`);
  await tx.execute(sql`UPDATE payroll_runs SET status = 'locked', locked_at = ${(ctx.now ?? new Date()).toISOString()}::timestamptz WHERE id = ${id}::uuid`);
  await audit(tx, ctx, 'payroll.run.lock', id, {});
  return { id };
}
