// Pure CSV <-> employee rows. Names of departments, designations and shifts are matched in any language.
import { csvCell } from '@/modules/audit/lib/audit-csv';
import { parseCsv } from '@/modules/masterdata/lib/csv';
import { dateStr } from './schema';

export const EMPLOYEE_COLUMNS = ['code', 'name_en', 'name_hi', 'name_am', 'name_om', 'department', 'designation', 'shift', 'supervisor_code', 'status', 'join_date', 'end_date', 'phone', 'pay_type', 'device_pin', 'notes'] as const;
export type EmployeeColumn = (typeof EMPLOYEE_COLUMNS)[number];
export type EmployeeCells = Record<EmployeeColumn, string>;
export const MAX_EMPLOYEE_ROWS = 1000;
export interface CsvProblem { row: number; code: string; column: EmployeeColumn }

export function toEmployeeCsv(rows: readonly Partial<EmployeeCells>[]): string {
  const line = (cells: readonly string[]) => cells.map((c) => csvCell(c)).join(',');
  return `\uFEFF${[line(EMPLOYEE_COLUMNS), ...rows.map((r) => line(EMPLOYEE_COLUMNS.map((c) => r[c] ?? '')))].join('\r\n')}\r\n`;
}

/** `present` lists the columns found, so an update keeps the fields a file does not mention. */
export function readEmployeeCsv(text: string): { rows: EmployeeCells[]; present: Set<EmployeeColumn>; problems: CsvProblem[] } {
  const [header = [], ...body] = parseCsv(text).rows;
  const index = new Map<EmployeeColumn, number>();
  header.forEach((h, i) => {
    const key = h.toLowerCase().trim().replace(/\s+/g, '_') as EmployeeColumn;
    if (EMPLOYEE_COLUMNS.includes(key) && !index.has(key)) index.set(key, i);
  });
  const problems: CsvProblem[] = (['name_en', 'join_date'] as const).filter((c) => !index.has(c)).map((column) => ({ row: 1, code: 'missing_column', column }));
  const rows = body.map((cells) => Object.fromEntries(EMPLOYEE_COLUMNS.map((c) => [c, index.has(c) ? (cells[index.get(c)!] ?? '').trim() : ''])) as EmployeeCells);
  if (rows.length > MAX_EMPLOYEE_ROWS) problems.push({ row: 1, code: 'too_many_rows', column: 'code' });
  const seen = new Set<string>();
  const pins = new Set<string>();
  rows.forEach((r, i) => {
    const bad = (column: EmployeeColumn, code = 'invalid_value') => problems.push({ row: i + 2, code, column });
    if (problems.some((p) => p.code === 'missing_column')) return;
    if (!r.name_en) bad('name_en', 'required');
    if (!dateStr.safeParse(r.join_date).success) bad('join_date');
    if (r.end_date && (!dateStr.safeParse(r.end_date).success || r.end_date < r.join_date)) bad('end_date');
    if (r.status && !['active', 'inactive', 'terminated'].includes(r.status)) bad('status');
    if (r.status === 'terminated' && !r.end_date && (!r.code || index.has('end_date'))) bad('end_date', 'required');
    if (r.pay_type && !['hourly', 'daily', 'monthly'].includes(r.pay_type)) bad('pay_type');
    if (r.device_pin && !/^[A-Za-z0-9]{1,20}$/.test(r.device_pin)) bad('device_pin');
    if (r.code && seen.has(r.code)) bad('code', 'duplicate');
    if (r.device_pin && pins.has(r.device_pin)) bad('device_pin', 'duplicate');
    seen.add(r.code);
    pins.add(r.device_pin);
  });
  return { rows, present: new Set(index.keys()), problems };
}
