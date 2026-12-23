// Derived days: recompute from the punch ledger, then read them for review and payroll.
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { plantDate } from '@/modules/batches/lib/shifts';
import { computeDay, type Punch, type Rules } from '../lib/engine';
import { addDays, classifyDay, dateRange, nightWindows, shiftSpan, workWindows } from '../lib/windows';
import { AttendanceError, like, nowOf, plantZone, setting, toDate, uuidList } from './common';

interface ShiftRow { id: string; start: string; end: string; breakMinutes: number; graceMinutes: number | null }
export const MAX_RECOMPUTE_DAYS = 400;

async function loadConfig(tx: Executor) {
  const rules: Rules = {
    duplicateMinutes: await setting(tx, 'attendance.duplicate_minutes'),
    roundingMinutes: await setting(tx, 'attendance.rounding_minutes'),
    minSessionMinutes: await setting(tx, 'attendance.min_session_minutes'),
    overtimeThresholdMinutes: await setting(tx, 'attendance.overtime_threshold_minutes'),
    deductBreak: await setting(tx, 'attendance.deduct_break'),
  };
  const shifts = await rows<ShiftRow>(tx, sql`SELECT id, start_time::text AS start, end_time::text AS "end", break_minutes AS "breakMinutes", grace_minutes AS "graceMinutes" FROM shifts`);
  return {
    rules, shifts: new Map(shifts.map((s) => [s.id, s])), zone: await plantZone(tx),
    grace: await setting(tx, 'attendance.grace_minutes'), weeklyOff: (await setting(tx, 'attendance.weekly_off_days')).split(',').filter(Boolean).map(Number),
    nightStart: await setting(tx, 'attendance.night_start'), nightEnd: await setting(tx, 'attendance.night_end'),
  };
}
type Config = Awaited<ReturnType<typeof loadConfig>>;

/** Which shift applies on each date: the latest covering assignment, else the employee's default shift. */
export async function shiftResolver(tx: Executor, employeeId: string, from: string, to: string, defaultShiftId: string | null) {
  const list = await rows<{ shiftId: string; from: string; to: string | null }>(tx, sql`
    SELECT shift_id AS "shiftId", from_date::text AS "from", to_date::text AS "to" FROM shift_assignments
    WHERE employee_id = ${employeeId}::uuid AND from_date <= ${to}::date AND (to_date IS NULL OR to_date >= ${from}::date) ORDER BY from_date DESC`);
  return (date: string): string | null => list.find((a) => a.from <= date && (a.to === null || a.to >= date))?.shiftId ?? defaultShiftId;
}

