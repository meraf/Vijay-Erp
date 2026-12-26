// Shift sheets: a supervisor's grid for one date and shift. Submit writes pending punches that point at their line.
import { newId } from '@/lib/ids';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { plantDate } from '@/modules/batches/lib/shifts';
import { pageInput, sheetDecisionInput, sheetInput, sheetLinesInput } from '../lib/schema';
import { HOUR, nearestTime, shiftSpan } from '../lib/windows';
import { AttendanceError, audit, need, setting, nowOf, parse, plantZone, toDate, userId, uuidList, type Ctx } from './common';
import { recomputeRange } from './days';

interface SheetRow {
  id: string; departmentId: string | null; workDate: string; shiftId: string; status: 'draft' | 'submitted' | 'approved' | 'rejected';
  createdBy: string; decisionNote: string | null; lineCount: number;
}
const SHEET = sql`s.id, s.department_id AS "departmentId", s.work_date::text AS "workDate", s.shift_id AS "shiftId", s.status,
  s.created_by AS "createdBy", s.decision_note AS "decisionNote", (SELECT count(*)::int FROM shift_sheet_lines x WHERE x.sheet_id = s.id) AS "lineCount"`;
export interface SheetLine {
  id: string; employeeId: string; code: string; names: Record<string, string>; exception: 'absent' | 'leave' | 'late' | 'overtime' | null;
  inAt: string | null; outAt: string | null; note: string | null;
}

async function load(tx: Executor, id: string, lock = false): Promise<SheetRow> {
  const sheet = await one<SheetRow>(tx, sql`SELECT ${SHEET} FROM shift_sheets s WHERE s.id = ${id}::uuid ${lock ? sql`FOR UPDATE` : sql``}`);
  if (!sheet) throw new AttendanceError('sheet_not_found', {}, 404);
  return sheet;
}
async function spanOf(tx: Executor, sheet: { workDate: string; shiftId: string }) {
  const shift = await one<{ start: string; end: string }>(tx, sql`SELECT start_time::text AS start, end_time::text AS "end" FROM shifts WHERE id = ${sheet.shiftId}::uuid`);
  if (!shift) throw new AttendanceError('shift_not_found', {}, 404);
  const zone = await plantZone(tx);
  return { ...shiftSpan(sheet.workDate, shift, zone), zone };
}
const lines = (tx: Executor, sheetId: string) => rows<SheetLine>(tx, sql`
  SELECT l.id, l.employee_id AS "employeeId", e.code, e.names, l.exception, l.in_at AS "inAt", l.out_at AS "outAt", l.note
  FROM shift_sheet_lines l JOIN employees e ON e.id = l.employee_id WHERE l.sheet_id = ${sheetId}::uuid ORDER BY e.code`);

export async function getSheet(tx: Executor, id: string) {
  return { ...(await load(tx, id)), lines: await lines(tx, id) };
}

export async function listSheets(tx: Executor, f: { status?: SheetRow['status']; from?: string; to?: string; departmentId?: string; page?: number; pageSize?: number; dir?: 'asc' | 'desc' } = {}) {
  const { page, pageSize, dir } = parse(pageInput, { page: f.page, pageSize: f.pageSize, dir: f.dir ?? 'desc' });
  const where = sql`true ${f.status ? sql`AND s.status = ${f.status}` : sql``} ${f.departmentId ? sql`AND s.department_id = ${f.departmentId}::uuid` : sql``}
    ${f.from ? sql`AND s.work_date >= ${f.from}::date` : sql``} ${f.to ? sql`AND s.work_date <= ${f.to}::date` : sql``}`;
  const total = await one<{ n: number }>(tx, sql`SELECT count(*)::int AS n FROM shift_sheets s WHERE ${where}`);
  const items = await rows<SheetRow>(tx, sql`SELECT ${SHEET} FROM shift_sheets s WHERE ${where}
    ORDER BY s.work_date ${dir === 'desc' ? sql`DESC` : sql`ASC`}, s.id LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`);
  return { items, total: total?.n ?? 0, page, pageSize };
}

