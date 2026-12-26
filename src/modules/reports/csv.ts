import { Readable } from 'node:stream';
import { pdfT } from '@/modules/print/pdf/translate';
import { isNumeric } from './define';
import type { ExportInput } from './types';
import { plainValue } from './values';

/** Spreadsheets run cells that start like a formula; a leading quote stops that. */
export const guardFormula = (text: string) => (/^[=+\-@\t\r]/.test(text) ? `'${text}` : text);
export const csvField = (text: string) => (/[",\r\n]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);

async function* lines({ columns, rows, locale, timeZone }: ExportInput) {
  // The byte order mark makes Excel read Devanagari and Ethiopic as UTF-8.
  yield `\uFEFF${columns.map((c) => csvField(guardFormula(c.title ?? pdfT(locale, c.titleKey)))).join(',')}\r\n`;
  for await (const row of rows) {
    yield `${columns.map((column) => {
      const text = plainValue(row[column.key], column, { locale, timeZone });
      // Negative numbers must stay numbers.
      return csvField(isNumeric(column.type) ? text : guardFormula(text));
    }).join(',')}\r\n`;
  }
}

export const exportCsv = (input: ExportInput): Readable => Readable.from(lines(input), { objectMode: false });
