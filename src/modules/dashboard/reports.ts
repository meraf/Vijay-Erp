import { z } from 'zod';
import { db } from '@/db/client';
import { dec } from '@/lib/decimal';
import type { ReportColumn, ReportContext, ReportDef, ReportRow } from '@/lib/registry-types';
import { defineReport } from '@/modules/reports/define';
import type { Executor } from '@/modules/inventory/server/sql';
import { insightDays, insightRange } from './server/insights';

const optional = <T extends z.ZodType>(s: T) => s.optional().catch(undefined);
const filters = z.object({ from: optional(z.string()), to: optional(z.string()), shift: optional(z.uuid()) });
const col = (key: string, type: ReportColumn['type'], total = true): ReportColumn => ({ key, titleKey: `dashboard.insights.${key}`, type, total });

async function* query(f: z.output<typeof filters>, ctx: ReportContext): AsyncGenerator<ReportRow> {
  const range = insightRange(f.from, f.to, ctx.timeZone);
  const tonnes = (kg: string) => dec(kg).div('1000').toFixed(3);
  for (const row of await insightDays(db as unknown as Executor, { ...range, shift: f.shift }, ctx.timeZone)) yield { ...row, received: tonnes(row.received), dispatched: tonnes(row.dispatched), produced: tonnes(row.produced) };
}

export const reports: ReportDef<any>[] = [defineReport({ // eslint-disable-line @typescript-eslint/no-explicit-any
  id: 'dashboard.management', titleKey: 'dashboard.insights.summary', permission: 'weighbridge.reports', group: 'weighbridge', filters,
  columns: [col('date', 'date', false), col('received', 'quantity'), col('dispatched', 'quantity'), col('produced', 'quantity'), col('pieces', 'integer'), col('visits', 'integer'), col('manual', 'integer'), col('certificates', 'integer')],
  query,
})];
export default reports;
