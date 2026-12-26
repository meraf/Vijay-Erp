import { readdirSync, readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Tx } from '@/db/client';
import { newId } from '@/lib/ids';
import * as att from '@/modules/attendance/server';
import { adjustmentOptions, createAdjustment, listAdjustments, removeAdjustment } from './server/adjustments';
import { createAdvance, listAdvances } from './server/advances';
import { approveRun, calculateRun, checkAttendance, createPeriod, deletePeriod, listPeriods, listRuns, lockRun } from './server/runs';
import { saveProfiles, saveVersion } from './server/setup';
import { runDetail } from './server/view';

/** Runs only with PG_TEST_URL set. Each run uses its own schema and drops it at the end. */
const url = process.env.PG_TEST_URL;
const schema = `pay_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
let sql: postgres.Sql;
let orm: ReturnType<typeof drizzle>;
const run = <T>(fn: (tx: Tx) => Promise<T>) => orm.transaction((tx) => fn(tx as unknown as Tx));
const first = newId(), second = newId();
const as = (userId: string, now: string, denied: string[] = []) => ({ actor: { userId, label: 'payroll', can: (p: string) => !denied.includes(p) }, now: new Date(now) });
const manager = as(first, '2026-04-05T09:00:00Z');
const other = as(second, '2026-04-05T10:00:00Z');
const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as { code?: string }).code; } };
const names = { en: 'Test', hi: '', am: '', om: '' };
const setting = (key: string, value: boolean) => sql`INSERT INTO app_settings (key, scope, scope_id, value) VALUES (${key}, 'global', '', ${String(value)}::text::jsonb)
  ON CONFLICT (key, scope, scope_id) DO UPDATE SET value = EXCLUDED.value`;

describe.skipIf(!url)('payroll runs (database)', () => {
  let employee = '', unprofiled = '', ruleSet = '', march = '', april = '', runId = '';
  const detail = (periodId: string) => run((tx) => runDetail(tx, periodId, manager.now));
  const punch = (date: string, time: string, direction: string) =>
    run((tx) => att.addManualPunch(tx, { employeeId: employee, at: `${date}T${time}:00+03:00`, direction, reasonCode: 'forgot_punch', note: 'gate' }, manager));

  beforeAll(async () => {
    sql = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: `${schema},public` } });
    await sql.unsafe(`CREATE SCHEMA ${schema}`);
    const dir = new URL('../../../db/migrations/', import.meta.url);
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) await sql.unsafe(readFileSync(new URL(file, dir), 'utf8'));
    for (const [id, name] of [[first, 'pay-one'], [second, 'pay-two']] as const) await sql`INSERT INTO users ${sql({ id, username: name, full_name: name, password_hash: 'x' })}`;
    orm = drizzle(sql);
    const shiftId = (await run((tx) => att.saveShift(tx, { names, start: '06:00', end: '14:00', breakMinutes: 30 }, manager))).id;
    employee = (await run((tx) => att.createEmployee(tx, { names, shiftId, joinDate: '2026-03-01' }, manager))).id;
    unprofiled = (await run((tx) => att.createEmployee(tx, { names, shiftId, joinDate: '2026-03-01' }, manager))).id;
    ruleSet = (await run((tx) => saveVersion(tx, {
      names, effectiveFrom: '2026-01-01', components: [
        { key: 'basic', names, kind: 'earning', calc: 'basic', taxable: true, sort: 10 },
        { key: 'tax', names, kind: 'deduction', calc: 'percent_of', ref: 'gross', rate: '10', taxable: false, sort: 20 },
        { key: 'advance', names, kind: 'advance_recovery', calc: 'fixed', taxable: false, sort: 30 },
      ],
    }, manager))).ruleSetId;
    await run((tx) => saveProfiles(tx, { employeeIds: [employee], effectiveFrom: '2026-01-01', payType: 'monthly', baseRate: '31000', ruleSetId: ruleSet, overrides: {} }, manager));
    await run((tx) => createAdvance(tx, { employeeId: employee, amount: '1000', perPeriod: '600', issuedOn: '2026-03-02' }, manager));
  }, 60_000);
  afterAll(async () => {
    if (!sql) return;
    await sql.unsafe(`DROP SCHEMA ${schema} CASCADE`);
    await sql.end();
  });

  it('creates periods, refuses overlaps and deletes only unused ones', async () => {
    march = (await run((tx) => createPeriod(tx, { name: 'March', from: '2026-03-01', to: '2026-03-31' }, manager))).id;
    expect(await code(run((tx) => createPeriod(tx, { name: 'x', from: '2026-03-31', to: '2026-04-05' }, manager)))).toBe('period_overlap');
    expect(await code(run((tx) => createPeriod(tx, { name: 'x', from: '2027-01-01', to: '2027-06-30' }, manager)))).toBe('period_too_long');
    const typo = (await run((tx) => createPeriod(tx, { name: 'typo', from: '2025-01-01', to: '2025-01-31' }, manager))).id;
    await run((tx) => deletePeriod(tx, typo, manager));
    expect(await run((tx) => listPeriods(tx))).toHaveLength(1);
  });

  it('calculates from verified days, lists who is left out and gates exclusions', async () => {
    const a = await punch('2026-03-10', '06:00', 'in');
    const b = await punch('2026-03-10', '14:00', 'out');
    await run((tx) => att.decidePunches(tx, { ids: [a.id, b.id], decision: 'approve' }, manager));
    await punch('2026-03-11', '06:00', 'in');
    expect(await run((tx) => checkAttendance(tx, march, manager))).toEqual({ unverified: 1 });
    runId = (await run((tx) => calculateRun(tx, { periodId: march, exclusions: [] }, manager))).id;
    const d = await detail(march);
    expect(d.unverified.map((u) => u.workDate)).toEqual(['2026-03-11']);
    expect(d.missing).toMatchObject([{ employeeId: unprofiled, reason: 'no_profile' }]);
    expect(d.lines[0]!.flags).toEqual(['excluded_days']);
    expect(await code(run((tx) => approveRun(tx, runId, manager)))).toBe('unverified_days');
    const exclusions = [{ key: d.unverified[0]!.key, reason: 'no out punch' }];
    expect(await code(run((tx) => calculateRun(tx, { periodId: march, exclusions }, as(first, '2026-04-05T09:00:00Z', ['payroll.approve']))))).toBe('exclude_forbidden');
    await run((tx) => calculateRun(tx, { periodId: march, exclusions }, manager));
    // A calculator without the approval right keeps an exclusion an approver already made.
    await run((tx) => calculateRun(tx, { periodId: march, exclusions }, as(first, '2026-04-05T09:00:00Z', ['payroll.approve'])));
  });

  it('refuses approval of an unfinished period', async () => {
    expect(await code(run((tx) => approveRun(tx, runId, as(first, '2026-03-20T09:00:00Z'))))).toBe('period_not_ended');
  });

  it('pays a signed adjustment inside its component and resets the run', async () => {
    const before = (await detail(march)).lines[0]!;
    const options = await run((tx) => adjustmentOptions(tx, march));
    expect(options.employees[0]!.components.map((c) => c.key)).toEqual(['basic', 'tax']);
    expect(await code(run((tx) => createAdjustment(tx, { employeeId: unprofiled, periodId: march, componentKey: 'other', amount: '10', reason: 'bonus' }, manager)))).toBe('adjustment_no_profile');
    expect(await code(run((tx) => createAdjustment(tx, { employeeId: employee, periodId: march, componentKey: 'advance', amount: '10', reason: 'nope' }, manager)))).toBe('adjustment_component');
    const extra = await run((tx) => createAdjustment(tx, { employeeId: employee, periodId: march, componentKey: 'basic', amount: '1000', reason: 'missed day' }, manager));
    expect((await detail(march)).run!.status).toBe('draft');
    expect(await code(run((tx) => approveRun(tx, runId, manager)))).toBe('run_state');
    const exclusions = (await detail(march)).exclusions;
    await run((tx) => calculateRun(tx, { periodId: march, exclusions }, manager));
    const after = (await detail(march)).lines[0]!;
    expect(Number(after.gross) - Number(before.gross)).toBe(1000);
    expect(after.steps.find((s) => s.key === `adj:${extra.id}`)).toMatchObject({ adjusts: 'basic', reason: 'missed day' });
    const spare = await run((tx) => createAdjustment(tx, { employeeId: employee, periodId: march, componentKey: 'other', amount: '-5', reason: 'entered twice' }, manager));
    await run((tx) => removeAdjustment(tx, spare.id, manager));
    await run((tx) => calculateRun(tx, { periodId: march, exclusions }, manager));
  });

  it('refuses to approve figures that changed after the calculation', async () => {
    await run((tx) => createAdvance(tx, { employeeId: employee, amount: '50', perPeriod: '50', issuedOn: '2026-03-20' }, manager));
    expect(await code(run((tx) => approveRun(tx, runId, manager)))).toBe('run_stale');
    const exclusions = (await detail(march)).exclusions;
    await run((tx) => calculateRun(tx, { periodId: march, exclusions }, manager));
  });

  it('needs two different people when the second approver setting is on', async () => {
    await setting('payroll.second_approver', true);
    expect(await run((tx) => approveRun(tx, runId, manager))).toMatchObject({ status: 'under_review' });
    expect(await code(run((tx) => approveRun(tx, runId, manager)))).toBe('same_approver');
    expect(await run((tx) => approveRun(tx, runId, other))).toMatchObject({ status: 'approved' });
    await setting('payroll.second_approver', false);
    expect((await run((tx) => listAdjustments(tx)))[0]).toMatchObject({ closed: true, approvedBy: 'pay-two' });
    expect(await code(run((tx) => calculateRun(tx, { periodId: march, exclusions: [] }, manager)))).toBe('run_state');
    expect(await code(run((tx) => createAdjustment(tx, { employeeId: employee, periodId: march, componentKey: 'basic', amount: '1', reason: 'late' }, manager)))).toBe('adjustment_closed');
  });

  it('allows one unlocked approval at a time, then locks and recovers the advance once', async () => {
    april = (await run((tx) => createPeriod(tx, { name: 'April', from: '2026-04-01', to: '2026-04-30' }, manager))).id;
    const later = as(first, '2026-05-05T09:00:00Z');
    const aprilRun = (await run((tx) => calculateRun(tx, { periodId: april, exclusions: [] }, later))).id;
    expect(await code(run((tx) => approveRun(tx, aprilRun, later)))).toBe('lock_first');
    await run((tx) => lockRun(tx, runId, other));
    const balances = (await run((tx) => listAdvances(tx))) as { balance: string }[];
    expect(balances.reduce((n, a) => n + Number(a.balance), 0)).toBe(400);
    expect(await code(run((tx) => lockRun(tx, runId, other)))).toBe('run_state');
    // April was calculated against the old balance, so it has to be worked out again.
    expect(await code(run((tx) => approveRun(tx, aprilRun, later)))).toBe('run_stale');
    await run((tx) => calculateRun(tx, { periodId: april, exclusions: [] }, later));
    const d = await run((tx) => runDetail(tx, april, later.now));
    expect(d.previous?.number).toMatch(/.+/);
    expect(d.lines[0]!.previous?.net).toBe((await detail(march)).lines[0]!.net);
    expect((await run((tx) => listRuns(tx))).map((r) => r.status)).toEqual(['calculated', 'locked']);
  });

  it('freezes a locked period in the database itself', async () => {
    await expect(sql`UPDATE payroll_adjustments SET reason = 'changed' WHERE period_id = ${march}`).rejects.toThrow('payroll_locked');
    await expect(sql`DELETE FROM payroll_run_lines WHERE run_id = ${runId}`).rejects.toThrow('payroll_locked');
  });

  it('refuses a monthly salary on a weekly period and names the employee', async () => {
    const week = (await run((tx) => createPeriod(tx, { name: 'week', from: '2026-05-01', to: '2026-05-07' }, manager))).id;
    await expect(run((tx) => calculateRun(tx, { periodId: week, exclusions: [] }, as(first, '2026-05-10T09:00:00Z'))))
      .rejects.toMatchObject({ code: 'monthly_needs_month', params: { employee: 'EMP-00001' } });
  });
});
