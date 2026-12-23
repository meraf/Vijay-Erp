import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { exportEmployees, importEmployees } from './employee-import';

export const employeesExportRoute = apiRoute({ permission: 'hr.employees.view' }, (c) => exportEmployees(c.tx, c));
export const employeesImportRoute = apiRoute(
  { permission: 'hr.employees.manage', withTx: true, body: z.object({ csv: z.string().min(1).max(500_000), commit: z.boolean() }) },
  (c) => importEmployees(c.tx, c.body, c),
);
