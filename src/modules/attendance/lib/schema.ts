// Shared zod input shapes (server now, forms later). Messages are translated from the error code.
import { z } from 'zod';

const uuid = z.string().uuid();
const text = (max: number) => z.string().trim().max(max);
export const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v));
export const clockStr = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const namesInput = z.object({ en: text(120).min(1), hi: text(120).optional(), am: text(120).optional(), om: text(120).optional() });
const instant = z.string().datetime({ offset: true });

export const orgUnitInput = z.object({ id: uuid.optional(), names: namesInput, active: z.boolean().default(true) });
export const employeeInput = z.object({
  names: namesInput,
  departmentId: uuid.nullish(), designationId: uuid.nullish(), supervisorId: uuid.nullish(), shiftId: uuid.nullish(),
  status: z.enum(['active', 'inactive', 'terminated']).default('active'),
  joinDate: dateStr, endDate: dateStr.nullish(), phone: text(30).nullish(),
  payType: z.enum(['hourly', 'daily', 'monthly']).default('monthly'),
  devicePin: text(20).regex(/^[A-Za-z0-9]*$/).nullish(), biometricConsent: z.boolean().default(false),
  photoFileId: uuid.nullish(), notes: text(1000).nullish(),
}).refine((e) => !e.endDate || e.endDate >= e.joinDate, { path: ['endDate'] })
  .refine((e) => e.status !== 'terminated' || !!e.endDate, { path: ['endDate'] });
export const shiftInput = z.object({
  id: uuid.optional(), names: namesInput, start: clockStr, end: clockStr,
  breakMinutes: z.number().int().min(0).max(480).default(0), graceMinutes: z.number().int().min(0).max(180).nullish(), active: z.boolean().default(true),
});
export const assignmentInput = z.object({ employeeIds: z.array(uuid).min(1).max(500), shiftId: uuid, from: dateStr, to: dateStr.nullish() })
  .refine((a) => !a.to || a.to >= a.from, { path: ['to'] });
export const holidayInput = z.object({ id: uuid.optional(), date: dateStr, names: namesInput });
export const reasonInput = z.object({ code: z.string().regex(/^[a-z0-9_]{2,40}$/), names: namesInput, active: z.boolean().default(true) });
const punchFields = { at: instant, direction: z.enum(['in', 'out', 'auto']), reasonCode: z.string().min(1).max(40), note: text(500).min(1) };
export const manualPunchInput = z.object({ employeeId: uuid, ...punchFields });
export const correctionInput = z.object({ punchId: uuid, ...punchFields });
export const decisionInput = z.object({ ids: z.array(uuid).min(1).max(500), decision: z.enum(['approve', 'reject']), note: text(500).optional() });
export const assignUnmatchedInput = z.object({ ids: z.array(uuid).min(1).max(500), employeeId: uuid });
export const sheetInput = z.object({ departmentId: uuid.nullish(), workDate: dateStr, shiftId: uuid });
export const sheetLinesInput = z.array(z.object({
  employeeId: uuid, exception: z.enum(['absent', 'leave', 'late', 'overtime']).nullish(),
  inTime: clockStr.nullish(), outTime: clockStr.nullish(), note: text(500).nullish(),
})).max(500);
export const sheetDecisionInput = z.object({ sheetId: uuid, decision: z.enum(['approve', 'reject']), note: text(500).optional() });
export const pageInput = z.object({
  search: text(80).optional(), page: z.number().int().min(1).default(1), pageSize: z.number().int().min(1).max(100).default(25),
  dir: z.enum(['asc', 'desc']).default('asc'),
});
