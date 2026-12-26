import ExcelJS from 'exceljs';
import { PassThrough, type Readable } from 'node:stream';
import { dec } from '@/lib/decimal';
import { formatDateTime } from '@/lib/format';
import type { ReportColumn } from '@/lib/registry-types';
import { pdfT } from '@/modules/print/pdf/translate';
import { isNumeric } from './define';
import type { ExportInput } from './types';
import { calendarDate, createTotals, isEmpty, plainValue, totalLabelKey, wallClock, type ValueContext } from './values';

const FORMATS: Partial<Record<ReportColumn['type'], string>> = {
  integer: '#,##0', quantity: '#,##0.000', money: '#,##0.00', date: 'yyyy-mm-dd', datetime: 'yyyy-mm-dd hh:mm',
};
/** Excel's row limit, less the header and totals rows. */
const MAX_ROWS = 1_048_570;

export const sheetName = (name: string) => name.replace(/[[\]:*?/\\]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'Sheet1';

/** Excel keeps 15 significant digits, so longer numbers stay text rather than being rounded. */
function numberCell(value: unknown): number | string {
  const exact = dec(String(value));
  return exact.sd() > 15 ? exact.toFixed() : exact.toNumber();
}

function cellValue(value: unknown, column: ReportColumn, ctx: ValueContext) {
  if (isEmpty(value)) return null;
  if (isNumeric(column.type)) return numberCell(value);
  if (column.type === 'date') return calendarDate(value, ctx.timeZone);
  if (column.type === 'datetime') return wallClock(value, ctx.timeZone);
  return plainValue(value, column, ctx); // Strings are never read as formulas in .xlsx.
}

async function write(input: ExportInput, output: PassThrough) {
  const { title, columns, rows, locale, timeZone, filters = [], generatedAt = new Date() } = input;
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: output, useStyles: true, useSharedStrings: false });
  const name = sheetName(title);
  const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  const titles = columns.map((c) => c.title ?? pdfT(locale, c.titleKey));
  sheet.columns = columns.map((column, i) => ({
    key: column.key,
    width: column.width ?? Math.min(48, Math.max(column.type === 'datetime' ? 18 : 12, titles[i]!.length + 4, column.type === 'text' ? 24 : 0)),
  }));

  const header = sheet.addRow(titles);
  header.font = { bold: true };
  header.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE4E7EC' } };
    cell.border = { bottom: { style: 'thin' } };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
  header.commit();

  const addRow = (values: (string | number | Date | null)[], bold = false) => {
    const row = sheet.addRow(values);
    columns.forEach((column, i) => {
      const cell = row.getCell(i + 1);
      const format = FORMATS[column.type];
      if (format) cell.numFmt = format;
      if (column.align) cell.alignment = { horizontal: column.align };
      if (bold) cell.font = { bold: true };
    });
    row.commit();
  };

  const totals = createTotals(columns);
  let count = 0;
  for await (const row of rows) {
    if (++count > MAX_ROWS) throw new RangeError('too_many_rows');
    totals.add(row);
    addRow(columns.map((column) => cellValue(row[column.key], column, { locale, timeZone })));
  }
  // The filter covers the data only: a blank row keeps the totals out of sorting.
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: count + 1, column: columns.length } };
  if (totals.any) {
    sheet.addRow([]).commit();
    const sums = totals.values();
    const labelKey = totalLabelKey(columns);
    addRow(columns.map((c) => (c.total ? numberCell(sums[c.key]) : c.key === labelKey ? pdfT(locale, 'reports.total') : null)), true);
  }
  sheet.commit();

  const meta = workbook.addWorksheet(sheetName(pdfT(locale, 'reports.meta.sheet')) === name ? 'info' : sheetName(pdfT(locale, 'reports.meta.sheet')));
  meta.columns = [{ width: 30 }, { width: 60 }];
  const line = (label: string, value: string | number) => {
    const row = meta.addRow([label, value]);
    row.getCell(1).font = { bold: true };
    row.getCell(2).alignment = { horizontal: 'left', wrapText: true };
    row.commit();
  };
  line(pdfT(locale, 'reports.meta.report'), title);
  line(pdfT(locale, 'reports.meta.generatedAt'), formatDateTime(generatedAt, { locale, timeZone }));
  line(pdfT(locale, 'reports.meta.rows'), count);
  line(pdfT(locale, 'reports.meta.filters'), filters.length ? '' : pdfT(locale, 'reports.meta.none'));
  for (const filter of filters) line(filter.label, filter.value);
  meta.commit();
  await workbook.commit();
}

/** Streams an .xlsx file row by row. A failure destroys the returned stream. */
export function exportXlsx(input: ExportInput): Readable {
  const output = new PassThrough();
  write(input, output).catch((error: Error) => output.destroy(error));
  return output;
}
