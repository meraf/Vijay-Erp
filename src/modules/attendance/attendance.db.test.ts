import { readdirSync, readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Tx } from '@/db/client';
import { newId } from '@/lib/ids';
import * as att from './server';

/** Runs only with PG_TEST_URL set. Each run uses its own schema and drops it at the end. */
const url = process.env.PG_TEST_URL;
const schema = `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
let sql: postgres.Sql;
let orm: ReturnType<typeof drizzle>;
const run = <T>(fn: (tx: Tx) => Promise<T>) => orm.transaction((tx) => fn(tx as unknown as Tx));
const user = newId();
const ctx = { actor: { userId: user, label: 'HR' }, now: new Date('2026-03-12T12:00:00Z') };
const boss = newId();
const approver = { ...ctx, actor: { userId: boss, label: 'Manager' } };
const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as { code?: string }).code; } };
const names = { en: 'Test' };

describe.skipIf(!url)('attendance services (database)', () => {
  beforeAll(async () => {
    sql = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: `${schema},public` } });
    await sql.unsafe(`CREATE SCHEMA ${schema}`);
    const dir = new URL('../../../db/migrations/', import.meta.url);
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) await sql.unsafe(readFileSync(new URL(file, dir), 'utf8'));
    await sql`INSERT INTO users ${sql({ id: user, username: 'hr-user', full_name: 'HR', password_hash: 'x' })}`;
    await sql`INSERT INTO users ${sql({ id: boss, username: 'manager-user', full_name: 'Manager', password_hash: 'x' })}`;
    orm = drizzle(sql);
  }, 60_000);
  afterAll(async () => {
    if (!sql) return;
    await sql.unsafe(`DROP SCHEMA ${schema} CASCADE`);
    await sql.end();
  });

  let shiftId = '';
  let emp = '';
  const day = async (date: string) => (await run((tx) => att.listDays(tx, { from: date, to: date, employeeId: emp }))).items[0];

  it('creates an employee with a server number and refuses a reused PIN', async () => {
    shiftId = (await run((tx) => att.saveShift(tx, { names, start: '06:00', end: '14:00', breakMinutes: 30 }, ctx))).id;
    const made = await run((tx) => att.createEmployee(tx, { names, shiftId, joinDate: '2026-03-01', devicePin: '7' }, ctx));
    emp = made.id;
    expect(made.code).toBe('EMP-00001');
    expect(await code(run((tx) => att.createEmployee(tx, { names, joinDate: '2026-03-01', devicePin: '7' }, ctx)))).toBe('pin_in_use');
    expect((await run((tx) => att.listEmployees(tx, { search: 'EMP-' }))).total).toBe(1);
    await run((tx) => att.assignShift(tx, { employeeIds: [emp], shiftId, from: '2026-03-05', to: '2026-03-06' }, ctx));
  });

  it('verifies manual punches only after approval and keeps the original on correction', async () => {
    const punch = (time: string, direction: string) => run((tx) => att.addManualPunch(tx, { employeeId: emp, at: `2026-03-10T${time}:00+03:00`, direction, reasonCode: 'forgot_punch', note: 'gate' }, ctx));
    const a = await punch('06:30', 'in');
    const b = await punch('14:00', 'out');
    expect(await day('2026-03-10')).toMatchObject({ verified: false, workedMinutes: 0 });
    await run((tx) => att.decidePunches(tx, { ids: [a.id, b.id], decision: 'approve' }, approver));
    expect(await day('2026-03-10')).toMatchObject({ verified: true, late: true, status: 'present', workedMinutes: 420 });
    const fix = await run((tx) => att.correctPunch(tx, { punchId: a.id, at: '2026-03-10T06:00:00+03:00', direction: 'in', reasonCode: 'wrong_punch', note: 'guard log' }, ctx));
    await run((tx) => att.decidePunches(tx, { ids: [fix.id], decision: 'approve' }, approver));
    expect(await day('2026-03-10')).toMatchObject({ late: false, workedMinutes: 450 });
    expect((await run((tx) => att.listPunches(tx, { employeeId: emp }))).total).toBe(3);
    expect(await run((tx) => att.getVerifiedAttendance(tx, [emp], '2026-03-10', '2026-03-10'))).toHaveLength(1);
  });

  it('runs a shift sheet from draft to approval', async () => {
    const { id, lines } = await run((tx) => att.createSheet(tx, { workDate: '2026-03-11', shiftId }, ctx));
    expect(lines).toBe(1);
    expect(await code(run((tx) => att.createSheet(tx, { workDate: '2026-03-11', shiftId }, ctx)))).toBe('sheet_exists');
    await run((tx) => att.saveSheetLines(tx, id, [{ employeeId: emp, exception: 'late', inTime: '07:00' }], ctx));
    expect(await run((tx) => att.submitSheet(tx, id, ctx))).toEqual({ punches: 2, skipped: [] });
    expect((await run((tx) => att.listUnverifiedDays(tx, { from: '2026-03-11', to: '2026-03-11' }))).total).toBe(1);
    await run((tx) => att.decideSheet(tx, { sheetId: id, decision: 'approve' }, approver));
    expect(await day('2026-03-11')).toMatchObject({ verified: true, late: true, workedMinutes: 390 });
  });

  it('imports a file once and matches unknown PINs later', async () => {
    const file = { filename: 'p.csv', bytes: new TextEncoder().encode('PIN,DateTime\n7,2026-03-09 06:00\n99,2026-03-09 06:00\n') };
    expect(await run((tx) => att.previewImport(tx, file, ctx))).toMatchObject({ ready: 2, unmatched: 1, unknownPins: ['99'] });
    expect(await run((tx) => att.commitImport(tx, file, ctx))).toMatchObject({ inserted: 2 });
    expect(await run((tx) => att.commitImport(tx, file, ctx))).toMatchObject({ inserted: 0, duplicates: 2 });
    const open = await run((tx) => att.listUnmatched(tx));
    expect(open.total).toBe(1);
    await run((tx) => att.assignUnmatched(tx, { ids: [open.items[0]!.id], employeeId: emp }, ctx));
    expect((await run((tx) => att.listUnmatched(tx))).total).toBe(0);
  });

  it('needs a second person to approve typed punches, unless the setting is off', async () => {
    const add = (time: string, direction: string) => run((tx) => att.addManualPunch(tx, { employeeId: emp, at: `2026-03-12T${time}:00+03:00`, direction, reasonCode: 'forgot_punch', note: 'gate' }, ctx));
    const a = await add('06:00', 'in');
    const listed = (await run((tx) => att.listPunches(tx, { employeeId: emp, approval: 'pending' }))).items.find((p) => p.id === a.id);
    expect(listed?.enteredByName).toBe('HR');
    expect(await code(run((tx) => att.decidePunches(tx, { ids: [a.id], decision: 'approve' }, ctx)))).toBe('own_entry');
    expect(await code(run((tx) => att.decidePunches(tx, { ids: [a.id], decision: 'reject', note: 'typo' }, ctx)))).toBe('ok');

    const { id } = await run((tx) => att.createSheet(tx, { workDate: '2026-03-08', shiftId }, ctx));
    await run((tx) => att.submitSheet(tx, id, approver));
    // Neither the person who made the sheet nor the person who submitted it may approve it.
    expect(await code(run((tx) => att.decideSheet(tx, { sheetId: id, decision: 'approve' }, ctx)))).toBe('own_entry');
    expect(await code(run((tx) => att.decideSheet(tx, { sheetId: id, decision: 'approve' }, approver)))).toBe('own_entry');

    await sql`INSERT INTO app_settings (key, scope, scope_id, value) VALUES ('attendance.separation_of_duties', 'global', '', 'false'::jsonb)`;
    expect(await code(run((tx) => att.decideSheet(tx, { sheetId: id, decision: 'approve' }, ctx)))).toBe('ok');
    const b = await add('14:00', 'out');
    expect(await code(run((tx) => att.decidePunches(tx, { ids: [b.id], decision: 'approve' }, ctx)))).toBe('ok');
  });

  it('classifies a holiday and enforces permissions', async () => {
    await run((tx) => att.saveHoliday(tx, { date: '2026-03-07', names }, ctx));
    expect(await day('2026-03-07')).toMatchObject({ status: 'holiday' });
    const viewer = { ...ctx, actor: { ...ctx.actor, can: () => false } };
    expect(await code(run((tx) => att.saveHoliday(tx, { date: '2026-03-06', names }, viewer)))).toBe('forbidden');
  });
});
