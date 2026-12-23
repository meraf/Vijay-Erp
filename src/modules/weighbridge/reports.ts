import { z } from 'zod';
import { defineReport } from '@/modules/reports/define';
import type { ReportColumn, ReportContext, ReportDef, ReportRow } from '@/lib/registry-types';
import { localizedName } from '@/modules/masterdata/lib/names';
import { pdfT } from '@/modules/print/pdf/translate';
import { STATUSES, TRANSACTION_TYPES } from './lib/constants';
import { listTransactions } from './server/transactions';

const col = (key: string, type: ReportColumn['type'], extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, titleKey: `wb_history.col.${key}`, type, ...extra });
const optional = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const reports: ReportDef<any>[] = [weighbridgeRegister];
export default reports;
