// Query, params and body shapes of /api/employees and /api/attendance. Screens reuse the inferred types.
import { z } from 'zod';
import { dateStr } from './schema';

const uuid = z.string().uuid();
const search = z.string().trim().max(80).optional();
const flag = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1').optional();
const paging = {
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  dir: z.enum(['asc', 'desc']).optional(),
};
const instant = z.string().datetime({ offset: true });
/** `a,b,c` or a repeated key. */
const uuidCsv = z.union([z.string(), z.array(z.string())])
  .transform((v) => (Array.isArray(v) ? v : v.split(',')).filter(Boolean))
  .pipe(z.array(uuid).min(1).max(200));

export const idParams = z.object({ id: uuid });
export const employeesQuery = z.object({
  ...paging, search, departmentId: uuid.optional(),
  status: z.enum(['active', 'inactive', 'terminated']).optional(), sort: z.enum(['code', 'name', 'joinDate']).optional(),
});
export const lookupQuery = z.object({ search, departmentId: uuid.optional(), limit: z.coerce.number().int().min(1).max(500).default(50) });
export const activeQuery = z.object({ active: flag });
export const holidaysQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() });
export const punchesQuery = z.object({
  ...paging, search, employeeId: uuid.optional(), unmatched: flag, decidable: flag, departmentId: uuid.optional(), from: instant.optional(), to: instant.optional(),
  approval: z.enum(['pending', 'approved', 'rejected', 'auto_approved']).optional(),
  source: z.enum(['device', 'manual', 'shift_sheet', 'correction']).optional(),
});
export const sheetsQuery = z.object({
  ...paging, departmentId: uuid.optional(), from: dateStr.optional(), to: dateStr.optional(),
  status: z.enum(['draft', 'submitted', 'approved', 'rejected']).optional(),
});
export const daysQuery = z.object({
  ...paging, search, from: dateStr, to: dateStr, employeeId: uuid.optional(), departmentId: uuid.optional(), unverifiedOnly: flag,
});
export const verifiedQuery = z.object({ employeeIds: uuidCsv, from: dateStr, to: dateStr });
/** A recompute runs inside one request, so it is kept well within a serverless time limit. */
export const MAX_API_RECOMPUTE_DAYS = 62;
export const recomputeBody = z.object({ from: dateStr, to: dateStr, employeeIds: z.array(uuid).min(1).max(500).optional() });
export const pinMapInput = z.record(z.string().min(1).max(20), uuid);
