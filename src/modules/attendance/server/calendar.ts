// Shifts, shift assignments, holidays and reason codes.
import { newId } from '@/lib/ids';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { plantDate } from '@/modules/batches/lib/shifts';
import { assignmentInput, holidayInput, reasonInput, shiftInput } from '../lib/schema';
import { addDays } from '../lib/windows';
import { AttendanceError, audit, need, nowOf, parse, plantZone, uuidList, type Ctx } from './common';
import { MAX_RECOMPUTE_DAYS, recomputeRange } from './days';

/** Changing a shift does not rewrite past days; call recomputeRange for that. */
export async function saveShift(tx: Executor, input: unknown, ctx: Ctx): Promise<{ id: string }> {
  need(ctx.actor, 'attendance.settings');
  const d = parse(shiftInput, input);
  const id = d.id ?? newId();
  if (d.id) {
    const done = await one(tx, sql`UPDATE shifts SET names = ${jsonb(d.names)}, start_time = ${d.start}::time, end_time = ${d.end}::time,
      break_minutes = ${d.breakMinutes}, grace_minutes = ${d.graceMinutes ?? null}, active = ${d.active} WHERE id = ${id}::uuid RETURNING id`);
    if (!done) throw new AttendanceError('not_found', {}, 404);
  } else await tx.execute(sql`INSERT INTO shifts (id, names, start_time, end_time, break_minutes, grace_minutes, active)
    VALUES (${id}::uuid, ${jsonb(d.names)}, ${d.start}::time, ${d.end}::time, ${d.breakMinutes}, ${d.graceMinutes ?? null}, ${d.active})`);
  await audit(tx, ctx, 'attendance.shift.save', 'shift', id, { after: d });
  return { id };
}
export const listShifts = (tx: Executor, activeOnly = false) =>
  rows<{ id: string; names: Record<string, string>; start: string; end: string; crossesMidnight: boolean; breakMinutes: number; graceMinutes: number | null; active: boolean }>(tx, sql`
    SELECT id, names, to_char(start_time, 'HH24:MI') AS start, to_char(end_time, 'HH24:MI') AS "end", crosses_midnight AS "crossesMidnight",
      break_minutes AS "breakMinutes", grace_minutes AS "graceMinutes", active FROM shifts ${activeOnly ? sql`WHERE active` : sql``} ORDER BY start_time`);

/** New assignment wins: older ones are trimmed or split so that no date has two shifts. */
export async function assignShift(tx: Executor, input: unknown, ctx: Ctx): Promise<{ count: number }> {
  need(ctx.actor, 'hr.employees.manage');
  const d = parse(assignmentInput, input);
  const to = d.to ?? null;
  const ids = [...new Set(d.employeeIds)];
  if (!(await one(tx, sql`SELECT 1 AS x FROM shifts WHERE id = ${d.shiftId}::uuid AND active`))) throw new AttendanceError('shift_not_found', {}, 404);
  const found = await rows(tx, sql`SELECT id FROM employees WHERE id IN (${uuidList(ids)}) FOR UPDATE`);
  if (found.length !== ids.length) throw new AttendanceError('employee_not_found', {}, 404);
  for (const employeeId of ids) {
    if (to) {
      // Keep the tail of any assignment that outlasts the new one.
      const tail = await one<{ shiftId: string; to: string | null }>(tx, sql`SELECT shift_id AS "shiftId", to_date::text AS "to" FROM shift_assignments
        WHERE employee_id = ${employeeId}::uuid AND from_date <= ${to}::date AND (to_date IS NULL OR to_date > ${to}::date) ORDER BY from_date DESC LIMIT 1`);
      if (tail) await tx.execute(sql`INSERT INTO shift_assignments (id, employee_id, shift_id, from_date, to_date)
        VALUES (${newId()}::uuid, ${employeeId}::uuid, ${tail.shiftId}::uuid, ${addDays(to, 1)}::date, ${tail.to}::date) ON CONFLICT (employee_id, from_date) DO NOTHING`);
    }
    await tx.execute(sql`DELETE FROM shift_assignments WHERE employee_id = ${employeeId}::uuid AND from_date >= ${d.from}::date
      ${to ? sql`AND from_date <= ${to}::date` : sql``}`);
    await tx.execute(sql`UPDATE shift_assignments SET to_date = ${addDays(d.from, -1)}::date
      WHERE employee_id = ${employeeId}::uuid AND from_date < ${d.from}::date AND (to_date IS NULL OR to_date >= ${d.from}::date)`);
    await tx.execute(sql`INSERT INTO shift_assignments (id, employee_id, shift_id, from_date, to_date)
      VALUES (${newId()}::uuid, ${employeeId}::uuid, ${d.shiftId}::uuid, ${d.from}::date, ${to}::date)`);
    await audit(tx, ctx, 'attendance.shift.assign', 'employee', employeeId, { after: { shiftId: d.shiftId, from: d.from, to } });
  }
  const today = plantDate(nowOf(ctx), await plantZone(tx));
  const end = to && to < today ? to : today;
  const start = d.from > addDays(end, -MAX_RECOMPUTE_DAYS) ? d.from : addDays(end, -MAX_RECOMPUTE_DAYS);
  if (start <= end) await recomputeRange(tx, start, end, { employeeIds: ids, now: nowOf(ctx) });
  return { count: ids.length };
}