async function computeFor(tx: Executor, cfg: Config, employeeId: string, from: string, to: string, now: Date): Promise<number> {
  const emp = await one<{ joinDate: string; endDate: string | null; shiftId: string | null }>(tx, sql`
    SELECT join_date::text AS "joinDate", end_date::text AS "endDate", shift_id AS "shiftId" FROM employees WHERE id = ${employeeId}::uuid`);
  if (!emp) throw new AttendanceError('employee_not_found', {}, 404);
  const today = plantDate(now, cfg.zone);
  const first = from > emp.joinDate ? from : emp.joinDate;
  const last = [to, today, emp.endDate ?? to].sort()[0]!;
  if (first > last) return 0;
  const dates = dateRange(first, last);

  const shiftIdOn = await shiftResolver(tx, employeeId, addDays(first, -1), addDays(last, 1), emp.shiftId);
  const shiftOn = (date: string) => cfg.shifts.get(shiftIdOn(date) ?? '') ?? null;
  const windows = workWindows(dates, shiftOn, cfg.zone);

  // Approved corrections hide their originals wherever they fall; rejected punches never count.
  const punches = (await rows<{ id: string; at: string; direction: Punch['direction']; approval: Punch['approval'] }>(tx, sql`
    SELECT p.id, p.punched_at AS at, p.direction, p.approval_status AS approval FROM attendance_punches p
    WHERE p.employee_id = ${employeeId}::uuid AND p.approval_status <> 'rejected'
      AND p.punched_at >= ${new Date(windows[0]!.from).toISOString()}::timestamptz AND p.punched_at < ${new Date(windows.at(-1)!.to).toISOString()}::timestamptz
      AND NOT EXISTS (SELECT 1 FROM attendance_punches c WHERE c.corrects_id = p.id AND c.approval_status IN ('approved','auto_approved'))`))
    .map((p) => ({ id: p.id, direction: p.direction, approval: p.approval, at: toDate(p.at).getTime() }));
  const holidays = new Set((await rows<{ d: string }>(tx, sql`SELECT holiday_date::text AS d FROM holidays WHERE holiday_date BETWEEN ${first}::date AND ${last}::date`)).map((r) => r.d));
  const sheetDays = await rows<{ d: string; status: string; exception: string | null }>(tx, sql`
    SELECT s.work_date::text AS d, s.status, l.exception FROM shift_sheet_lines l JOIN shift_sheets s ON s.id = l.sheet_id
    WHERE l.employee_id = ${employeeId}::uuid AND s.status IN ('submitted','approved') AND s.work_date BETWEEN ${first}::date AND ${last}::date`);
  const leave = new Set(sheetDays.filter((s) => s.status === 'approved' && s.exception === 'leave').map((s) => s.d));
  const waiting = new Set(sheetDays.filter((s) => s.status === 'submitted').map((s) => s.d));

  let written = 0;
  for (const w of windows) {
    const shift = shiftOn(w.date);
    const span = shift ? shiftSpan(w.date, shift, cfg.zone) : null;
    const mine = punches.filter((p) => p.at >= w.from && p.at < w.to);
    // A day that has not finished and has no punches is not yet "absent".
    if (!mine.length && now.getTime() < (span?.end ?? w.to)) {
      await tx.execute(sql`DELETE FROM attendance_days WHERE employee_id = ${employeeId}::uuid AND work_date = ${w.date}::date`);
      continue;
    }
    const r = computeDay({
      punches: mine, rules: cfg.rules, dayKind: classifyDay(w.date, { holidays, weeklyOff: cfg.weeklyOff, leave }),
      shift: shift && span ? { ...span, breakMinutes: shift.breakMinutes, graceMinutes: shift.graceMinutes ?? cfg.grace } : null,
      nightWindows: nightWindows(w.date, cfg.nightStart, cfg.nightEnd, cfg.zone),
    });
    const flags = waiting.has(w.date) ? [...new Set([...r.flags, 'pending_approval'])].sort() : r.flags;
    const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString());
    await tx.execute(sql`
      INSERT INTO attendance_days (employee_id, work_date, first_in, last_out, worked_minutes, regular_minutes, overtime_minutes, night_minutes, late, early, status, flags, verified, computed_at, computed_from)
      VALUES (${employeeId}::uuid, ${w.date}::date, ${iso(r.firstIn)}::timestamptz, ${iso(r.lastOut)}::timestamptz, ${r.workedMinutes}, ${r.regularMinutes}, ${r.overtimeMinutes}, ${r.nightMinutes},
        ${r.late}, ${r.early}, ${r.status}, ${jsonb(flags)}, ${r.verified && !waiting.has(w.date)}, ${now.toISOString()}::timestamptz, ${mine.map((p) => p.id).sort().join(',')})
      ON CONFLICT (employee_id, work_date) DO UPDATE SET first_in = EXCLUDED.first_in, last_out = EXCLUDED.last_out, worked_minutes = EXCLUDED.worked_minutes,
        regular_minutes = EXCLUDED.regular_minutes, overtime_minutes = EXCLUDED.overtime_minutes, night_minutes = EXCLUDED.night_minutes, late = EXCLUDED.late,
        early = EXCLUDED.early, status = EXCLUDED.status, flags = EXCLUDED.flags, verified = EXCLUDED.verified, computed_at = EXCLUDED.computed_at, computed_from = EXCLUDED.computed_from`);
    written++;
  }
  return written;
}

function checkRange(from: string, to: string) {
  if (to < from || addDays(from, MAX_RECOMPUTE_DAYS) < to) throw new AttendanceError('invalid_range', { max: MAX_RECOMPUTE_DAYS });
}

export async function recomputeDays(tx: Executor, employeeId: string, from: string, to: string, opts: { now?: Date } = {}): Promise<number> {
  checkRange(from, to);
  return computeFor(tx, await loadConfig(tx), employeeId, from, to, nowOf(opts));
}

