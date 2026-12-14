import { Font } from '@react-pdf/renderer';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { hashChain } from '@/lib/hash';
import { qrDataUrl, qrPngBuffer } from '@/lib/qr';
import { contentDisposition, safeFileName } from './lib/filename';
import { splitRuns } from './lib/script-runs';
import { columnWidths } from './lib/table';
import { PdfDocument, PdfPage, PdfTable, pdfT, registerFonts } from './pdf';
import { pdfResponse } from './server/response';
import { copyLabels, renderPdf } from './server/render';

async function pageTexts(pdf: Buffer) {
  const document = await getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise;
  const texts: string[] = [];
  for (let number = 1; number <= document.numPages; number++) {
    const content = await (await document.getPage(number)).getTextContent();
    texts.push(content.items.map((item) => ('str' in item ? item.str : '')).join('').replace(/\s+/g, ''));
  }
  return texts;
}
const table = (
  <PdfDocument title="t">
    <PdfPage>
      <PdfTable columns={[{ key: 'n', header: 'No.' }]} rows={Array.from({ length: 80 }, (_, i) => ({ n: `row${i}` }))} />
    </PdfPage>
  </PdfDocument>
);

describe('text runs', () => {
  it('splits by script without cutting clusters', () => {
    expect(splitRuns('कुल 12.5 kg ጠቅላላ')).toEqual([
      { script: 'devanagari', text: 'कुल ' }, { script: 'latin', text: '12.5 kg ' }, { script: 'ethiopic', text: 'ጠቅላላ' },
    ]);
    expect(splitRuns('क्\u200dष')).toEqual([{ script: 'devanagari', text: 'क्\u200dष' }]);
    expect(splitRuns('  A')).toEqual([{ script: 'latin', text: '  A' }]);
    expect(splitRuns('')).toEqual([]);
  });
  it('counts characters correctly on reused fonts, so no line loses its end', async () => {
    await registerFonts();
    const font = Font.getFont({ fontFamily: 'NotoSansDevanagari', fontWeight: 400 }).data as unknown as
      { layout(text: string): { glyphs: { codePoints: number[] }[] } };
    for (const text of ['कई पृष्ठों वाली तालिका', 'कोई डेटा नहीं', 'जाँचता है कि इस सर्वर पर', 'कई पृष्ठों वाली तालिका']) {
      expect(font.layout(text).glyphs.reduce((sum, g) => sum + g.codePoints.length, 0), text).toBe(Array.from(text).length);
    }
  });
});

describe('rendering', () => {
  it('numbers one unlabelled copy', async () => {
    const pages = await pageTexts(await renderPdf(table, { locale: 'en' }));
    expect(pages.length).toBeGreaterThan(1);
    expect(pages[0]).toContain(`Page1of${pages.length}`);
    expect(pages.join('')).not.toContain('COPY');
  });
  it('repeats the pages for two copies, each labelled and numbered on its own', async () => {
    const single = await pageTexts(await renderPdf(table, { locale: 'en' }));
    const pages = await pageTexts(await renderPdf(table, { locale: 'en', copies: 2 }));
    expect(pages).toHaveLength(single.length * 2);
    pages.forEach((text, index) => {
      expect(text).toContain(index < single.length ? 'DRIVERCOPY' : 'OFFICECOPY');
      expect(text).toContain(`Page${(index % single.length) + 1}of${single.length}`);
    });
  }, 30_000);
  it('uses the configured copy names and rejects other copy counts', async () => {
    expect(copyLabels(2, 'hi', [{ en: 'GATE' }, { en: 'FILE', hi: 'फ़ाइल प्रति' }])).toEqual(['GATE', 'फ़ाइल प्रति']);
    expect(copyLabels(1, 'en')).toEqual([null]);
    await expect(renderPdf(table, { locale: 'en', copies: 3 as never })).rejects.toThrow('invalid_copies');
  });
  it('translates, falls back to English and reports unknown keys', () => {
    expect(pdfT('en', 'pdf.page', { page: 1, total: 2 })).toBe('Page 1 of 2');
    expect(pdfT('am', 'pdf.signature')).toBe('ፊርማ');
    expect(() => pdfT('en', 'pdf.nothing')).toThrow('missing_message');
    expect(() => pdfT('en', '../etc.passwd')).toThrow('invalid_message_key');
  });
});

describe('files and helpers', () => {
  it('keeps non-Latin file names and removes path characters', () => {
    expect(safeFileName('../../etc/pass\u202ewd')).toBe('etc pass wd');
    expect(safeFileName('')).toBe('document');
    expect(safeFileName(`${'क'.repeat(200)}.pdf`, 20)).toBe(`${'क'.repeat(16)}.pdf`);
    expect(contentDisposition("रिपोर्ट (1)'.pdf", 'attachment')).toBe(
      `attachment; filename="_______ (1)'.pdf"; filename*=UTF-8''${encodeURIComponent('रिपोर्ट')}%20%281%29%27.pdf`);
  });
  it('sends safe PDF headers', async () => {
    const response = pdfResponse(new TextEncoder().encode('%PDF'), { fileName: 'ሪፖርት' });
    expect(response.headers.get('Content-Type')).toBe('application/pdf');
    expect(response.headers.get('Content-Disposition')).toContain("filename*=UTF-8''%E1%88%AA");
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.text()).toBe('%PDF');
  });
  it('sizes columns by content', () => {
    const [narrow, wide] = columnWidths([{ key: 'a', header: 'A' }, { key: 'b', header: 'B' }], [{ a: '1', b: 'a long description of an item' }]);
    expect(parseFloat(wide!)).toBeGreaterThan(parseFloat(narrow!) * 3);
  });
  it('chains hashes and draws QR codes', async () => {
    expect(await hashChain('a', { x: 1, y: 2 })).toBe(await hashChain('a', { y: 2, x: 1 }));
    expect(await hashChain('a', { x: 1 })).not.toBe(await hashChain('b', { x: 1 }));
    expect((await qrPngBuffer('https://example.test')).subarray(1, 4).toString()).toBe('PNG');
    expect(await qrDataUrl('x')).toMatch(/^data:image\/png;base64,/);
    await expect(qrDataUrl('x'.repeat(1001))).rejects.toThrow('invalid_qr_value');
  });
});
