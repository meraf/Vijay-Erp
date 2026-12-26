// Works out every line of a period without writing payroll tables, so approval can prove nothing changed since review.
import { dec } from '@/lib/decimal';
import { canonicalJson, sha256Hex } from '@/lib/hash';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { getVerifiedAttendance, recomputeRange } from '@/modules/attendance/server/days';
import { blockingDays, computePay, pickEffective, PayrollError, type PayAdjustment, type PayComponent } from '../lib/engine';
import { fitsMonthlyPay, periodDays } from '../lib/period';
import type { Exclusion, LineAttendance } from '../lib/types';
import { eligibleProfiles, missingEmployees, unverifiedDays } from './eligibility';

export interface Params { hoursPerDay: string; places: number; mode: 'half_up' | 'up' | 'down' }

export async function componentsFor(tx: Executor, ruleSetId: string, date: string) {
  const versions = await rows<{ id: string; effectiveFrom: string }>(tx, sql`SELECT id, effective_from::text AS "effectiveFrom" FROM pay_rule_versions WHERE rule_set_id = ${ruleSetId}::uuid`);
  const version = pickEffective(versions, date);
  if (!version) throw new PayrollError('no_rules');
  const list = await rows<Record<string, unknown>>(tx, sql`SELECT key, names, kind, sort, calculation AS calc, formula, base_ref AS ref, rate::text AS rate,
    amount::text AS amount, min_amount::text AS min, max_amount::text AS max, slabs FROM pay_components WHERE version_id = ${version.id}::uuid ORDER BY sort, key`);
  const components = list.map((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== null)) as unknown as PayComponent & { names: Record<string, string> });
  return { versionId: version.id, components };
}

export async function computeLines(tx: Executor, period: { id: string; from: string; to: string }, params: Params, exclusions: Exclusion[], now: Date) {
  const profiles = await eligibleProfiles(tx, period);
  if (!profiles.length) throw new PayrollError('no_profiles');
  const ids = profiles.map((p) => p.employeeId);
  await recomputeRange(tx, period.from, period.to, { employeeIds: ids, now });
  const unverified = await unverifiedDays(tx, period, ids);
  const blocked = blockingDays(unverified.map((u) => u.key), exclusions);
  const days = await getVerifiedAttendance(tx, ids, period.from, period.to);
  const length = periodDays(period.from, period.to);
  const adjustments = await rows<PayAdjustment & { employeeId: string }>(tx, sql`SELECT id, employee_id AS "employeeId", component_key AS key,
    amount::text AS amount, reason FROM payroll_adjustments WHERE period_id = ${period.id}::uuid ORDER BY id`);
  const paid = new Set(ids);
  const unapplied = adjustments.filter((a) => !paid.has(a.employeeId)).map((a) => a.id);

  const lines = [];
  for (const p of profiles) {
    try {
      const mine = days.filter((d) => d.employeeId === p.employeeId);
      const sum = (k: 'regularMinutes' | 'overtimeMinutes' | 'nightMinutes') => mine.reduce((n, d) => n + d[k], 0);
      const rules = await componentsFor(tx, p.ruleSetId, period.to);
      // Attendance days do not split out weekend or holiday minutes: refuse rather than pay zero.
      if (rules.components.some((c) => c.ref === 'weekend' || c.ref === 'holiday' || /(weekend|holiday)_minutes/.test(c.formula ?? ''))) throw new PayrollError('minutes_unsupported');
      if (p.payType === 'monthly' && !fitsMonthlyPay(period.from, period.to)) throw new PayrollError('monthly_needs_month');
      const own = adjustments.filter((a) => a.employeeId === p.employeeId);
      const usable = new Set(rules.components.filter((c) => c.kind !== 'advance_recovery').map((c) => c.key));
      if (own.some((a) => a.key !== 'other' && !usable.has(a.key))) throw new PayrollError('adjustment_component');
      const adv = (await one<{ balance: string; due: string }>(tx, sql`SELECT COALESCE(sum(balance),0)::text AS balance,
        COALESCE(sum(LEAST(balance, (recovery_plan->>'perPeriod')::numeric)),0)::text AS due
        FROM advances WHERE employee_id = ${p.employeeId}::uuid AND balance > 0 AND issued_on <= ${period.to}::date`))!;
      // Only the first recovery component takes the instalment, so two of them can never recover twice.
      const recovery = [...rules.components].sort((a, b) => a.sort - b.sort).find((c) => c.kind === 'advance_recovery')?.key;
      const components = rules.components.map((c) => ({ ...c, ...p.overrides[c.key],
        ...(c.kind === 'advance_recovery' ? { calc: 'fixed' as const, amount: c.key === recovery ? adv.due : '0' } : {}) }));
      const payableDays = String(mine.filter((d) => ['present', 'leave', 'holiday', 'weekly_off'].includes(d.status)).length);
      const minutes = { regular: sum('regularMinutes'), overtime: sum('overtimeMinutes'), night: sum('nightMinutes'), weekend: 0, holiday: 0 };
      const result = computePay({ payType: p.payType, baseRate: p.baseRate, hoursPerDay: params.hoursPerDay, payableDays, periodDays: String(length),
        minutes, components, advanceBalance: adv.balance, rounding: { mode: params.mode, places: params.places }, adjustments: own });
      const flags: string[] = [];
      if (payableDays === '0') flags.push('no_days');
      if (!recovery && dec(adv.balance).gt(0)) flags.push('no_recovery');
      if (unverified.some((u) => u.employeeId === p.employeeId)) flags.push('excluded_days');
      const count = (status: string) => mine.filter((d) => d.status === status).length;
      const attendance: LineAttendance = { regular: minutes.regular, overtime: minutes.overtime, night: minutes.night, payableDays, periodDays: String(length),
        present: count('present'), leave: count('leave'), holiday: count('holiday'), weeklyOff: count('weekly_off'), absent: count('absent') };
      lines.push({ employeeId: p.employeeId, code: p.code, versionId: rules.versionId, attendance, result, flags });
    } catch (e) {
      // Name the employee, so a failing rule or deduction can be found.
      if (e instanceof PayrollError) throw new PayrollError(e.code, { ...e.params, employee: p.code });
      throw e;
    }
  }
  const fingerprint = await sha256Hex(canonicalJson(
    [...lines].sort((a, b) => a.employeeId.localeCompare(b.employeeId)).map((l) => ({
      e: l.employeeId, v: l.versionId, a: l.attendance, n: l.result.net, s: l.result.steps.map((s) => [s.key, s.amount, s.adjusts]),
    }))));
  const missing = await missingEmployees(tx, period);
  return { lines, unverified, blocked, unapplied, missing, fingerprint };
}