/** Several employees (default: everyone employed in the range). Payroll runs this before reading days. */
export async function recomputeRange(tx: Executor, from: string, to: string, opts: { employeeIds?: string[]; now?: Date } = {}): Promise<number> {
  checkRange(from, to);
  const ids = opts.employeeIds ?? (await rows<{ id: string }>(tx, sql`
    SELECT id FROM employees WHERE status <> 'inactive' AND join_date <= ${to}::date AND (end_date IS NULL OR end_date >= ${from}::date) ORDER BY id`)).map((r) => r.id);
  const cfg = await loadConfig(tx);
  let n = 0;
  for (const id of ids) n += await computeFor(tx, cfg, id, from, to, nowOf(opts));
  return n;
}

/** Recomputes the days next to each touched instant, once per employee and date. */
export async function recomputeTouched(tx: Executor, touched: { employeeId: string | null; at: Date | string }[], now: Date) {
  const cfg = await loadConfig(tx);
  const seen = new Set(touched.filter((t) => t.employeeId).map((t) => `${t.employeeId}|${plantDate(toDate(t.at), cfg.zone)}`));
  for (const key of [...seen].sort()) {
    const [id, date] = key.split('|') as [string, string];
    await computeFor(tx, cfg, id, addDays(date, -1), addDays(date, 1), now);
  }
}

export interface DayRow {
  employeeId: string; code: string; names: Record<string, string>; workDate: string; firstIn: string | null; lastOut: string | null;
  workedMinutes: number; regularMinutes: number; overtimeMinutes: number; nightMinutes: number; late: boolean; early: boolean;
  status: string; flags: string[]; verified: boolean;
}
const DAY = sql`d.employee_id AS "employeeId", e.code, e.names, d.work_date::text AS "workDate", d.first_in AS "firstIn", d.last_out AS "lastOut",
  d.worked_minutes AS "workedMinutes", d.regular_minutes AS "regularMinutes", d.overtime_minutes AS "overtimeMinutes", d.night_minutes AS "nightMinutes",
  d.late, d.early, d.status, d.flags, d.verified`;

export async function getVerifiedAttendance(tx: Executor, employeeIds: string[], from: string, to: string): Promise<DayRow[]> {
  if (!employeeIds.length) return [];
  return rows<DayRow>(tx, sql`SELECT ${DAY} FROM attendance_days d JOIN employees e ON e.id = d.employee_id
    WHERE d.verified AND d.employee_id IN (${uuidList(employeeIds)}) AND d.work_date BETWEEN ${from}::date AND ${to}::date ORDER BY e.code, d.work_date`);
}

export interface DayFilter { from: string; to: string; employeeId?: string; departmentId?: string; search?: string; unverifiedOnly?: boolean; page?: number; pageSize?: number; dir?: 'asc' | 'desc' }
export async function listDays(tx: Executor, f: DayFilter) {
  const page = Math.max(1, f.page ?? 1);
  const size = Math.min(100, Math.max(1, f.pageSize ?? 25));
  const where = sql`d.work_date BETWEEN ${f.from}::date AND ${f.to}::date
    ${f.unverifiedOnly ? sql`AND NOT d.verified` : sql``}
    ${f.employeeId ? sql`AND d.employee_id = ${f.employeeId}::uuid` : sql``}
    ${f.departmentId ? sql`AND e.department_id = ${f.departmentId}::uuid` : sql``}
    ${f.search ? sql`AND (e.code ILIKE ${like(f.search)} OR e.names::text ILIKE ${like(f.search)})` : sql``}`;
  const total = await one<{ n: number }>(tx, sql`SELECT count(*)::int AS n FROM attendance_days d JOIN employees e ON e.id = d.employee_id WHERE ${where}`);
  const items = await rows<DayRow>(tx, sql`SELECT ${DAY} FROM attendance_days d JOIN employees e ON e.id = d.employee_id WHERE ${where}
    ORDER BY d.work_date ${f.dir === 'desc' ? sql`DESC` : sql`ASC`}, e.code LIMIT ${size} OFFSET ${(page - 1) * size}`);
  const counts = await rows<{ status: string; n: number }>(tx, sql`SELECT d.status, count(*)::int AS n FROM attendance_days d JOIN employees e ON e.id = d.employee_id WHERE ${where} GROUP BY d.status`);
  return { items, total: total?.n ?? 0, page, pageSize: size, summary: Object.fromEntries(counts.map((c) => [c.status, c.n])) as Record<string, number> };
}
export const listUnverifiedDays = (tx: Executor, f: DayFilter) => listDays(tx, { ...f, unverifiedOnly: true });
