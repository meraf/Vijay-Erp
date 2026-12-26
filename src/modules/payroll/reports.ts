import { z } from 'zod';
import { db } from '@/db/client';
import type { ReportColumn, ReportDef } from '@/lib/registry-types';
import type { Executor } from '@/modules/inventory/server/sql';
import { defineReport } from '@/modules/reports/define';
import { advanceRows, costRows, deductionRows, registerRows } from './server/report-queries';

const ex = () => db as unknown as Executor;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined);
const filters = z.object({ from: day, to: day, search: z.string().trim().max(100).optional().catch(undefined) });
const col = (key: string, type: ReportColumn['type'], extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, titleKey: `payroll.reports.col.${key}`, type, ...extra });
const money = (key: string) => col(key, 'money', { total: true });
/** Readers of payroll may look; taking the figures away needs the export permission. */
const base = (id: string) => ({ id: `payroll.${id}`, titleKey: `payroll.reports.${id}`, permission: 'payroll.view', exportPermission: 'payroll.export', group: 'payroll', filters });

export const reports: ReportDef<any>[] = [ // eslint-disable-line @typescript-eslint/no-explicit-any
  defineReport({ ...base('register'),
    columns: [col('run', 'text'), col('period', 'text'), col('code', 'text'), col('name', 'text'), col('department', 'text'), col('payableDays', 'integer'),
      money('gross'), money('advance'), money('otherDeductions'), money('deductions'), money('net'), money('employer')],
    query: (f, ctx) => registerRows(ex(), f, ctx) }),
  defineReport({ ...base('deductions'),
    columns: [col('run', 'text'), col('period', 'text'), col('component', 'text'), col('kind', 'text'), col('employees', 'integer'), money('amount')],
    query: (f, ctx) => deductionRows(ex(), f, ctx) }),
  defineReport({ ...base('advances'),
    columns: [col('date', 'date'), col('code', 'text'), col('name', 'text'), col('entry', 'text'), col('run', 'text'), money('issued'), money('recovered'), col('balance', 'money')],
    query: (f, ctx) => advanceRows(ex(), f, ctx) }),
  defineReport({ ...base('cost'),
    columns: [col('run', 'text'), col('period', 'text'), col('department', 'text'), col('employees', 'integer'), money('gross'), money('employer'), money('cost'), money('net')],
    query: (f, ctx) => costRows(ex(), f, ctx) }),
];
export default reports;