async function recomputeHoliday(tx: Executor, date: string, ctx: Ctx) {
  if (date <= plantDate(nowOf(ctx), await plantZone(tx))) await recomputeRange(tx, date, date, { now: nowOf(ctx) });
}
export async function saveHoliday(tx: Executor, input: unknown, ctx: Ctx): Promise<{ id: string }> {
  need(ctx.actor, 'attendance.settings');
  const d = parse(holidayInput, input);
  const id = d.id ?? newId();
  if (await one(tx, sql`SELECT 1 AS x FROM holidays WHERE holiday_date = ${d.date}::date AND id <> ${id}::uuid`))
    throw new AttendanceError('holiday_exists', { date: d.date }, 409);
  const before = await one<{ date: string }>(tx, sql`SELECT holiday_date::text AS date FROM holidays WHERE id = ${id}::uuid`);
  if (d.id && !before) throw new AttendanceError('not_found', {}, 404);
  await tx.execute(sql`INSERT INTO holidays (id, holiday_date, names) VALUES (${id}::uuid, ${d.date}::date, ${jsonb(d.names)})
    ON CONFLICT (id) DO UPDATE SET holiday_date = EXCLUDED.holiday_date, names = EXCLUDED.names`);
  await audit(tx, ctx, 'attendance.holiday.save', 'holiday', id, { before, after: d });
  await recomputeHoliday(tx, d.date, ctx);
  if (before && before.date !== d.date) await recomputeHoliday(tx, before.date, ctx);
  return { id };
}
export async function deleteHoliday(tx: Executor, id: string, ctx: Ctx): Promise<void> {
  need(ctx.actor, 'attendance.settings');
  const gone = await one<{ date: string }>(tx, sql`DELETE FROM holidays WHERE id = ${id}::uuid RETURNING holiday_date::text AS date`);
  if (!gone) throw new AttendanceError('not_found', {}, 404);
  await audit(tx, ctx, 'attendance.holiday.delete', 'holiday', id, { before: gone });
  await recomputeHoliday(tx, gone.date, ctx);
}
export const listHolidays = (tx: Executor, year: number) =>
  rows<{ id: string; date: string; names: Record<string, string> }>(tx, sql`SELECT id, holiday_date::text AS date, names FROM holidays
    WHERE holiday_date BETWEEN ${`${year}-01-01`}::date AND ${`${year}-12-31`}::date ORDER BY holiday_date`);

export async function saveReasonCode(tx: Executor, input: unknown, ctx: Ctx): Promise<{ code: string }> {
  need(ctx.actor, 'attendance.settings');
  const d = parse(reasonInput, input);
  await tx.execute(sql`INSERT INTO attendance_reason_codes (code, names, active) VALUES (${d.code}, ${jsonb(d.names)}, ${d.active})
    ON CONFLICT (code) DO UPDATE SET names = EXCLUDED.names, active = EXCLUDED.active`);
  await audit(tx, ctx, 'attendance.reason.save', 'attendance_reason', d.code, { after: d });
  return { code: d.code };
}
export const listReasonCodes = (tx: Executor, activeOnly = false) =>
  rows<{ code: string; names: Record<string, string>; active: boolean }>(tx, sql`
    SELECT code, names, active FROM attendance_reason_codes ${activeOnly ? sql`WHERE active` : sql``} ORDER BY code`);
