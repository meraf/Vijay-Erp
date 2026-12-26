import type { ReportColumn, ReportRow } from '@/lib/registry-types';
import { useRender, useT } from '@/modules/print/pdf/context';
import { PdfDocument } from '@/modules/print/pdf/PdfDocument';
import { PdfKeyValueGrid } from '@/modules/print/pdf/PdfKeyValueGrid';
import { PdfPage } from '@/modules/print/pdf/PdfPage';
import { PdfTable } from '@/modules/print/pdf/PdfTable';
import { PdfTitle } from '@/modules/print/pdf/PdfTitle';
import { ScriptText } from '@/modules/print/pdf/ScriptText';
import { isNumeric } from './define';
import { displayValue, totalLabelKey } from './values';

export interface ReportDocumentProps {
  titleKey: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  filters: { label: string; value: string }[];
  totals: Record<string, string> | null;
  /** Set when rows were left out. */
  shownLimit: number | null;
}

export function ReportDocument({ titleKey, columns, rows, filters, totals, shownLimit }: ReportDocumentProps) {
  const t = useT();
  const { locale, timeZone } = useRender();
  const format = (row: ReportRow) =>
    Object.fromEntries(columns.map((c) => [c.key, displayValue(row[c.key], c, { locale, timeZone })]));
  const labelKey = totalLabelKey(columns);
  const totalRow = totals
    ? Object.fromEntries(columns.map((c) => [c.key, c.total ? displayValue(totals[c.key], c, { locale, timeZone }) : c.key === labelKey ? t('reports.total') : '']))
    : undefined;
  return (
    <PdfDocument title={t(titleKey)}>
      <PdfPage orientation={columns.length > 6 ? 'landscape' : 'portrait'}>
        <PdfTitle title={t(titleKey)} />
        {filters.length ? <PdfKeyValueGrid columns={3} items={filters} /> : null}
        <PdfTable
          columns={columns.map((c) => ({ key: c.key, header: c.title ?? t(c.titleKey), align: c.align ?? (isNumeric(c.type) ? 'right' : 'left'), weight: c.width }))}
          rows={rows.map(format)}
          totals={totalRow}
        />
        {shownLimit ? <ScriptText>{t('reports.truncated', { count: shownLimit })}</ScriptText> : null}
      </PdfPage>
    </PdfDocument>
  );
}
