// Append-only punch ledger: manual entry, corrections, approvals and the unmatched inbox.
import { newId } from '@/lib/ids';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { assignUnmatchedInput, correctionInput, decisionInput, manualPunchInput, pageInput } from '../lib/schema';
import { plantDate } from '@/modules/batches/lib/shifts';
import { AttendanceError, audit, like, need, nowOf, parse, plantZone, setting, userId, uuidList, type Ctx } from './common';
import { recomputeTouched } from './days';

/** Clock tolerance between a browser and the server. */
const SKEW_MS = 5 * 60_000;

async function checkEntry(tx: Executor, employeeId: string, at: string, reasonCode: string, now: Date) {
  const emp = await one<{ joinDate: string; endDate: string | null }>(tx, sql`
    SELECT join_date::text AS "joinDate", end_date::text AS "endDate" FROM employees WHERE id = ${employeeId}::uuid FOR UPDATE`);
  if (!emp) throw new AttendanceError('employee_not_found', {}, 404);
  if (Date.parse(at) > now.getTime() + SKEW_MS) throw new AttendanceError('punch_in_future');
  const date = plantDate(new Date(at), await plantZone(tx));
  // One day of slack after the last day: a night shift ends the next morning.
  if (date < emp.joinDate || (emp.endDate && Date.parse(date) - Date.parse(emp.endDate) > 86_400_000)) throw new AttendanceError('outside_employment');
  if (!(await one(tx, sql`SELECT 1 AS x FROM attendance_reason_codes WHERE code = ${reasonCode} AND active`))) throw new AttendanceError('reason_invalid');
}

export async function addManualPunch(tx: Executor, input: unknown, ctx: Ctx): Promise<{ id: string }> {
  need(ctx.actor, 'attendance.enter');
  const data = parse(manualPunchInput, input);
  const by = userId(ctx.actor);
  const now = nowOf(ctx);
  await checkEntry(tx, data.employeeId, data.at, data.reasonCode, now);
  const id = newId();
  await tx.execute(sql`INSERT INTO attendance_punches (id, employee_id, punched_at, direction, source, entered_by, entered_at, reason_code, note)
    VALUES (${id}::uuid, ${data.employeeId}::uuid, ${data.at}::timestamptz, ${data.direction}, 'manual', ${by}::uuid, ${now.toISOString()}::timestamptz, ${data.reasonCode}, ${data.note})`);
  await audit(tx, ctx, 'attendance.punch.manual', 'attendance_punch', id, { after: data, reason: data.note });
  await recomputeTouched(tx, [{ employeeId: data.employeeId, at: data.at }], now);
  return { id };
}

export async function correctPunch(tx: Executor, input: unknown, ctx: Ctx): Promise<{ id: string }> {
  need(ctx.actor, 'attendance.enter');
  const data = parse(correctionInput, input);
  const by = userId(ctx.actor);
  const now = nowOf(ctx);
  const original = await one<{ employeeId: string | null; at: string; direction: string; approval: string }>(tx, sql`
    SELECT employee_id AS "employeeId", punched_at AS at, direction, approval_status AS approval FROM attendance_punches WHERE id = ${data.punchId}::uuid`);
  if (!original) throw new AttendanceError('punch_not_found', {}, 404);
  if (!original.employeeId) throw new AttendanceError('punch_unmatched');
  if (original.approval === 'rejected') throw new AttendanceError('punch_rejected');
  await checkEntry(tx, original.employeeId, data.at, data.reasonCode, now);
  const other = await one<{ approval: string }>(tx, sql`SELECT approval_status AS approval FROM attendance_punches
    WHERE corrects_id = ${data.punchId}::uuid AND approval_status <> 'rejected' LIMIT 1`);
  if (other) throw new AttendanceError(other.approval === 'pending' ? 'correction_pending' : 'already_corrected', {}, 409);
  const id = newId();
  await tx.execute(sql`INSERT INTO attendance_punches (id, employee_id, punched_at, direction, source, entered_by, entered_at, reason_code, note, corrects_id)
    VALUES (${id}::uuid, ${original.employeeId}::uuid, ${data.at}::timestamptz, ${data.direction}, 'correction', ${by}::uuid, ${now.toISOString()}::timestamptz,
      ${data.reasonCode}, ${data.note}, ${data.punchId}::uuid)`);
  await audit(tx, ctx, 'attendance.punch.correct', 'attendance_punch', id, { before: original, after: data, reason: data.note });
  await recomputeTouched(tx, [{ employeeId: original.employeeId, at: data.at }, { employeeId: original.employeeId, at: original.at }], now);
  return { id };
}

