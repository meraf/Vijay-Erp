import type { ReportColumn, ReportRow } from '@/lib/registry-types';
import type { Locale } from '@/modules/print/lib/types';

export interface ExportInput {
  /** Already translated. */
  title: string;
  columns: ReportColumn[];
  rows: Iterable<ReportRow> | AsyncIterable<ReportRow>;
  locale: Locale;
  timeZone: string;
  /** Translated description of the filters used. */
  filters?: { label: string; value: string }[];
  generatedAt?: Date;
}
