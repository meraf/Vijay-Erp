import type { ColumnType, ReportDef } from '@/lib/registry-types';

export const isNumeric = (type: ColumnType) => type === 'integer' || type === 'quantity' || type === 'money';

/** Validates a report definition when its module loads, not when a user runs it. */
export function defineReport<F>(report: ReportDef<F>): ReportDef<F> {
  const fail = (reason: string) => new Error(`${reason}: ${report.id}`);
  if (!/^[a-z][a-z0-9]*([._-][a-z0-9]+)*$/i.test(report.id)) throw fail('invalid_report_id');
  if (!report.columns.length) throw fail('report_without_columns');
  if (new Set(report.columns.map((c) => c.key)).size !== report.columns.length) throw fail('duplicate_report_column');
  if (report.columns.some((c) => c.total && !isNumeric(c.type))) throw fail('total_needs_numeric_column');
  return report;
}
