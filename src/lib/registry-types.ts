import type { z } from 'zod';
import type { Locale } from '@/modules/print/lib/types';

export type ColumnType = 'text' | 'integer' | 'quantity' | 'money' | 'date' | 'datetime' | 'boolean';
export interface ReportColumn {
  key: string;
  /** Full message key, e.g. 'inventory.stockReport.item'. */
  titleKey: string;
  type: ColumnType;
  align?: 'left' | 'center' | 'right';
  /** Sum this column into the totals row. Numeric types only. */
  total?: boolean;
  /** Approximate width in characters. Estimated when omitted. */
  width?: number;
}
export type ReportRow = Record<string, unknown>;
export interface ReportContext { locale: Locale; timeZone: string; userId: string | null }
export interface ReportDef<F = unknown> {
  id: string;
  titleKey: string;
  permission: string;
  /** Module key the report is listed under. */
  group: string;
  filters: z.ZodType<F>;
  columns: ReportColumn[];
  query(filters: F, ctx: ReportContext): AsyncIterable<ReportRow>;
}
