import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { filtersFromParams, viewQuerySchema } from '@/modules/reports/lib/query';
import { reportContext } from '@/modules/reports/server/context';
import { reportFields, requireReport, runReportView } from '@/modules/reports/server/run';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * GET /api/reports/<id>?<filters>&page&pageSize&sort&dir. Needs the report's own permission (checked here, not only by the
 * page). Answers the filter fields, the page of display text, totals and the row limits.
 */
export const GET = apiRoute({ params: z.object({ reportId: z.string().max(100) }), query: viewQuerySchema }, async (c) => {
  const report = requireReport(c.params.reportId, c.actor.can);
  const fields = reportFields(report);
  const search = new URL(c.request.url).searchParams;
  const ctx = await reportContext(c.user);
  const view = await runReportView(report, filtersFromParams(fields, (k) => search.get(k)), ctx, c.query);
  return { report: { id: report.id, titleKey: report.titleKey, group: report.group }, fields, view };
});