/** Prefills a line for every active employee scheduled on that shift and date. */
export async function createSheet(tx: Executor, input: unknown, ctx: Ctx): Promise<{ id: string; lines: number }> {
  need(ctx.actor, 'attendance.sheets');
  const d = parse(sheetInput, input);
  const by = userId(ctx.actor);
  if (d.workDate > plantDate(nowOf(ctx), await plantZone(tx))) throw new AttendanceError('date_in_future');
  await spanOf(tx, d);
  const id = newId();
  // The unique index on live sheets turns a second one into "no row".
  const made = await one(tx, sql`INSERT INTO shift_sheets (id, department_id, work_date, shift_id, created_by, created_at)
    VALUES (${id}::uuid, ${d.departmentId ?? null}::uuid, ${d.workDate}::date, ${d.shiftId}::uuid, ${by}::uuid, ${nowOf(ctx).toISOString()}::timestamptz)
    ON CONFLICT DO NOTHING RETURNING id`);
  if (!made) throw new AttendanceError('sheet_exists', {}, 409);
  const staff = await rows<{ id: string }>(tx, sql`SELECT e.id FROM employees e
    WHERE e.status = 'active' AND e.join_date <= ${d.workDate}::date AND (e.end_date IS NULL OR e.end_date >= ${d.workDate}::date)
      ${d.departmentId ? sql`AND e.department_id = ${d.departmentId}::uuid` : sql``}
      AND coalesce((SELECT a.shift_id FROM shift_assignments a WHERE a.employee_id = e.id AND a.from_date <= ${d.workDate}::date
        AND (a.to_date IS NULL OR a.to_date >= ${d.workDate}::date) ORDER BY a.from_date DESC LIMIT 1), e.shift_id) = ${d.shiftId}::uuid
    ORDER BY e.code`);
  for (const s of staff) await tx.execute(sql`INSERT INTO shift_sheet_lines (id, sheet_id, employee_id) VALUES (${newId()}::uuid, ${id}::uuid, ${s.id}::uuid)`);
  await audit(tx, ctx, 'attendance.sheet.create', 'shift_sheet', id, { after: { ...d, lines: staff.length } });
  return { id, lines: staff.length };
}

/** Replaces the grid of a draft. Times are plant clock times near the shift (night shifts roll over by themselves). */
export async function saveSheetLines(tx: Executor, sheetId: string, input: unknown, ctx: Ctx): Promise<{ count: number }> {
  need(ctx.actor, 'attendance.sheets');
  const data = parse(sheetLinesInput, input);
  const sheet = await load(tx, sheetId, true);
  if (sheet.status !== 'draft') throw new AttendanceError('sheet_locked', {}, 409);
  if (new Set(data.map((l) => l.employeeId)).size !== data.length) throw new AttendanceError('duplicate_line');
  const span = await spanOf(tx, sheet);
  await tx.execute(sql`DELETE FROM shift_sheet_lines WHERE sheet_id = ${sheetId}::uuid`);
  for (const l of data) {
    const away = l.exception === 'absent' || l.exception === 'leave';
    if ((l.exception === 'late' && !l.inTime) || (l.exception === 'overtime' && !l.outTime)) throw new AttendanceError('time_required');
    const at = (time: string | null | undefined, ref: number) => (away || !time ? null : nearestTime(sheet.workDate, time, ref, span.zone));
    const inAt = at(l.inTime, span.start);
    const outAt = at(l.outTime, span.end);
    if ((inAt ?? span.start) >= (outAt ?? span.end)) throw new AttendanceError('out_before_in');
    await tx.execute(sql`INSERT INTO shift_sheet_lines (id, sheet_id, employee_id, exception, in_at, out_at, note)
      VALUES (${newId()}::uuid, ${sheetId}::uuid, ${l.employeeId}::uuid, ${l.exception ?? null}, ${inAt === null ? null : new Date(inAt).toISOString()}::timestamptz,
        ${outAt === null ? null : new Date(outAt).toISOString()}::timestamptz, ${l.note || null})`);
  }
  await audit(tx, ctx, 'attendance.sheet.lines', 'shift_sheet', sheetId, { after: { lines: data.length } });
  return { count: data.length };
}

