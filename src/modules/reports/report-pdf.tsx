import type { ReportContext, ReportDef, ReportRow } from '@/lib/registry-types';
import type { PrintOptions } from '@/modules/print/lib/types';
import { renderPdf } from '@/modules/print/server/render';
import { ReportDocument } from './ReportDocument';
import { createTotals } from './values';

/** react-pdf slows sharply on long tables (about 8 s for 500 rows, 19 s for 1000); larger sets belong in Excel. */
export const MAX_PDF_ROWS = 500;

export async function renderReportPdf<F>(report: ReportDef<F>, { filters, filterSummary = [], ctx, options = {} }: {
  /** Raw input; validated here against the report's schema. */
  filters: unknown;
  filterSummary?: { label: string; value: string }[];
  ctx: ReportContext;
  options?: Omit<PrintOptions, 'locale' | 'timeZone'>;
}) {
  const rows: ReportRow[] = [];
  const totals = createTotals(report.columns);
  let count = 0;
  // Totals cover every row, including any not printed.
  for await (const row of report.query(report.filters.parse(filters), ctx)) {
    totals.add(row);
    if (count++ < MAX_PDF_ROWS) rows.push(row);
  }
  return renderPdf(
    <ReportDocument
      titleKey={report.titleKey}
      columns={report.columns}
      rows={rows}
      filters={filterSummary}
      totals={totals.any ? totals.values() : null}
      shownLimit={count > MAX_PDF_ROWS ? MAX_PDF_ROWS : null}
    />,
    { ...options, locale: ctx.locale, timeZone: ctx.timeZone },
  );
}
