/**
 * Every handler runs through `apiRoute` (session, permission, zod, idempotency, one transaction for writes, envelope).
 * The services check the permission again and write the audit rows. Failures are `attendance.errors.<code>`.
 */
import { AppError } from '@/lib/api/errors';
import { apiRoute } from '@/lib/api/route';
import { plantDate } from '@/modules/batches/lib/shifts';
import {
  activeQuery, daysQuery, employeesQuery, holidaysQuery, idParams, lookupQuery, MAX_API_RECOMPUTE_DAYS, pinMapInput, punchesQuery,
  recomputeBody, sheetsQuery, verifiedQuery,
} from '../lib/api-schemas';
import {
  assignmentInput, assignUnmatchedInput, correctionInput, decisionInput, employeeInput, holidayInput, manualPunchInput, orgUnitInput,
  reasonInput, sheetDecisionInput, sheetInput, sheetLinesInput, shiftInput,
} from '../lib/schema';
import { addDays } from '../lib/windows';
import { audit, plantZone } from './common';
import {
  addManualPunch, assignShift, assignUnmatched, AttendanceError, commitImport, correctPunch, createEmployee, createSheet, decidePunches,
  decideSheet, deleteHoliday, getEmployee, getSheet, getVerifiedAttendance, listDays, listEmployees, listHolidays, listOrgUnits,
  listPunches, listReasonCodes, listSheets, listShifts, previewImport, recomputeRange, saveHoliday, saveOrgUnit, saveReasonCode,
  saveSheetLines, saveShift, submitSheet, updateEmployee, type ImportFile, type OrgKind,
} from './index';
import { countEmployees, fileKey, listAssignments, lookupEmployees } from './lookups';

const HR_VIEW = { permission: 'hr.employees.view' } as const;
const VIEW = { permission: 'attendance.view' } as const;
/** Master lists that both HR screens and attendance screens show. */
const EITHER = { anyOf: ['attendance.view', 'hr.employees.view'] } as const;
const write = (permission: string) => ({ permission, withTx: true }) as const;

// ---------- employees ----------
export const employeesListRoute = apiRoute({ ...HR_VIEW, query: employeesQuery }, (c) => listEmployees(c.tx, c.query));
export const employeeCreateRoute = apiRoute({ ...write('hr.employees.manage'), body: employeeInput, successStatus: 201 }, (c) => createEmployee(c.tx, c.body, c));
export const employeeGetRoute = apiRoute({ ...HR_VIEW, params: idParams }, async (c) => {
  const employee = await getEmployee(c.tx, c.params.id);
  return { ...employee, photoKey: await fileKey(c.tx, employee.photoFileId), assignments: await listAssignments(c.tx, c.params.id) };
});
export const employeeUpdateRoute = apiRoute({ ...write('hr.employees.manage'), params: idParams, body: employeeInput }, (c) => updateEmployee(c.tx, c.params.id, c.body, c));
export const assignShiftRoute = apiRoute({ ...write('hr.employees.manage'), body: assignmentInput }, (c) => assignShift(c.tx, c.body, c));
export const lookupRoute = apiRoute({ ...EITHER, query: lookupQuery }, (c) => lookupEmployees(c.tx, c.query));

const orgList = (kind: OrgKind) => apiRoute({ ...EITHER, query: activeQuery }, (c) => listOrgUnits(c.tx, kind, c.query.active));
const orgSave = (kind: OrgKind) => apiRoute({ ...write('hr.employees.manage'), body: orgUnitInput }, (c) => saveOrgUnit(c.tx, kind, c.body, c));
export const departmentsListRoute = orgList('department');
export const departmentSaveRoute = orgSave('department');
export const designationsListRoute = orgList('designation');
export const designationSaveRoute = orgSave('designation');

// ---------- calendar ----------
export const shiftsListRoute = apiRoute({ ...EITHER, query: activeQuery }, (c) => listShifts(c.tx, c.query.active));
export const shiftSaveRoute = apiRoute({ ...write('attendance.settings'), body: shiftInput }, (c) => saveShift(c.tx, c.body, c));
export const holidaysListRoute = apiRoute({ ...VIEW, query: holidaysQuery }, async (c) =>
  listHolidays(c.tx, c.query.year ?? Number(plantDate(c.now, await plantZone(c.tx)).slice(0, 4))));
export const holidaySaveRoute = apiRoute({ ...write('attendance.settings'), body: holidayInput }, (c) => saveHoliday(c.tx, c.body, c));
export const holidayDeleteRoute = apiRoute({ ...write('attendance.settings'), params: idParams }, async (c) => {
  await deleteHoliday(c.tx, c.params.id, c);
  return { id: c.params.id };
});
export const reasonsListRoute = apiRoute({ ...VIEW, query: activeQuery }, (c) => listReasonCodes(c.tx, c.query.active));
export const reasonSaveRoute = apiRoute({ ...write('attendance.settings'), body: reasonInput }, (c) => saveReasonCode(c.tx, c.body, c));

