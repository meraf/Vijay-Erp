// Small reads the screens need that the domain services do not cover.
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { like } from './common';

export interface EmployeeOption { id: string; code: string; names: Record<string, string>; departmentId: string | null; shiftId: string | null; status: string }

/** Names and codes only (no phone, pay or notes), for people who enter attendance but may not open HR records. */
export const lookupEmployees = (tx: Executor, f: { search?: string; departmentId?: string; limit: number }) =>
  rows<EmployeeOption>(tx, sql`SELECT id, code, names, department_id AS "departmentId", shift_id AS "shiftId", status FROM employees
    WHERE status <> 'inactive' ${f.departmentId ? sql`AND department_id = ${f.departmentId}::uuid` : sql``}
      ${f.search ? sql`AND (code ILIKE ${like(f.search)} OR names::text ILIKE ${like(f.search)})` : sql``}
    ORDER BY code LIMIT ${f.limit}`);

export const listAssignments = (tx: Executor, employeeId: string) =>
  rows<{ id: string; shiftId: string; from: string; to: string | null }>(tx, sql`
    SELECT id, shift_id AS "shiftId", from_date::text AS "from", to_date::text AS "to" FROM shift_assignments
    WHERE employee_id = ${employeeId}::uuid ORDER BY from_date DESC LIMIT 100`);

export async function countEmployees(tx: Executor, ids: string[]): Promise<number> {
  const row = await one<{ n: number }>(tx, sql`SELECT count(*)::int AS n FROM employees WHERE id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`);
  return row?.n ?? 0;
}

export async function fileKey(tx: Executor, id: string | null): Promise<string | null> {
  if (!id) return null;
  return (await one<{ key: string }>(tx, sql`SELECT storage_key AS key FROM files WHERE id = ${id}::uuid`))?.key ?? null;
}
