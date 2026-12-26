import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { contentDisposition, safeFileName } from '@/modules/print/lib/filename';
import { printLocaleSchema } from '@/modules/print/lib/schemas';
import { auditOutput } from '@/modules/payroll/server/export-audit';
import { accountingCsv } from '@/modules/payroll/server/journal';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = apiRoute(
  { permission: 'payroll.export', query: z.object({ runId: z.uuid(), locale: printLocaleSchema.optional() }), withTx: true },
  async (c) => {
    const locale = c.query.locale ?? c.user.locale;
    const out = await accountingCsv(c.tx, c.query.runId, locale);
    await auditOutput(c.tx, c, 'payroll.export.accounting', { type: 'payroll_run', id: out.run.id }, { run: out.run.number, locale, lines: out.count });
    return new Response(out.csv, { headers: {
      'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': contentDisposition(safeFileName(`payroll-journal-${out.run.number}.csv`), 'attachment'),
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    } });
  },
);
