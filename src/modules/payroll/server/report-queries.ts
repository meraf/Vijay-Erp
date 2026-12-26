// Rows of the payroll reports. Only approved and locked runs count: drafts are not payroll yet.
import { dec } from '@/lib/decimal';
import type { ReportContext } from '@/lib/registry-types';
import { rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { pdfT } from '@/modules/print/pdf/translate';
import { componentLabel } from '../lib/outputs';
import type { Names } from '../lib/types';

export interface Range { from?: string; to?: string; search?: string }
const local = (names: Names | null, locale: string) => names?.[locale as keyof Names] || names?.en || '';
/** Periods that touch the chosen dates. */
const inRange = (f: Range) => sql`r.status IN ('approved','locked')
  ${f.from ? sql`AND p.to_date >= ${f.from}::date` : sql``} ${f.to ? sql`AND p.from_date <= ${f.to}::date` : sql``}`;
const matches = (search: string | undefined, ...values: string[]) => !search || values.join(' ').toLowerCase().includes(search.toLowerCase());

type Line = { run: string; period: string; code: string; names: Names; department: Names | null; payableDays: string;
  gross: string; deductions: string; net: string; employer: string; advance: string };
const lines = (ex: Executor, f: Range) => rows<Line>(ex, sql`
  SELECT r.number AS run, p.name AS period, e.code, e.names, d.names AS department, l.attendance->>'payableDays' AS "payableDays",
    l.gross::text AS gross, l.deductions::text AS deductions, l.net::text AS net, COALESCE(l.breakdown->>'employer', '0') AS employer,
    COALESCE(l.breakdown->>'recovered', '0') AS advance
  FROM payroll_run_lines l JOIN payroll_runs r ON r.id = l.run_id JOIN pay_periods p ON p.id = r.period_id
    JOIN employees e ON e.id = l.employee_id LEFT JOIN departments d ON d.id = e.department_id
  WHERE ${inRange(f)} ORDER BY p.from_date DESC, e.code`);

export async function* registerRows(ex: Executor, f: Range, ctx: ReportContext) {
  for (const l of await lines(ex, f)) {
    const name = local(l.names, ctx.locale), department = local(l.department, ctx.locale);
    if (!matches(f.search, l.run, l.period, l.code, name, department)) continue;
    yield { ...l, name, department, otherDeductions: dec(l.deductions).minus(l.advance).toString() };
  }
}

export async function* deductionRows(ex: Executor, f: Range, ctx: ReportContext) {
  const list = await rows<{ run: string; period: string; key: string; kind: string; names: Names | null; employees: number; amount: string }>(ex, sql`
    SELECT r.number AS run, p.name AS period, COALESCE(s->>'adjusts', s->>'key') AS key, s->>'kind' AS kind,
      (array_agg(c.names) FILTER (WHERE c.names IS NOT NULL))[1] AS names, count(DISTINCT l.employee_id)::int AS employees, sum((s->>'amount')::numeric)::text AS amount
    FROM payroll_run_lines l JOIN payroll_runs r ON r.id = l.run_id JOIN pay_periods p ON p.id = r.period_id
      CROSS JOIN LATERAL jsonb_array_elements(l.breakdown->'steps') s
      LEFT JOIN pay_components c ON c.version_id = l.rule_version_id AND c.key = COALESCE(s->>'adjusts', s->>'key')
    WHERE ${inRange(f)} AND s->>'kind' <> 'earning'
    GROUP BY r.number, p.name, p.from_date, 3, 4 ORDER BY p.from_date DESC, 4, 3`);
  for (const d of list) {
    const component = componentLabel(d.key, d.names ?? undefined, ctx.locale, (k) => pdfT(ctx.locale, `paycomponents.${k}`));
    if (!matches(f.search, d.run, d.period, component)) continue;
    yield { run: d.run, period: d.period, component, kind: pdfT(ctx.locale, `payroll.kinds.${d.kind}`), employees: d.employees, amount: d.amount };
  }
}

/** Every advance given and every recovery booked, with what the person owed after each. */
export async function* advanceRows(ex: Executor, f: Range, ctx: ReportContext) {
  const list = await rows<{ date: string; code: string; names: Names; entry: 'issued' | 'recovered'; run: string | null; amount: string }>(ex, sql`
    SELECT * FROM (
      SELECT a.issued_on::text AS date, e.code, e.names, 'issued' AS entry, NULL::text AS run, a.amount::text AS amount, 0 AS ord
      FROM advances a JOIN employees e ON e.id = a.employee_id
      UNION ALL
      SELECT p.to_date::text, e.code, e.names, 'recovered', r.number, sum(v.amount)::text, 1
      FROM advance_recoveries v JOIN payroll_run_lines l ON l.id = v.run_line_id JOIN payroll_runs r ON r.id = l.run_id
        JOIN pay_periods p ON p.id = r.period_id JOIN employees e ON e.id = l.employee_id
      GROUP BY p.to_date, e.code, e.names, r.number
    ) x ORDER BY code, date, ord`);
  const balance = new Map<string, ReturnType<typeof dec>>();
  for (const a of list) {
    const after = (balance.get(a.code) ?? dec('0'))[a.entry === 'issued' ? 'plus' : 'minus'](a.amount);
    balance.set(a.code, after);
    const name = local(a.names, ctx.locale);
    // The balance is worked out over the whole history; the dates only choose which entries are shown.
    if ((f.from && a.date < f.from) || (f.to && a.date > f.to) || !matches(f.search, a.code, name, a.run ?? '')) continue;
    yield { date: a.date, code: a.code, name, entry: pdfT(ctx.locale, `payroll.reports.entry.${a.entry}`), run: a.run ?? '',
      issued: a.entry === 'issued' ? a.amount : null, recovered: a.entry === 'recovered' ? a.amount : null, balance: after.toString() };
  }
}

export async function* costRows(ex: Executor, f: Range, ctx: ReportContext) {
  const groups = new Map<string, { run: string; period: string; department: string; employees: number; gross: ReturnType<typeof dec>; employer: ReturnType<typeof dec>; net: ReturnType<typeof dec> }>();
  for (const l of await lines(ex, f)) {
    const department = local(l.department, ctx.locale) || pdfT(ctx.locale, 'payslip.accounting.noDepartment');
    const key = JSON.stringify([l.run, department]);
    const g = groups.get(key) ?? { run: l.run, period: l.period, department, employees: 0, gross: dec('0'), employer: dec('0'), net: dec('0') };
    groups.set(key, { ...g, employees: g.employees + 1, gross: g.gross.plus(l.gross), employer: g.employer.plus(l.employer), net: g.net.plus(l.net) });
  }
  for (const g of groups.values()) {
    if (!matches(f.search, g.run, g.period, g.department)) continue;
    yield { run: g.run, period: g.period, department: g.department, employees: g.employees, gross: g.gross.toString(),
      employer: g.employer.toString(), cost: g.gross.plus(g.employer).toString(), net: g.net.toString() };
  }
}
