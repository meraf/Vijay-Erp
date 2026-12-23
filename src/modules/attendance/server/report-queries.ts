import type { ReportContext, ReportRow } from '@/lib/registry-types';
import { plantDate } from '@/modules/batches/lib/shifts';
import { rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { localizedName, type Names } from '@/modules/masterdata/lib/names';
import { pdfT } from '@/modules/print/pdf/translate';
import { unusualManualShare } from '../lib/unusual';
import { addDays, dateRange } from '../lib/windows';
import { like, toDate } from './common';

export interface RangeFilters { from?: string; to?: string; search?: string }
const t = (ctx: ReportContext, group: string, value: string) => pdfT(ctx.locale, `attendance.${group}.${value}`);
const name = (ctx: ReportContext, names: Names | null) => (names ? localizedName({ names }, ctx.locale) : '');
const hours = (minutes: number) => (minutes / 60).toFixed(2);
const range = (f: RangeFilters, ctx: ReportContext) => {
  const to = f.to ?? plantDate(new Date(), ctx.timeZone);
  return { from: f.from ?? addDays(to, -30), to };
};
const who = (search?: string) => (search ? sql`AND (e.code ILIKE ${like(search)} OR e.names::text ILIKE ${like(search)} OR dp.names::text ILIKE ${like(search)})` : sql``);
const local = (column: ReturnType<typeof sql>, ctx: ReportContext) => sql`(${column} AT TIME ZONE ${ctx.timeZone})::date`;

interface Day {
  id: string; date: string; code: string; names: Names; department: Names | null; firstIn: string | null; lastOut: string | null;
  worked: number; overtime: number; status: string; late: boolean; early: boolean; verified: boolean; missingIn: boolean; missingOut: boolean;
}
async function days(ex: Executor, f: RangeFilters, ctx: ReportContext) {
  const { from, to } = range(f, ctx);
  return rows<Day>(ex, sql`SELECT e.id, d.work_date::text AS date, e.code, e.names, dp.names AS department, d.first_in AS "firstIn", d.last_out AS "lastOut",
      d.worked_minutes AS worked, d.overtime_minutes AS overtime, d.status, d.late, d.early, d.verified,
      (d.flags @> '["missing_in"]'::jsonb) AS "missingIn", (d.flags @> '["missing_out"]'::jsonb) AS "missingOut"
    FROM attendance_days d JOIN employees e ON e.id = d.employee_id LEFT JOIN departments dp ON dp.id = e.department_id
    WHERE d.work_date BETWEEN ${from}::date AND ${to}::date ${who(f.search)} ORDER BY d.work_date, e.code`);
}
const at = (value: string | null) => (value ? toDate(value) : null);

export async function* dailyRows(ex: Executor, f: RangeFilters, ctx: ReportContext): AsyncGenerator<ReportRow> {
  for (const d of await days(ex, f, ctx))
    yield { date: d.date, code: d.code, name: name(ctx, d.names), department: name(ctx, d.department), firstIn: at(d.firstIn), lastOut: at(d.lastOut),
      hours: hours(d.worked), overtime: hours(d.overtime), status: t(ctx, 'status', d.status), verified: d.verified };
}

export async function* exceptionRows(ex: Executor, f: RangeFilters, ctx: ReportContext): AsyncGenerator<ReportRow> {
  for (const d of await days(ex, f, ctx)) if (d.late || d.early || d.overtime > 0)
    yield { date: d.date, code: d.code, name: name(ctx, d.names), late: d.late, early: d.early, overtime: hours(d.overtime), verified: d.verified };
}

export async function* missingRows(ex: Executor, f: RangeFilters, ctx: ReportContext): AsyncGenerator<ReportRow> {
  for (const d of await days(ex, f, ctx)) if (d.missingIn || d.missingOut)
    yield { date: d.date, code: d.code, name: name(ctx, d.names), department: name(ctx, d.department), firstIn: at(d.firstIn), lastOut: at(d.lastOut), missingIn: d.missingIn, missingOut: d.missingOut };
}

/** One row per employee for the month that contains `from`. */
export async function* monthlyRows(ex: Executor, f: { from?: string; search?: string }, ctx: ReportContext): AsyncGenerator<ReportRow> {
  const first = `${(f.from ?? plantDate(new Date(), ctx.timeZone)).slice(0, 7)}-01`;
  const month = dateRange(first, addDays(first, 30)).filter((d) => d.startsWith(first.slice(0, 7)));
  const people = new Map<string, Day[]>();
  for (const d of await days(ex, { from: first, to: month.at(-1), search: f.search }, ctx)) people.set(d.id, [...(people.get(d.id) ?? []), d]);
  for (const list of [...people.values()].sort((a, b) => a[0]!.code.localeCompare(b[0]!.code))) {
    const count = (status: string) => list.filter((d) => d.status === status).length;
    const row: ReportRow = { code: list[0]!.code, name: name(ctx, list[0]!.names), present: count('present'), absent: count('absent'), leave: count('leave'),
      incomplete: count('incomplete'), overtime: hours(list.reduce((n, d) => n + d.overtime, 0)) };
    for (const d of list) row[`d${Number(d.date.slice(8))}`] = t(ctx, 'reports.short', d.status);
    yield row;
  }
}

export async function* manualVsDeviceRows(ex: Executor, f: RangeFilters & { groupBy: 'employee' | 'supervisor' | 'period' }, ctx: ReportContext): AsyncGenerator<ReportRow> {
  const { from, to } = range(f, ctx);
  const punches = await rows<{ source: string; date: string; code: string; names: Names; supervisor: Names | null; supervisorCode: string | null }>(ex, sql`
    SELECT p.source, ${local(sql`p.punched_at`, ctx)}::text AS date, e.code, e.names, s.names AS supervisor, s.code AS "supervisorCode"
    FROM attendance_punches p JOIN employees e ON e.id = p.employee_id LEFT JOIN employees s ON s.id = e.supervisor_id LEFT JOIN departments dp ON dp.id = e.department_id
    WHERE p.approval_status <> 'rejected' AND ${local(sql`p.punched_at`, ctx)} BETWEEN ${from}::date AND ${to}::date ${who(f.search)}`);
  const groups = new Map<string, { label: string; device: number; manual: number; sheet: number; correction: number; total: number }>();
  const plant = { manual: 0, total: 0 };
  for (const p of punches) {
    const label = f.groupBy === 'period' ? p.date.slice(0, 7) : f.groupBy === 'supervisor'
      ? (p.supervisorCode ? `${p.supervisorCode} ${name(ctx, p.supervisor)}` : '–') : `${p.code} ${name(ctx, p.names)}`;
    const g = groups.get(label) ?? { label, device: 0, manual: 0, sheet: 0, correction: 0, total: 0 };
    g[p.source === 'shift_sheet' ? 'sheet' : (p.source as 'device' | 'manual' | 'correction')] += 1;
    g.total += 1;
    plant.total += 1;
    if (p.source !== 'device') plant.manual += 1;
    groups.set(label, g);
  }
  for (const g of [...groups.values()].sort((a, b) => a.label.localeCompare(b.label))) {
    const typed = g.total - g.device;
    yield { group: g.label, device: g.device, manual: g.manual, sheet: g.sheet, correction: g.correction, total: g.total,
      typedPercent: ((typed / g.total) * 100).toFixed(1), unusual: unusualManualShare({ manual: typed, total: g.total }, plant) };
  }
}

export async function* backlogRows(ex: Executor, f: RangeFilters, ctx: ReportContext): AsyncGenerator<ReportRow> {
  const { from, to } = range(f, ctx);
  const items = await rows<{ at: string; code: string | null; names: Names | null; source: string; enteredBy: string | null; note: string | null; waiting: number }>(ex, sql`
    SELECT p.punched_at AS at, e.code, e.names, p.source, u.full_name AS "enteredBy", p.note,
      greatest(0, floor(extract(epoch FROM now() - p.entered_at) / 86400))::int AS waiting
    FROM attendance_punches p LEFT JOIN employees e ON e.id = p.employee_id LEFT JOIN users u ON u.id = p.entered_by LEFT JOIN departments dp ON dp.id = e.department_id
    WHERE p.approval_status = 'pending' AND ${local(sql`p.punched_at`, ctx)} BETWEEN ${from}::date AND ${to}::date ${who(f.search)} ORDER BY p.entered_at`);
  for (const p of items)
    yield { at: toDate(p.at), code: p.code ?? '', name: name(ctx, p.names), source: t(ctx, 'source', p.source), enteredBy: p.enteredBy ?? '', note: p.note ?? '', waiting: p.waiting };
}

export async function* registerRows(ex: Executor, f: { search?: string; status?: string }, ctx: ReportContext): AsyncGenerator<ReportRow> {
  const items = await rows<{ code: string; names: Names; department: Names | null; designation: Names | null; shift: Names | null; status: string; joinDate: string; phone: string | null; payType: string; pin: string | null }>(ex, sql`
    SELECT e.code, e.names, dp.names AS department, dg.names AS designation, sh.names AS shift, e.status, e.join_date::text AS "joinDate", e.phone, e.pay_type AS "payType", e.device_pin AS pin
    FROM employees e LEFT JOIN departments dp ON dp.id = e.department_id LEFT JOIN designations dg ON dg.id = e.designation_id LEFT JOIN shifts sh ON sh.id = e.shift_id
    WHERE (${!f.status} OR e.status = ${f.status ?? null}) ${who(f.search)} ORDER BY e.code`);
  for (const e of items)
    yield { code: e.code, name: name(ctx, e.names), department: name(ctx, e.department), designation: name(ctx, e.designation), shift: name(ctx, e.shift),
      status: t(ctx, 'employeeStatus', e.status), joinDate: e.joinDate, phone: e.phone ?? '', payType: t(ctx, 'payType', e.payType), pin: e.pin ?? '' };
}
