import { z } from 'zod';
import { db } from '@/db/client';
import type { ReportColumn, ReportDef } from '@/lib/registry-types';
import { defineReport } from '@/modules/reports/define';
import { ITEM_TYPES, MOVEMENT_KINDS } from './lib/types';
import { countVarianceRows, currentStockRows, lotRows, lowStockRows, movementRows } from './server/report-queries';
import type { Executor } from './server/sql';

const ex = () => db as unknown as Executor;
const col = (key: string, type: ReportColumn['type'], extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, titleKey: `inventory.reports.col.${key}`, type, ...extra });
const optional = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const id = z.uuid();

export const currentStock = defineReport({
  id: 'inventory.current_stock', titleKey: 'inventory.reports.currentStock.title', permission: 'inventory.view', group: 'inventory',
  filters: z.object({ type: optional(z.enum(ITEM_TYPES)), lowOnly: z.boolean().default(false), search: optional(z.string().trim().max(100)) }),
  columns: [col('code', 'text'), col('name', 'text'), col('type', 'text'), col('unit', 'text'), col('onHand', 'quantity'), col('minStock', 'quantity'), col('status', 'text')],
  query: (filters, ctx) => currentStockRows(ex(), filters, ctx),
});

export const movementHistory = defineReport({
  id: 'inventory.movement_history', titleKey: 'inventory.reports.movementHistory.title', permission: 'inventory.view', group: 'inventory',
  filters: z.object({ from: optional(day), to: optional(day), itemId: optional(id), kind: optional(z.enum(MOVEMENT_KINDS)), partyId: optional(id) }),
  columns: [col('number', 'text'), col('occurredAt', 'datetime'), col('itemCode', 'text', { titleKey: 'inventory.reports.col.code' }), col('itemName', 'text', { titleKey: 'inventory.reports.col.name' }),
    col('kind', 'text'), col('quantity', 'quantity'), col('unit', 'text'), col('party', 'text'), col('lotNo', 'text'), col('supplierLotNo', 'text'), col('reason', 'text'), col('notes', 'text'), col('user', 'text')],
  query: (filters, ctx) => movementRows(ex(), filters, ctx),
});

export const lotRegister = defineReport({
  id: 'inventory.lot_register', titleKey: 'inventory.reports.lotRegister.title', permission: 'inventory.view', group: 'inventory',
  filters: z.object({ itemId: optional(id), onlyOpen: z.boolean().default(true) }),
  columns: [col('lotNo', 'text'), col('itemCode', 'text', { titleKey: 'inventory.reports.col.code' }), col('itemName', 'text', { titleKey: 'inventory.reports.col.name' }), col('receivedAt', 'datetime'),
    col('supplier', 'text'), col('supplierLotNo', 'text'), col('received', 'quantity'), col('remaining', 'quantity'), col('unit', 'text'), col('status', 'text')],
  query: (filters, ctx) => lotRows(ex(), filters, ctx),
});

export const countVariance = defineReport({
  id: 'inventory.count_variance', titleKey: 'inventory.reports.countVariance.title', permission: 'inventory.count', group: 'inventory',
  filters: z.object({ sessionId: optional(id), onlyDifferences: z.boolean().default(false) }),
  columns: [col('session', 'text'), col('itemCode', 'text', { titleKey: 'inventory.reports.col.code' }), col('itemName', 'text', { titleKey: 'inventory.reports.col.name' }), col('unit', 'text'),
    col('snapshot', 'quantity'), col('counted', 'quantity'), col('variance', 'quantity')],
  query: (filters, ctx) => countVarianceRows(ex(), filters, ctx),
});

export const lowStock = defineReport({
  id: 'inventory.low_stock', titleKey: 'inventory.reports.lowStock.title', permission: 'inventory.view', group: 'inventory',
  filters: z.object({ type: optional(z.enum(ITEM_TYPES)), search: optional(z.string().trim().max(100)) }),
  columns: [col('code', 'text'), col('name', 'text'), col('unit', 'text'), col('onHand', 'quantity'), col('minStock', 'quantity'), col('shortfall', 'quantity')],
  query: (filters, ctx) => lowStockRows(ex(), filters, ctx),
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const reports: ReportDef<any>[] = [currentStock, movementHistory, lotRegister, countVariance, lowStock];
export default reports;
