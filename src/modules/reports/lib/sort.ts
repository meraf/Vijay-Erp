import { dec } from '@/lib/decimal';
import type { ReportColumn, ReportRow } from '@/lib/registry-types';
import { isNumeric } from '../define';

const empty = (v: unknown) => v === null || v === undefined || v === '';

function compare(a: unknown, b: unknown, column: ReportColumn): number {
  if (isNumeric(column.type)) return dec(String(a)).cmp(dec(String(b)));
  if (column.type === 'boolean') return Number(Boolean(a)) - Number(Boolean(b));
  if (column.type === 'date' || column.type === 'datetime') return new Date(a as string).getTime() - new Date(b as string).getTime();
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

/** Stable sort by one column; empty values go last in both directions. Returns the same array when there is nothing to sort. */
export function sortReportRows(rows: ReportRow[], columns: readonly ReportColumn[], key: string | undefined, dir: 'asc' | 'desc'): ReportRow[] {
  const column = columns.find((c) => c.key === key);
  if (!column) return rows;
  const sign = dir === 'desc' ? -1 : 1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((x, y) => {
      const a = x.row[column.key], b = y.row[column.key];
      if (empty(a) || empty(b)) return empty(a) && empty(b) ? x.index - y.index : empty(a) ? 1 : -1;
      return compare(a, b, column) * sign || x.index - y.index;
    })
    .map((x) => x.row);
}