/** Bulk approve or reject. Shift-sheet punches are decided with their sheet. All or nothing. */
export async function decidePunches(tx: Executor, input: unknown, ctx: Ctx): Promise<{ count: number }> {
  need(ctx.actor, 'attendance.approve');
  const data = parse(decisionInput, input);
  const by = userId(ctx.actor);
  const now = nowOf(ctx);
  if (data.decision === 'reject' && !data.note) throw new AttendanceError('note_required');
  const ids = [...new Set(data.ids)];
  const found = await rows<{ id: string; employeeId: string | null; at: string; source: string; approval: string; enteredBy: string | null; originalAt: string | null }>(tx, sql`
    SELECT p.id, p.employee_id AS "employeeId", p.punched_at AS at, p.source, p.approval_status AS approval, p.entered_by::text AS "enteredBy",
      (SELECT o.punched_at FROM attendance_punches o WHERE o.id = p.corrects_id) AS "originalAt"
    FROM attendance_punches p WHERE p.id IN (${uuidList(ids)}) FOR UPDATE`);
  if (found.length !== ids.length) throw new AttendanceError('punch_not_found', {}, 404);
  // Rejecting your own entry only withdraws it, so only approval needs a second person.
  const separate = data.decision === 'approve' && (await setting(tx, 'attendance.separation_of_duties'));
  for (const p of found) {
    if (p.approval !== 'pending') throw new AttendanceError('already_decided', {}, 409);
    if (p.source === 'shift_sheet') throw new AttendanceError('decide_via_sheet');
    if (separate && (p.source === 'manual' || p.source === 'correction') && p.enteredBy === by) throw new AttendanceError('own_entry', {}, 403);
    if (data.decision === 'approve' && !p.employeeId) throw new AttendanceError('punch_unmatched');
  }
  const status = data.decision === 'approve' ? 'approved' : 'rejected';
  await tx.execute(sql`UPDATE attendance_punches SET approval_status = ${status}, approved_by = ${by}::uuid,
    approved_at = ${now.toISOString()}::timestamptz, decision_note = ${data.note ?? null} WHERE id IN (${uuidList(ids)})`);
  for (const p of found) await audit(tx, ctx, `attendance.punch.${data.decision}`, 'attendance_punch', p.id, { reason: data.note ?? null });
  await recomputeTouched(tx, found.flatMap((p) => [
    { employeeId: p.employeeId, at: p.at },
    ...(p.originalAt ? [{ employeeId: p.employeeId, at: p.originalAt }] : []),
  ]), now);
  return { count: ids.length };
}

export async function assignUnmatched(tx: Executor, input: unknown, ctx: Ctx): Promise<{ count: number }> {
  need(ctx.actor, 'attendance.enter');
  const data = parse(assignUnmatchedInput, input);
  if (!(await one(tx, sql`SELECT 1 AS x FROM employees WHERE id = ${data.employeeId}::uuid`))) throw new AttendanceError('employee_not_found', {}, 404);
  const done = await rows<{ id: string; at: string }>(tx, sql`UPDATE attendance_punches SET employee_id = ${data.employeeId}::uuid
    WHERE id IN (${uuidList(data.ids)}) AND employee_id IS NULL RETURNING id, punched_at AS at`);
  if (done.length !== new Set(data.ids).size) throw new AttendanceError('already_matched', {}, 409);
  for (const p of done) await audit(tx, ctx, 'attendance.punch.match', 'attendance_punch', p.id, { after: { employeeId: data.employeeId } });
  await recomputeTouched(tx, done.map((p) => ({ employeeId: data.employeeId, at: p.at })), nowOf(ctx));
  return { count: done.length };
}

