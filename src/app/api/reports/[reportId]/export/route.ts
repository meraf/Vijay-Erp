import { Readable } from 'node:stream';
import { z } from 'zod';
import { AppError } from '@/lib/api/errors';
import { apiRoute } from '@/lib/api/route';
import { getReportPrintOptions } from '@/modules/company/server/print-options';
import { writeAudit } from '@/modules/audit/server';
import { printQuerySchema } from '@/modules/print/lib/schemas';
import { safeFileName } from '@/modules/print/lib/filename';
import { pdfResponse } from '@/modules/print/server/response';
import { pdfT } from '@/modules/print/pdf/translate';
import { exportCsv, exportXlsx, renderReportPdf } from '@/modules/reports';
import { filtersFromParams } from '@/modules/reports/lib/query';
import { describeFilters, lookupNames, reportContext } from '@/modules/reports/server/context';
import { missingFilters, parseFilters, reportFields, reportFormats, requireReport } from '@/modules/reports/server/run';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const query = printQuerySchema.extend({ format: z.enum(['xlsx', 'csv', 'pdf']) });
const TYPES = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
} as const;

/**
 * GET /api/reports/<id>/export?format=xlsx|csv|pdf&<filters>[&locale&copies&paper&disposition]. Needs the report's own
 * permission; every export writes one audit row. PDF stops at 500 rows (the file says so; Excel and CSV are complete).
 */
export const GET = apiRoute(
  { params: z.object({ reportId: z.string().max(100) }), query, withTx: true, rateLimit: { limit: 30, windowSeconds: 300, per: 'user', name: 'reports.export' } },
  async (c) => {
    const report = requireReport(c.params.reportId, c.actor.can);
    if (report.exportPermission && !c.actor.can(report.exportPermission)) throw new AppError('forbidden', { permission: report.exportPermission }, 403);
    const fields = reportFields(report);
    const search = new URL(c.request.url).searchParams;
    const raw = filtersFromParams(fields, (k) => search.get(k));
    const filters = parseFilters(report, raw);
    if (!reportFormats(report).includes(c.query.format)) throw new AppError('validation_failed', { fields: ['format'] }, 400);
    const missing = missingFilters(report, filters as Record<string, unknown>);
    if (missing.length) throw new AppError('validation_failed', { fields: missing }, 400);
    const ctx = await reportContext(c.user, c.query.locale);
    const filterSummary = describeFilters(fields, raw, ctx.locale, await lookupNames(fields, raw, ctx.locale));
    // Writing the audit row takes a lock every other write waits for, so it comes after anything slow.
    const record = () => writeAudit(c.tx, {
      action: 'report.export', entityType: 'report', entityId: report.id,
      summary: { format: c.query.format, filters: raw, locale: ctx.locale },
      actor: { userId: c.user.id, label: c.user.fullName }, at: c.now, ip: c.ip === 'unknown' ? null : c.ip,
    });
    const stamp = c.now.toISOString().slice(0, 10).replaceAll('-', '');
    const base = safeFileName(`${report.id}-${stamp}`);
    if (c.query.format === 'pdf') {
      const options = await getReportPrintOptions(ctx.locale);
      const pdf = await renderReportPdf(report, { filters: raw, filterSummary, ctx, options: { ...options, copies: c.query.copies ?? options.copies, paper: c.query.paper ?? options.paper } });
      await record();
      return pdfResponse(pdf, { fileName: base, disposition: c.query.disposition === 'inline' ? 'inline' : 'attachment' });
    }
    await record();
    const input = { title: pdfT(ctx.locale, report.titleKey), columns: report.columns, rows: report.query(filters, ctx), locale: ctx.locale, timeZone: ctx.timeZone, filters: filterSummary, generatedAt: c.now };
    const stream = c.query.format === 'xlsx' ? exportXlsx(input) : exportCsv(input);
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
      headers: {
        'Content-Type': TYPES[c.query.format],
        'Content-Disposition': `attachment; filename="${base}.${c.query.format}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  },
);
