import { rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { toEmployeeCsv, readEmployeeCsv, type CsvProblem, type EmployeeColumn } from '../lib/employee-csv';
import { AttendanceError, need, type Ctx } from './common';
import { createEmployee, listOrgUnits, updateEmployee, type EmployeeRow } from './employees';
import { listShifts } from './calendar';

type Named = { id: string; names: Record<string, string> };
const lookupByName = (list: readonly Named[]) => new Map(list.flatMap((u) => Object.values(u.names).filter(Boolean).map((n) => [n.toLowerCase(), u.id] as const)));
const everyone = (tx: Executor) => rows<EmployeeRow>(tx, sql`SELECT id, code, names, department_id AS "departmentId", designation_id AS "designationId",
  supervisor_id AS "supervisorId", shift_id AS "shiftId", status, join_date::text AS "joinDate", end_date::text AS "endDate", phone, pay_type AS "payType",
  device_pin AS "devicePin", biometric_consent AS "biometricConsent", photo_file_id AS "photoFileId", notes FROM employees ORDER BY code`);

async function references(tx: Executor) {
  return {
    department: (await listOrgUnits(tx, 'department')) as Named[],
    designation: (await listOrgUnits(tx, 'designation')) as Named[],
    shift: (await listShifts(tx)) as unknown as Named[],
  };
}

export async function exportEmployees(tx: Executor, ctx: Ctx): Promise<{ filename: string; csv: string }> {
  need(ctx.actor, 'hr.employees.view');
  const [all, ref] = [await everyone(tx), await references(tx)];
  const nameOf = (list: Named[], id: string | null) => list.find((u) => u.id === id)?.names.en ?? '';
  return {
    filename: 'employees.csv',
    csv: toEmployeeCsv(all.map((e) => ({
      code: e.code, name_en: e.names.en, name_hi: e.names.hi, name_am: e.names.am, name_om: e.names.om,
      department: nameOf(ref.department, e.departmentId), designation: nameOf(ref.designation, e.designationId), shift: nameOf(ref.shift, e.shiftId),
      supervisor_code: all.find((s) => s.id === e.supervisorId)?.code ?? '', status: e.status, join_date: e.joinDate, end_date: e.endDate ?? '',
      phone: e.phone ?? '', pay_type: e.payType, device_pin: e.devicePin ?? '', notes: e.notes ?? '',
    }))),
  };
}

/** A row with a known code updates that person; an empty code creates one. All or nothing (one transaction). */
export async function importEmployees(tx: Executor, input: { csv: string; commit: boolean }, ctx: Ctx) {
  need(ctx.actor, 'hr.employees.manage');
  const file = readEmployeeCsv(input.csv);
  const all = await everyone(tx);
  const byCode = new Map(all.map((e) => [e.code, e]));
  const ref = await references(tx);
  const maps = { department: lookupByName(ref.department), designation: lookupByName(ref.designation), shift: lookupByName(ref.shift) };
  const problems: CsvProblem[] = [...file.problems];
  const plan = file.rows.map((r, i) => {
    const bad = (column: EmployeeColumn) => problems.push({ row: i + 2, code: 'unknown_reference', column });
    const old = r.code ? byCode.get(r.code) : undefined;
    if (r.code && !old) bad('code');
    const pick = (column: 'department' | 'designation' | 'shift', current: string | null | undefined) => {
      if (!file.present.has(column)) return current ?? null;
      if (!r[column]) return null;
      const id = maps[column].get(r[column].toLowerCase());
      if (!id) bad(column);
      return id ?? null;
    };
    let supervisorId = old?.supervisorId ?? null;
    if (file.present.has('supervisor_code')) {
      supervisorId = r.supervisor_code ? (byCode.get(r.supervisor_code)?.id ?? null) : null;
      if (r.supervisor_code && !supervisorId) bad('supervisor_code');
    }
    const keep = <T>(column: EmployeeColumn, value: T, current: T) => (file.present.has(column) ? value : current);
    return {
      id: old?.id,
      data: {
        names: { en: r.name_en, hi: r.name_hi || old?.names.hi, am: r.name_am || old?.names.am, om: r.name_om || old?.names.om },
        departmentId: pick('department', old?.departmentId), designationId: pick('designation', old?.designationId), shiftId: pick('shift', old?.shiftId),
        supervisorId, joinDate: r.join_date,
        status: (r.status || old?.status || 'active') as EmployeeRow['status'], // a blank cell never reactivates anyone
        endDate: keep('end_date', r.end_date || null, old?.endDate ?? null),
        phone: keep('phone', r.phone || null, old?.phone ?? null),
        payType: (r.pay_type || old?.payType || 'monthly') as EmployeeRow['payType'],
        devicePin: keep('device_pin', r.device_pin || null, old?.devicePin ?? null),
        notes: keep('notes', r.notes || null, old?.notes ?? null),
        biometricConsent: old?.biometricConsent ?? false, photoFileId: old?.photoFileId ?? null,
      },
    };
  });
  const summary = { create: plan.filter((p) => !p.id).length, update: plan.filter((p) => p.id).length, problems: problems.slice(0, 100) };
  if (!input.commit || problems.length) return { ...summary, committed: false };
  for (const [i, row] of plan.entries()) {
    try {
      if (row.id) await updateEmployee(tx, row.id, row.data, ctx);
      else await createEmployee(tx, row.data, ctx);
    } catch (error) {
      if (error instanceof AttendanceError) throw new AttendanceError(error.code, { ...error.params, row: i + 2 }, error.status);
      throw error;
    }
  }
  return { ...summary, committed: true };
}
