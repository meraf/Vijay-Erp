import { z } from 'zod';
import { db } from '@/db/client';
import type { ReportColumn, ReportDef } from '@/lib/registry-types';
import { defineReport } from '@/modules/reports/define';
import type { Executor } from '@/modules/inventory/server/sql';
import { BATCH_STATUSES } from './lib/types';
import { batchRegisterRows, consumptionRows, dailyOutputRows, stockByBatchRows, yieldRows } from './server/report-queries';

const ex = () => db as unknown as Executor;
const col = (key: string, type: ReportColumn['type'], extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, titleKey: `batches.reports.col.${key}`, type, ...extra });
const optional = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const id = z.uuid();

export const dailyOutput = defineReport({
  id: 'batches.daily_output', titleKey: 'batches.reports.dailyOutput.title', permission: 'batches.view', group: 'batches',
  filters: z.object({ from: optional(day), to: optional(day), groupBy: z.enum(['day', 'shift']).catch('day').default('day'), weightUnit: z.enum(['kg', 't']).catch('kg').default('kg'), productItemId: optional(id) }),
  columns: [col('date', 'date'), col('shift', 'text'), col('code', 'text'), col('name', 'text'), col('sizeMm', 'quantity'), col('batches', 'integer'),
    col('weight', 'quantity', { total: true }), col('unit', 'text'), col('pieces', 'integer', { total: true }), col('bundles', 'integer', { total: true })],
  query: (filters, ctx) => dailyOutputRows(ex(), filters, ctx),
});

export const stockByBatch = defineReport({
  id: 'batches.stock_by_batch', titleKey: 'batches.reports.stockByBatch.title', permission: 'batches.view', group: 'batches',
  filters: z.object({ status: optional(z.enum(BATCH_STATUSES)), productItemId: optional(id), onlyInStock: z.boolean().default(true), search: optional(z.string().trim().max(100)) }),
  columns: [col('batchNo', 'text'), col('product', 'text'), col('heat', 'text'), col('status', 'text'), col('unit', 'text'), col('produced', 'quantity'), col('shipped', 'quantity'), col('onHand', 'quantity')],
  query: (filters, ctx) => stockByBatchRows(ex(), filters, ctx),
});

export const batchRegister = defineReport({
  id: 'batches.register', titleKey: 'batches.reports.register.title', permission: 'batches.view', group: 'batches',
  filters: z.object({ from: optional(day), to: optional(day), status: optional(z.enum(BATCH_STATUSES)), productItemId: optional(id), search: optional(z.string().trim().max(100)) }),
  columns: [col('batchNo', 'text'), col('date', 'date'), col('product', 'text'), col('status', 'text'), col('heat', 'text'), col('rolling', 'text'), col('shift', 'text'), col('line', 'text'),
    col('unit', 'text'), col('produced', 'quantity'), col('pieces', 'integer'), col('started', 'datetime'), col('completed', 'datetime'), col('user', 'text')],
  query: (filters, ctx) => batchRegisterRows(ex(), filters, ctx),
});

export const consumptionByBatch = defineReport({
  id: 'batches.consumption', titleKey: 'batches.reports.consumption.title', permission: 'batches.view', group: 'batches',
  filters: z.object({ from: optional(day), to: optional(day), batchId: optional(id), itemId: optional(id), includeReversed: z.boolean().default(false) }),
  columns: [col('batchNo', 'text'), col('date', 'date'), col('item', 'text'), col('lotNo', 'text'), col('supplierLotNo', 'text'), col('supplier', 'text'),
    col('quantity', 'quantity'), col('unit', 'text'), col('kg', 'quantity'), col('source', 'text'), col('reversed', 'boolean')],
  query: (filters, ctx) => consumptionRows(ex(), filters, ctx),
});

export const yieldReport = defineReport({
  id: 'batches.yield', titleKey: 'batches.reports.yield.title', permission: 'batches.view', group: 'batches',
  filters: z.object({ from: optional(day), to: optional(day), status: optional(z.enum(BATCH_STATUSES)), productItemId: optional(id) }),
  columns: [col('batchNo', 'text'), col('date', 'date'), col('product', 'text'), col('status', 'text'), col('consumedKg', 'quantity', { total: true }), col('outputKg', 'quantity', { total: true }),
    col('lossKg', 'quantity'), col('yieldPercent', 'quantity'), col('unconverted', 'integer')],
  query: (filters, ctx) => yieldRows(ex(), filters, ctx),
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const reports: ReportDef<any>[] = [dailyOutput, stockByBatch, batchRegister, consumptionByBatch, yieldReport];
export default reports;
