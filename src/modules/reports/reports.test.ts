import ExcelJS from 'exceljs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { buffer } from 'node:stream/consumers';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { ReportColumn, ReportRow } from '@/lib/registry-types';
import { defineReport, exportCsv, exportXlsx, MAX_PDF_ROWS, renderReportPdf } from '.';

const columns: ReportColumn[] = [
  { key: 'item', titleKey: 'pdf.selftest.item', type: 'text' },
  { key: 'qty', titleKey: 'pdf.selftest.quantity', type: 'quantity', total: true },
  { key: 'at', titleKey: 'pdf.date', type: 'datetime' },
  { key: 'day', titleKey: 'reports.meta.data', type: 'date' },
  { key: 'ok', titleKey: 'pdf.selftest.status', type: 'boolean' },
];
const rows: ReportRow[] = [
  { item: '=1+1', qty: '0.100', at: '2026-03-01T22:30:00Z', day: '2026-03-01', ok: true },
  { item: 'सरिया, "A"', qty: '0.200', at: null, day: null, ok: false },
  { item: 'ብረት', qty: '-5.000', at: null, day: null, ok: false },
];
const base = { title: 'Stock: A/B', columns, rows, timeZone: 'Africa/Addis_Ababa' };

describe('report definitions', () => {
  it('rejects duplicate keys and totals on text', () => {
    const make = (extra: ReportColumn) => () => defineReport({
      id: 'x', titleKey: 't', permission: 'reports.view', group: 'g', filters: z.object({}), columns: [columns[0]!, extra], async *query() {},
    });
    expect(make(columns[0]!)).toThrow('duplicate_report_column');
    expect(make({ key: 'z', titleKey: 't', type: 'text', total: true })).toThrow('total_needs_numeric_column');
  });
});

describe('exports', () => {
  it('writes a workbook with localized headers, formats, totals and report details', async () => {
    const file = await buffer(exportXlsx({ ...base, locale: 'hi', filters: [{ label: 'From', value: '2026-03-01' }] }));
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(file as unknown as ArrayBuffer);
    const [sheet, meta] = workbook.worksheets;
    expect(sheet!.name).toBe('Stock  A B');
    expect(sheet!.getCell('A1').value).toBe('वस्तु');
    expect(sheet!.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    expect(sheet!.autoFilter).toBe('A1:E4');
    expect(sheet!.getCell('A2').value).toBe('=1+1'); // a string, not a formula
    expect(sheet!.getCell('B2').value).toBe(0.1);
    expect(sheet!.getCell('B2').numFmt).toBe('#,##0.000');
    expect((sheet!.getCell('C2').value as Date).toISOString()).toBe('2026-03-02T01:30:00.000Z'); // plant time
    expect((sheet!.getCell('D2').value as Date).toISOString()).toBe('2026-03-01T00:00:00.000Z');
    expect([sheet!.getCell('A6').value, sheet!.getCell('B6').value]).toEqual(['कुल', -4.7]);
    expect(meta!.getCell('B1').value).toBe('Stock: A/B');
    expect(meta!.getCell('B3').value).toBe(3);
  });
  it('keeps very long numbers exact', async () => {
    const file = await buffer(exportXlsx({ ...base, rows: [{ qty: '123456789012345.678' }], locale: 'en' }));
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(file as unknown as ArrayBuffer);
    expect(workbook.worksheets[0]!.getCell('B2').value).toBe('123456789012345.678');
  });
  it('writes safe UTF-8 CSV', async () => {
    const raw = await buffer(exportCsv({ ...base, locale: 'en' }));
    expect([...raw.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // byte order mark
    const lines = raw.toString('utf8').split('\r\n');
    expect(lines[1]).toBe("'=1+1,0.1,2026-03-02 01:30,2026-03-01,Yes");
    expect(lines[2]).toBe('"सरिया, ""A""",0.2,,,No');
    expect(lines[3]).toContain(',-5,');
  });
  it('prints a limited number of rows but totals all of them', async () => {
    const report = defineReport({
      id: 'many', titleKey: 'pdf.selftest.tableHeading', permission: 'reports.view', group: 'reports', filters: z.object({}),
      columns: columns.slice(0, 2),
      async *query() {
        for (let i = 0; i <= MAX_PDF_ROWS; i++) yield { item: `r${i}`, qty: '2.000' };
      },
    });
    const pdf = await renderReportPdf(report, { filters: {}, ctx: { locale: 'en', timeZone: 'UTC', userId: null } });
    const document = await getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise;
    const last = (await (await document.getPage(document.numPages)).getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join('');
    expect(last).toContain('1,002.000');
    expect(last.replace(/\s/g, '')).toContain(`first${MAX_PDF_ROWS}rows`);
    expect(last).not.toContain(`r${MAX_PDF_ROWS}`);
  }, 90_000);
});