export interface PunchRow {
  id: string; employeeId: string | null; code: string | null; names: Record<string, string> | null; devicePin: string | null; at: string;
  direction: string; source: string; approval: string; enteredByName: string | null; reasonCode: string | null; note: string | null; correctsId: string | null;
  sheetId: string | null; sheetLineId: string | null; decisionNote: string | null; originalAt: string | null;
}
export interface PunchFilter {
  employeeId?: string; approval?: 'pending' | 'approved' | 'rejected' | 'auto_approved'; source?: 'device' | 'manual' | 'shift_sheet' | 'correction';
  unmatched?: boolean; decidable?: boolean; departmentId?: string; from?: string; to?: string; search?: string; page?: number; pageSize?: number; dir?: 'asc' | 'desc';
}
export async function listPunches(tx: Executor, f: PunchFilter = {}) {
  const { page, pageSize, dir, search } = parse(pageInput, { page: f.page, pageSize: f.pageSize, dir: f.dir ?? 'desc', search: f.search });
  const join = sql`FROM attendance_punches p LEFT JOIN employees e ON e.id = p.employee_id LEFT JOIN shift_sheet_lines l ON l.id = p.shift_sheet_line_id`;
  const where = sql`true
    ${f.employeeId ? sql`AND p.employee_id = ${f.employeeId}::uuid` : sql``}
    ${f.approval ? sql`AND p.approval_status = ${f.approval}` : sql``}
    ${f.source ? sql`AND p.source = ${f.source}` : sql``}
    ${f.unmatched ? sql`AND p.employee_id IS NULL AND p.approval_status <> 'rejected'` : sql``}
    ${f.decidable ? sql`AND p.source <> 'shift_sheet' AND p.employee_id IS NOT NULL` : sql``}
    ${f.departmentId ? sql`AND e.department_id = ${f.departmentId}::uuid` : sql``}
    ${f.from ? sql`AND p.punched_at >= ${f.from}::timestamptz` : sql``}
    ${f.to ? sql`AND p.punched_at <= ${f.to}::timestamptz` : sql``}
    ${search ? sql`AND (e.code ILIKE ${like(search)} OR e.names::text ILIKE ${like(search)} OR p.device_pin ILIKE ${like(search)})` : sql``}`;
  const total = await one<{ n: number }>(tx, sql`SELECT count(*)::int AS n ${join} WHERE ${where}`);
  const items = await rows<PunchRow>(tx, sql`SELECT p.id, p.employee_id AS "employeeId", e.code, e.names, p.device_pin AS "devicePin", p.punched_at AS at,
      p.direction, p.source, p.approval_status AS approval, p.reason_code AS "reasonCode", p.note, p.corrects_id AS "correctsId",
      (SELECT u.full_name FROM users u WHERE u.id = p.entered_by) AS "enteredByName",
      l.sheet_id AS "sheetId", p.shift_sheet_line_id AS "sheetLineId", p.decision_note AS "decisionNote",
      (SELECT o.punched_at FROM attendance_punches o WHERE o.id = p.corrects_id) AS "originalAt"
    ${join} WHERE ${where} ORDER BY p.punched_at ${dir === 'desc' ? sql`DESC` : sql`ASC`}, p.id LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`);
  return { items, total: total?.n ?? 0, page, pageSize };
}
export const listUnmatched = (tx: Executor, f: PunchFilter = {}) => listPunches(tx, { ...f, unmatched: true });
