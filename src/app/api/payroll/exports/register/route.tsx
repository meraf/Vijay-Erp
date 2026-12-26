import { Readable } from 'node:stream';
import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { getReportPrintOptions } from '@/modules/company/server/print-options';
import { exportCsv, exportXlsx } from '@/modules/reports';
import { createTotals } from '@/modules/reports/values';
import { ReportDocument } from '@/modules/reports/ReportDocument';
import { printQuerySchema } from '@/modules/print/lib/schemas';
import { safeFileName } from '@/modules/print/lib/filename';
import { pdfT } from '@/modules/print/pdf/translate';
import { renderPdf } from '@/modules/print/server/render';
import { pdfResponse } from '@/modules/print/server/response';
import { reportContext } from '@/modules/reports/server/context';
import { auditOutput } from '@/modules/payroll/server/export-audit';
import { registerTable } from '@/modules/payroll/server/register';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const query = printQuerySchema.extend({ runId: z.uuid(), format: z.enum(['xlsx', 'csv', 'pdf']) });
const TYPES = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv; charset=utf-8' } as const;
const TITLE = 'payroll.reports.register';

export const GET = apiRoute(
  { permission: 'payroll.export', query, withTx: true, rateLimit: { limit: 30, windowSeconds: 300, per: 'user', name: 'payroll.export' } },
  async (c) => {
    const ctx = await reportContext(c.user, c.query.locale, c.tx);
    const table = await registerTable(c.tx, c.query.runId, ctx.locale);
    const name = safeFileName(`payroll-register-${table.run.number}`);
    const record = () => auditOutput(c.tx, c, 'payroll.export.register', { type: 'payroll_run', id: table.run.id },
      { run: table.run.number, format: c.query.format, locale: ctx.locale, rows: table.rows.length });
    if (c.query.format === 'pdf') {
      const options = await getReportPrintOptions(ctx.locale, c.tx);
      const totals = createTotals(table.columns);
      table.rows.forEach((row) => totals.add(row));
      const pdf = await renderPdf(
        <ReportDocument titleKey={TITLE} columns={table.columns} rows={table.rows} filters={table.filters} totals={totals.values()} shownLimit={null} />,
        { ...options, locale: ctx.locale, timeZone: ctx.timeZone, ...(c.query.copies ? { copies: c.query.copies } : {}), ...(c.query.paper ? { paper: c.query.paper } : {}) },
      );
      await record();
      return pdfResponse(pdf, { fileName: name, disposition: c.query.disposition === 'inline' ? 'inline' : 'attachment' });
    }
    const input = { title: pdfT(ctx.locale, TITLE), columns: table.columns, rows: table.rows, locale: ctx.locale, timeZone: ctx.timeZone, filters: table.filters, generatedAt: c.now };
    const stream = c.query.format === 'xlsx' ? exportXlsx(input) : exportCsv(input);
    await record();
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
      headers: {
        'Content-Type': TYPES[c.query.format], 'Content-Disposition': `attachment; filename="${name}.${c.query.format}"`,
        'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
      },
    });
  },
);
