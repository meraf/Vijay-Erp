// Departments, designations and employees. Codes come only from the numbering engine.
import { newId } from '@/lib/ids';
import { allocateNumber } from '@/modules/numbering/server';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { employeeInput, orgUnitInput, pageInput } from '../lib/schema';
import { AttendanceError, audit, like, need, nowOf, parse, type Ctx } from './common';

export type OrgKind = 'department' | 'designation';
const orgTable = (kind: OrgKind) => (kind === 'department' ? sql`departments` : sql`designations`);

export async function saveOrgUnit(tx: Executor, kind: OrgKind, input: unknown, ctx: Ctx): Promise<{ id: string }> {
  need(ctx.actor, 'hr.employees.manage');
  const data = parse(orgUnitInput, input);
  const id = data.id ?? newId();
  if (data.id) {
    const done = await one(tx, sql`UPDATE ${orgTable(kind)} SET names = ${jsonb(data.names)}, active = ${data.active} WHERE id = ${id}::uuid RETURNING id`);
    if (!done) throw new AttendanceError('not_found', {}, 404);
  } else await tx.execute(sql`INSERT INTO ${orgTable(kind)} (id, names, active) VALUES (${id}::uuid, ${jsonb(data.names)}, ${data.active})`);
  await audit(tx, ctx, `attendance.${kind}.save`, kind, id, { after: data });
  return { id };
}
export const listOrgUnits = (tx: Executor, kind: OrgKind, activeOnly = false) =>
  rows<{ id: string; names: Record<string, string>; active: boolean }>(tx, sql`
    SELECT id, names, active FROM ${orgTable(kind)} ${activeOnly ? sql`WHERE active` : sql``} ORDER BY names->>'en'`);

export interface EmployeeRow {
  id: string; code: string; names: Record<string, string>; departmentId: string | null; designationId: string | null; supervisorId: string | null;
  shiftId: string | null; status: 'active' | 'inactive' | 'terminated'; joinDate: string; endDate: string | null; phone: string | null;
  payType: 'hourly' | 'daily' | 'monthly'; devicePin: string | null; biometricConsent: boolean; photoFileId: string | null; notes: string | null;
}
const EMP = sql`e.id, e.code, e.names, e.department_id AS "departmentId", e.designation_id AS "designationId", e.supervisor_id AS "supervisorId",
  e.shift_id AS "shiftId", e.status, e.join_date::text AS "joinDate", e.end_date::text AS "endDate", e.phone, e.pay_type AS "payType",
  e.device_pin AS "devicePin", e.biometric_consent AS "biometricConsent", e.photo_file_id AS "photoFileId", e.notes`;

export async function getEmployee(tx: Executor, id: string): Promise<EmployeeRow> {
  const row = await one<EmployeeRow>(tx, sql`SELECT ${EMP} FROM employees e WHERE e.id = ${id}::uuid`);
  if (!row) throw new AttendanceError('employee_not_found', {}, 404);
  return row;
}

async function checkRefs(tx: Executor, id: string, data: { supervisorId?: string | null; devicePin?: string | null }) {
  if (data.devicePin && (await one(tx, sql`SELECT 1 AS x FROM employees WHERE device_pin = ${data.devicePin} AND id <> ${id}::uuid`)))
    throw new AttendanceError('pin_in_use', { pin: data.devicePin }, 409);
  if (!data.supervisorId) return;
  const loop = await one(tx, sql`WITH RECURSIVE chain(id) AS (
      SELECT ${data.supervisorId}::uuid UNION SELECT e.supervisor_id FROM employees e JOIN chain c ON c.id = e.id WHERE e.supervisor_id IS NOT NULL)
    SELECT 1 AS x FROM chain WHERE id = ${id}::uuid`);
  if (loop) throw new AttendanceError('supervisor_loop');
}