// ---------- punches ----------
export const punchesListRoute = apiRoute({ ...VIEW, query: punchesQuery }, (c) => listPunches(c.tx, c.query));
export const manualPunchRoute = apiRoute({ ...write('attendance.enter'), body: manualPunchInput, successStatus: 201 }, (c) => addManualPunch(c.tx, c.body, c));
export const correctPunchRoute = apiRoute({ ...write('attendance.enter'), body: correctionInput, successStatus: 201 }, (c) => correctPunch(c.tx, c.body, c));
export const decidePunchesRoute = apiRoute({ ...write('attendance.approve'), body: decisionInput }, (c) => decidePunches(c.tx, c.body, c));
export const assignUnmatchedRoute = apiRoute({ ...write('attendance.enter'), body: assignUnmatchedInput }, (c) => assignUnmatched(c.tx, c.body, c));

// ---------- shift sheets ----------
export const sheetsListRoute = apiRoute({ ...VIEW, query: sheetsQuery }, (c) => listSheets(c.tx, c.query));
export const sheetCreateRoute = apiRoute({ ...write('attendance.sheets'), body: sheetInput, successStatus: 201 }, (c) => createSheet(c.tx, c.body, c));
export const sheetGetRoute = apiRoute({ ...VIEW, params: idParams }, (c) => getSheet(c.tx, c.params.id));
export const sheetLinesRoute = apiRoute({ ...write('attendance.sheets'), params: idParams, body: sheetLinesInput }, (c) => saveSheetLines(c.tx, c.params.id, c.body, c));
export const sheetSubmitRoute = apiRoute({ ...write('attendance.sheets'), params: idParams }, (c) => submitSheet(c.tx, c.params.id, c));
export const sheetDecideRoute = apiRoute(
  { ...write('attendance.approve'), params: idParams, body: sheetDecisionInput.omit({ sheetId: true }) },
  (c) => decideSheet(c.tx, { ...c.body, sheetId: c.params.id }, c),
);

// ---------- days ----------
export const daysListRoute = apiRoute({ ...VIEW, query: daysQuery }, (c) => listDays(c.tx, c.query));
/** Only verified days: what payroll is allowed to see. */
export const verifiedDaysRoute = apiRoute({ ...VIEW, query: verifiedQuery }, (c) => getVerifiedAttendance(c.tx, c.query.employeeIds, c.query.from, c.query.to));
export const recomputeRoute = apiRoute({ anyOf: ['attendance.approve', 'attendance.settings'], body: recomputeBody, withTx: true }, async (c) => {
  const { from, to, employeeIds } = c.body;
  if (to < from || addDays(from, MAX_API_RECOMPUTE_DAYS - 1) < to) throw new AttendanceError('invalid_range', { max: MAX_API_RECOMPUTE_DAYS });
  if (employeeIds && (await countEmployees(c.tx, employeeIds)) !== new Set(employeeIds).size) throw new AttendanceError('employee_not_found', {}, 404);
  const days = await recomputeRange(c.tx, from, to, { employeeIds, now: c.now });
  await audit(c.tx, c, 'attendance.days.recompute', 'attendance_days', `${from}..${to}`, { after: { from, to, employeeIds: employeeIds ?? 'all', days } });
  return { days };
});

// ---------- import (multipart: `file`, optional `pinMap` as JSON) ----------
const MAX_UPLOAD = 4_000_000;
async function readImport(request: Request): Promise<ImportFile> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new AppError('invalid_upload', {}, 400);
  }
  const file = form.get('file');
  if (!(file instanceof File)) throw new AppError('invalid_upload', {}, 400);
  if (file.size > MAX_UPLOAD) throw new AttendanceError('import_too_large', {}, 413);
  const raw = form.get('pinMap');
  let pinMap: Record<string, string> | undefined;
  if (typeof raw === 'string' && raw !== '') {
    try {
      pinMap = pinMapInput.parse(JSON.parse(raw));
    } catch {
      throw new AttendanceError('invalid_input', { field: 'pinMap' });
    }
  }
  return { bytes: new Uint8Array(await file.arrayBuffer()), filename: file.name, pinMap };
}
const upload = { permission: 'attendance.import', raw: true, maxBodyBytes: MAX_UPLOAD, withTx: true } as const;
const limit = (name: string) => ({ limit: 20, windowSeconds: 60, name });
export const importPreviewRoute = apiRoute({ ...upload, idempotent: false, rateLimit: limit('attendance.import.preview') }, async (c) =>
  previewImport(c.tx, await readImport(c.request), c));
export const importCommitRoute = apiRoute({ ...upload, rateLimit: limit('attendance.import') }, async (c) =>
  commitImport(c.tx, await readImport(c.request), c));
