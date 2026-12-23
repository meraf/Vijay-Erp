import { z } from 'zod';
import { db } from '@/db/client';
import type { ReportColumn, ReportDef } from '@/lib/registry-types';
import type { Executor } from '@/modules/inventory/server/sql';
import { defineReport } from '@/modules/reports/define';
import { backlogRows, dailyRows, exceptionRows, manualVsDeviceRows, missingRows, monthlyRows, registerRows } from './server/report-queries';

const ex = () => db as unknown as Executor;
const optional = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const search = optional(z.string().trim().max(100));
const range = { from: optional(day), to: optional(day), search };
const col = (key: string, type: ReportColumn['type'], extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, titleKey: `attendance.reports.col.${key}`, type, ...extra });
const base = (id: string, key: string, permission = 'attendance.view') => ({ id: `attendance.${id}`, titleKey: `attendance.reports.${key}`, permission, group: 'attendance' });
const person = [col('code', 'text'), col('name', 'text')];

export const reports: ReportDef<any>[] = [ // eslint-disable-line @typescript-eslint/no-explicit-any
  defineReport({ ...base('daily', 'daily'), filters: z.object(range),
    columns: [col('date', 'date'), ...person, col('department', 'text'), col('firstIn', 'datetime'), col('lastOut', 'datetime'), col('hours', 'quantity', { total: true }), col('overtime', 'quantity', { total: true }), col('status', 'text'), col('verified', 'boolean')],
    query: (f, ctx) => dailyRows(ex(), f, ctx) }),
  defineReport({ ...base('monthly', 'monthly'), filters: z.object({ from: optional(day), search }),
    columns: [...person, ...Array.from({ length: 31 }, (_, i): ReportColumn => ({ key: `d${i + 1}`, titleKey: `attendance.reports.day.d${i + 1}`, type: 'text', width: 3 })),
      col('present', 'integer'), col('absent', 'integer'), col('leave', 'integer'), col('incomplete', 'integer'), col('overtime', 'quantity', { total: true })],
    query: (f, ctx) => monthlyRows(ex(), f, ctx) }),
  defineReport({ ...base('manual_vs_device', 'manualVsDevice'), filters: z.object({ ...range, groupBy: z.enum(['employee', 'supervisor', 'period']).catch('employee').default('employee') }),
    columns: [col('group', 'text'), col('device', 'integer', { total: true }), col('manual', 'integer', { total: true }), col('sheet', 'integer', { total: true }), col('correction', 'integer', { total: true }), col('total', 'integer', { total: true }), col('typedPercent', 'quantity'), col('unusual', 'boolean')],
    query: (f, ctx) => manualVsDeviceRows(ex(), f, ctx) }),
  defineReport({ ...base('exceptions', 'exceptions'), filters: z.object(range),
    columns: [col('date', 'date'), ...person, col('late', 'boolean'), col('early', 'boolean'), col('overtime', 'quantity', { total: true }), col('verified', 'boolean')],
    query: (f, ctx) => exceptionRows(ex(), f, ctx) }),
  defineReport({ ...base('missing', 'missing'), filters: z.object(range),
    columns: [col('date', 'date'), ...person, col('department', 'text'), col('firstIn', 'datetime'), col('lastOut', 'datetime'), col('missingIn', 'boolean'), col('missingOut', 'boolean')],
    query: (f, ctx) => missingRows(ex(), f, ctx) }),
  defineReport({ ...base('backlog', 'backlog'), filters: z.object(range),
    columns: [col('at', 'datetime'), ...person, col('source', 'text'), col('enteredBy', 'text'), col('note', 'text'), col('waiting', 'integer')],
    query: (f, ctx) => backlogRows(ex(), f, ctx) }),
  defineReport({ ...base('register', 'register', 'hr.employees.view'), filters: z.object({ search, status: optional(z.enum(['active', 'inactive', 'terminated'])) }),
    columns: [...person, col('department', 'text'), col('designation', 'text'), col('shift', 'text'), col('status', 'text'), col('joinDate', 'date'), col('phone', 'text'), col('payType', 'text'), col('pin', 'text')],
    query: (f, ctx) => registerRows(ex(), f, ctx) }),
];
export default reports;