export async function createEmployee(tx: Executor, input: unknown, ctx: Ctx): Promise<{ id: string; code: string }> {
  need(ctx.actor, 'hr.employees.manage');
  const d = parse(employeeInput, input);
  const id = newId();
  await checkRefs(tx, id, d);
  const code = await allocateNumber(tx, 'employee', nowOf(ctx));
  await tx.execute(sql`INSERT INTO employees (id, code, names, department_id, designation_id, supervisor_id, shift_id, status, join_date, end_date, phone, pay_type, device_pin, biometric_consent, photo_file_id, notes)
    VALUES (${id}::uuid, ${code}, ${jsonb(d.names)}, ${d.departmentId ?? null}::uuid, ${d.designationId ?? null}::uuid, ${d.supervisorId ?? null}::uuid, ${d.shiftId ?? null}::uuid,
      ${d.status}, ${d.joinDate}::date, ${d.endDate ?? null}::date, ${d.phone || null}, ${d.payType}, ${d.devicePin || null}, ${d.biometricConsent}, ${d.photoFileId ?? null}::uuid, ${d.notes || null})`);
  await audit(tx, ctx, 'attendance.employee.create', 'employee', id, { after: { code, ...d } });
  return { id, code };
}

/** Full replacement of the editable fields; the code never changes. */
export async function updateEmployee(tx: Executor, id: string, input: unknown, ctx: Ctx): Promise<{ id: string }> {
  need(ctx.actor, 'hr.employees.manage');
  const d = parse(employeeInput, input);
  const before = await getEmployee(tx, id);
  await checkRefs(tx, id, d);
  await tx.execute(sql`UPDATE employees SET names = ${jsonb(d.names)}, department_id = ${d.departmentId ?? null}::uuid, designation_id = ${d.designationId ?? null}::uuid,
    supervisor_id = ${d.supervisorId ?? null}::uuid, shift_id = ${d.shiftId ?? null}::uuid, status = ${d.status}, join_date = ${d.joinDate}::date, end_date = ${d.endDate ?? null}::date,
    phone = ${d.phone || null}, pay_type = ${d.payType}, device_pin = ${d.devicePin || null}, biometric_consent = ${d.biometricConsent},
    photo_file_id = ${d.photoFileId ?? null}::uuid, notes = ${d.notes || null} WHERE id = ${id}::uuid`);
  await audit(tx, ctx, 'attendance.employee.update', 'employee', id, { before, after: d });
  return { id };
}

export interface EmployeeFilter {
  search?: string; departmentId?: string; status?: EmployeeRow['status']; sort?: 'code' | 'name' | 'joinDate'; dir?: 'asc' | 'desc'; page?: number; pageSize?: number;
}
export async function listEmployees(tx: Executor, f: EmployeeFilter = {}) {
  const { page, pageSize, dir, search } = parse(pageInput, { page: f.page, pageSize: f.pageSize, dir: f.dir, search: f.search });
  const where = sql`true ${f.departmentId ? sql`AND e.department_id = ${f.departmentId}::uuid` : sql``} ${f.status ? sql`AND e.status = ${f.status}` : sql``}
    ${search ? sql`AND (e.code ILIKE ${like(search)} OR e.names::text ILIKE ${like(search)} OR e.phone ILIKE ${like(search)} OR e.device_pin ILIKE ${like(search)})` : sql``}`;
  const order = f.sort === 'name' ? sql`e.names->>'en'` : f.sort === 'joinDate' ? sql`e.join_date` : sql`e.code`;
  const total = await one<{ n: number }>(tx, sql`SELECT count(*)::int AS n FROM employees e WHERE ${where}`);
  const items = await rows<EmployeeRow>(tx, sql`SELECT ${EMP} FROM employees e WHERE ${where}
    ORDER BY ${order} ${dir === 'desc' ? sql`DESC` : sql`ASC`}, e.id LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`);
  return { items, total: total?.n ?? 0, page, pageSize };
}
