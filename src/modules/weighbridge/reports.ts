import { z } from 'zod';
import { defineReport } from '@/modules/reports/define';
import type { ReportColumn, ReportContext, ReportDef, ReportRow } from '@/lib/registry-types';
import { localizedName } from '@/modules/masterdata/lib/names';
import { pdfT } from '@/modules/print/pdf/translate';
import { STATUSES, TRANSACTION_TYPES } from './lib/constants';
import { EXCEPTION_KINDS, PERIODS } from './lib/report-logic';
import { exceptionRows, rateRows, recordRows, statementRows, summaryRows } from './server/report-queries';
import { listTransactions, type TransactionFilters } from './server/transactions';

const col = (key: string, type: ReportColumn['type'], extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, titleKey: `wb_history.col.${key}`, type, ...extra });
const optional = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** A master data or user ID that the filter bar offers by name. */
const lookup = (name: 'party' | 'material' | 'operator') => optional(z.uuid().meta({ lookup: name }));
const filters = z.object({ from: optional(day), to: optional(day), type: optional(z.enum(TRANSACTION_TYPES)), status: optional(z.enum(STATUSES)) });

async function* register(f: z.output<typeof filters>, ctx: ReportContext): AsyncGenerator<ReportRow> {
  for (let offset = 0; ; offset += 200) {
    const { rows } = await listTransactions({ ...f, status: f.status ?? 'closed' }, { limit: 200, offset, sort: 'opened_at', direction: 'asc', timeZone: ctx.timeZone });
    for (const r of rows) {
      yield {
        reportNo: r.reportNo, openedAt: r.openedAt, closedAt: r.closedAt, type: pdfT(ctx.locale, `weighbridge.type.${r.type}`),
        party: localizedName({ names: r.partyNames }, ctx.locale), item: localizedName({ names: r.itemNames }, ctx.locale), plate: r.plate, net: r.netKg,
      };
    }
    if (rows.length < 200) return;
  }
}

export const weighbridgeRegister = defineReport({
  id: 'weighbridge.register', titleKey: 'wb_history.report.title', permission: 'weighbridge.reports', group: 'weighbridge', filters,
  columns: [col('reportNo', 'text'), col('openedAt', 'datetime'), col('closedAt', 'datetime'), col('type', 'text'), col('party', 'text'), col('item', 'text'), col('plate', 'text'), col('net', 'quantity', { total: true })],
  query: register,
});

const who = { from: optional(day), to: optional(day), type: optional(z.enum(TRANSACTION_TYPES)), party: lookup('party'), material: lookup('material'), operator: lookup('operator') };
const toQuery = (f: { from?: string; to?: string; type?: 'buy' | 'sell'; party?: string; material?: string; operator?: string }): TransactionFilters =>
  ({ from: f.from, to: f.to, type: f.type, partyId: f.party, itemId: f.material, operatorId: f.operator });
const base = (id: string) => ({ id: `weighbridge.${id}`, titleKey: `wb_history.report.${id}`, permission: 'weighbridge.reports', group: 'weighbridge' });

/** One column set per weighing, so a visit is one row. */
const weighing = (kind: 'arrival' | 'departure'): ReportColumn[] => [
  col(`${kind}At`, 'datetime'), col(`${kind}Kg`, 'quantity'), col(`${kind}Source`, 'text'), col(`${kind}Reading`, 'text'), col(`${kind}Confidence`, 'text'),
  col(`${kind}Check`, 'text'), col(`${kind}Operator`, 'text'), col(`${kind}VerifiedBy`, 'text'), col(`${kind}PlateFront`, 'text'), col(`${kind}PlateRear`, 'text'), col(`${kind}ManualReason`, 'text'),
];