/** Employees who already have punches for the shift are skipped, so device data is never doubled. */
export async function submitSheet(tx: Executor, sheetId: string, ctx: Ctx): Promise<{ punches: number; skipped: string[] }> {
  need(ctx.actor, 'attendance.sheets');
  const by = userId(ctx.actor);
  const now = nowOf(ctx);
  const sheet = await load(tx, sheetId, true);
  if (sheet.status !== 'draft') throw new AttendanceError('sheet_locked', {}, 409);
  const grid = await lines(tx, sheetId);
  if (!grid.length) throw new AttendanceError('sheet_empty');
  const span = await spanOf(tx, sheet);
  const skipped: string[] = [];
  let punches = 0;
  for (const l of grid) {
    if (l.exception === 'absent' || l.exception === 'leave') continue;
    const inAt = l.inAt ? toDate(l.inAt).getTime() : span.start;
    const outAt = l.outAt ? toDate(l.outAt).getTime() : span.end;
    if (outAt > now.getTime()) throw new AttendanceError('sheet_too_early');
    const has = await one(tx, sql`SELECT 1 AS x FROM attendance_punches WHERE employee_id = ${l.employeeId}::uuid AND approval_status <> 'rejected'
      AND punched_at BETWEEN ${new Date(span.start - 4 * HOUR).toISOString()}::timestamptz AND ${new Date(span.end + 4 * HOUR).toISOString()}::timestamptz LIMIT 1`);
    if (has) { skipped.push(l.code); continue; }
    for (const [direction, at] of [['in', inAt], ['out', outAt]] as const) {
      await tx.execute(sql`INSERT INTO attendance_punches (id, employee_id, punched_at, direction, source, entered_by, entered_at, note, shift_sheet_line_id)
        VALUES (${newId()}::uuid, ${l.employeeId}::uuid, ${new Date(at).toISOString()}::timestamptz, ${direction}, 'shift_sheet', ${by}::uuid, ${now.toISOString()}::timestamptz, ${l.note}, ${l.id}::uuid)`);
      punches++;
    }
  }
  await tx.execute(sql`UPDATE shift_sheets SET status = 'submitted', submitted_by = ${by}::uuid, submitted_at = ${now.toISOString()}::timestamptz WHERE id = ${sheetId}::uuid`);
  await audit(tx, ctx, 'attendance.sheet.submit', 'shift_sheet', sheetId, { after: { punches, skipped } });
  await recomputeRange(tx, sheet.workDate, sheet.workDate, { employeeIds: grid.map((l) => l.employeeId), now });
  return { punches, skipped };
}

export async function decideSheet(tx: Executor, input: unknown, ctx: Ctx): Promise<{ status: 'approved' | 'rejected' }> {
  need(ctx.actor, 'attendance.approve');
  const d = parse(sheetDecisionInput, input);
  const by = userId(ctx.actor);
  const now = nowOf(ctx);
  if (d.decision === 'reject' && !d.note) throw new AttendanceError('note_required');
  const sheet = await load(tx, d.sheetId, true);
  if (sheet.status !== 'submitted') throw new AttendanceError('sheet_not_submitted', {}, 409);
  if (d.decision === 'approve' && (await setting(tx, 'attendance.separation_of_duties'))) {
    const own = await one(tx, sql`SELECT 1 AS x FROM shift_sheets WHERE id = ${d.sheetId}::uuid AND (created_by = ${by}::uuid OR submitted_by = ${by}::uuid)`);
    if (own) throw new AttendanceError('own_entry', {}, 403);
  }
  const status = d.decision === 'approve' ? 'approved' as const : 'rejected' as const;
  const grid = await lines(tx, d.sheetId);
  await tx.execute(sql`UPDATE attendance_punches SET approval_status = ${status}, approved_by = ${by}::uuid, approved_at = ${now.toISOString()}::timestamptz, decision_note = ${d.note ?? null}
    WHERE approval_status = 'pending' AND shift_sheet_line_id IN (${uuidList(grid.map((l) => l.id))})`);
  await tx.execute(sql`UPDATE shift_sheets SET status = ${status}, decided_by = ${by}::uuid, decided_at = ${now.toISOString()}::timestamptz, decision_note = ${d.note ?? null} WHERE id = ${d.sheetId}::uuid`);
  await audit(tx, ctx, `attendance.sheet.${d.decision}`, 'shift_sheet', d.sheetId, { reason: d.note ?? null });
  await recomputeRange(tx, sheet.workDate, sheet.workDate, { employeeIds: grid.map((l) => l.employeeId), now });
  return { status };
}
