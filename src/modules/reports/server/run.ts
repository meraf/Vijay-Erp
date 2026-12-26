/* eslint-disable @typescript-eslint/no-explicit-any -- ReportDef is invariant in its filter type; the registry mixes them */
import { AppError } from '@/lib/api/errors';
import type { ReportContext, ReportDef, ReportRow } from '@/lib/registry-types';
import { reportsEntries } from '@/generated/reports.gen';
import { filterFields } from '../lib/filter-fields';
import { sortReportRows } from '../lib/sort';
import { VIEW_ROW_LIMIT } from '../lib/query';
import { MAX_PDF_ROWS } from '../report-pdf';
import { createTotals, displayValue } from '../values';

export const findReport = (id: string): ReportDef<any> | undefined => reportsEntries.find((r) => r.id === id);

/** The report, or the errors a route answers with: unknown id -> 404, no permission -> 403. */
export function requireReport(id: string, can: (permission: string) => boolean): ReportDef<any> {
  const report = findReport(id);
  if (!report) throw new AppError('not_found', { entity: 'report' }, 404);
  if (!can(report.permission)) throw new AppError('forbidden', { permission: report.permission }, 403);
  return report;
}

export function parseFilters<F>(report: ReportDef<F>, raw: unknown): F {
  const parsed = report.filters.safeParse(raw);
  if (!parsed.success) throw new AppError('validation_failed', { fields: parsed.error.issues.map((i) => i.path.join('.')).filter(Boolean) }, 400);
  return parsed.data;
}

export const reportFields = (report: ReportDef<any>) => filterFields(report.filters);

export const reportFormats = (report: ReportDef<any>) => report.formats ?? (['xlsx', 'csv', 'pdf'] as const);
/** Required filters that have no value yet. */
export const missingFilters = (report: ReportDef<any>, filters: Record<string, unknown>) => (report.required ?? []).filter((key) => filters[key] === undefined);

export interface ReportView {
  columns: { key: string; titleKey: string; type: string; total: boolean }[];
  /** Display text of the requested page, one array per row in column order. */
  cells: string[][];
  total: number;
  page: number;
  pageSize: number;
  totals: string[] | null;
  truncated: boolean;
  limit: number;
  pdfLimit: number;
  pdfTooLong: boolean;
  formats: readonly ('xlsx' | 'csv' | 'pdf')[];
  /** Filter keys to choose before there is anything to show. */
  missing: string[];
}

/** Runs a report for the screen: validates the filters, reads at most VIEW_ROW_LIMIT rows, sorts, pages and totals them. */
export async function runReportView(report: ReportDef<any>, rawFilters: unknown, ctx: ReportContext, view: { page: number; pageSize: number; sort?: string; dir: 'asc' | 'desc' }): Promise<ReportView> {
  const filters = parseFilters(report, rawFilters);
  const all: ReportRow[] = [];
  const totals = createTotals(report.columns);
  let count = 0;
  for await (const row of report.query(filters, ctx)) {
    count++;
    totals.add(row);
    if (all.length < VIEW_ROW_LIMIT) all.push(row);
  }
  const sorted = sortReportRows(all, report.columns, view.sort, view.dir);
  const lastPage = Math.max(1, Math.ceil(sorted.length / view.pageSize));
  const page = Math.min(view.page, lastPage);
  const slice = sorted.slice((page - 1) * view.pageSize, page * view.pageSize);
  const vc = { locale: ctx.locale, timeZone: ctx.timeZone };
  const sums = totals.values();
  return {
    columns: report.columns.map((c) => ({ key: c.key, titleKey: c.titleKey, type: c.type, total: Boolean(c.total) })),
    cells: slice.map((row) => report.columns.map((c) => displayValue(row[c.key], c, vc))),
    total: count,
    page,
    pageSize: view.pageSize,
    totals: totals.any ? report.columns.map((c) => (c.total ? displayValue(sums[c.key], c, vc) : '')) : null,
    truncated: count > VIEW_ROW_LIMIT,
    limit: VIEW_ROW_LIMIT,
    pdfLimit: MAX_PDF_ROWS,
    pdfTooLong: reportFormats(report).includes('pdf') && count > MAX_PDF_ROWS,
    formats: reportFormats(report),
    missing: missingFilters(report, filters as Record<string, unknown>),
  };
}