/** The archive export: the same filters as the archive screen, every stored field. Too wide for paper, so no PDF. */
export const weighbridgeRecords = defineReport({
  ...base('records'),
  formats: ['xlsx', 'csv'],
  filters: z.object({ q: optional(z.string().trim().max(100)), ...who, status: optional(z.enum(STATUSES)), corrections: optional(z.boolean()) }),
  columns: [
    ...['reportNo', 'status', 'type'].map((k) => col(k, 'text')), col('openedAt', 'datetime'), col('closedAt', 'datetime'),
    ...['partyCode', 'party', 'itemCode', 'item', 'plateFront', 'plateRear', 'vehicleType', 'driver', 'driverPhone', 'reference', 'notes', 'station', 'openedBy', 'closedBy'].map((k) => col(k, 'text')),
    ...weighing('arrival'), ...weighing('departure'),
    col('gross', 'quantity'), col('tare', 'quantity'), col('net', 'quantity'),
    ...['flags', 'accepted', 'corrections', 'missingPictures', 'pictureHashes', 'batches', 'stock'].map((k) => col(k, 'text')),
    col('cancelledAt', 'datetime'), col('cancelledBy', 'text'), col('cancelReason', 'text'), col('issued', 'integer'), col('id', 'text'),
  ],
  query: (f, ctx) => recordRows({ ...toQuery(f), q: f.q, status: f.status ?? 'closed', corrections: f.corrections }, ctx),
});

export const weighbridgeSummary = defineReport({
  ...base('summary'),
  filters: z.object({ period: optional(z.enum(PERIODS)), ...who }),
  columns: [col('period', 'text'), col('item', 'text'), col('party', 'text'), col('vehicles', 'integer', { total: true }), col('bought', 'quantity', { total: true }), col('sold', 'quantity', { total: true })],
  query: (f, ctx) => summaryRows(toQuery(f), f.period ?? 'day', ctx),
});

export const weighbridgeRates = defineReport({
  ...base('rates'),
  filters: z.object({ period: optional(z.enum(PERIODS)), ...who }),
  columns: [
    col('period', 'text'), col('vehicles', 'integer', { total: true }), col('weighings', 'integer', { total: true }), col('read', 'integer', { total: true }),
    col('corrected', 'integer', { total: true }), col('correctedRate', 'quantity', { decimals: 1 }), col('manual', 'integer', { total: true }), col('manualRate', 'quantity', { decimals: 1 }),
    col('pictures', 'integer', { total: true }), col('missing', 'integer', { total: true }), col('missingRate', 'quantity', { decimals: 1 }),
  ],
  query: (f, ctx) => rateRows(toQuery(f), f.period ?? 'day', ctx),
});

export const weighbridgeStatement = defineReport({
  ...base('statement'),
  required: ['party'],
  filters: z.object({ party: who.party, from: who.from, to: who.to, type: who.type, material: who.material }),
  columns: [
    col('closedAt', 'datetime'), col('reportNo', 'text'), col('party', 'text'), col('type', 'text'), col('item', 'text'), col('plate', 'text'), col('reference', 'text'),
    col('gross', 'quantity'), col('tare', 'quantity'), col('bought', 'quantity', { total: true, titleKey: 'wb_history.col.boughtKg' }), col('sold', 'quantity', { total: true, titleKey: 'wb_history.col.soldKg' }),
  ],
  query: (f, ctx) => statementRows(toQuery(f), ctx),
});

export const weighbridgeExceptions = defineReport({
  ...base('exceptions'),
  filters: z.object({ ...who, exception: optional(z.enum(EXCEPTION_KINDS)) }),
  columns: [col('at', 'datetime'), col('reportNo', 'text'), col('type', 'text'), col('party', 'text'), col('plate', 'text'), col('exception', 'text'), col('detail', 'text'), col('state', 'text'), col('by', 'text'), col('reason', 'text')],
  query: (f, ctx) => exceptionRows(toQuery(f), f.exception, ctx),
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const reports: ReportDef<any>[] = [weighbridgeRegister, weighbridgeRecords, weighbridgeSummary, weighbridgeRates, weighbridgeStatement, weighbridgeExceptions];
export default reports;
