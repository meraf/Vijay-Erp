import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { renderPdf } from '@/modules/print/server/render';
import { batchQrPayload, bundleQrPayload, type LabelData } from './lib/label';
import { fit, LabelsDocument } from './pdf/labels-document';

const base = {
  company: 'Vijay Steel', product: 'TMT 12 mm', productCode: 'TMT12', size: '12 mm', grade: 'Fe500D', batchNo: 'B260315-R12-A-001', heatNo: 'H-2291',
  weight: '950 kg', pieces: '100', date: '15 Mar 2026',
};
const labels: LabelData[] = [
  { ...base, kind: 'batch', bundleNo: null, length: '', qrPayload: batchQrPayload(base.batchNo) },
  { ...base, kind: 'bundle', bundleNo: 'BD-2026-000042', length: '12 m', qrPayload: bundleQrPayload('BD-2026-000042') },
];

async function pages(pdf: Buffer) {
  const document = await getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise;
  const result: { width: number; height: number; text: string }[] = [];
  for (let n = 1; n <= document.numPages; n++) {
    const page = await document.getPage(n);
    const [x0, y0, x1, y1] = page.view;
    const content = await page.getTextContent();
    result.push({ width: x1! - x0!, height: y1! - y0!, text: content.items.map((i) => ('str' in i ? i.str : '')).join('').replace(/\s+/g, '') });
  }
  return result;
}

describe('label PDFs', () => {
  it('prints one page per label in the configured size, in any language', async () => {
    for (const locale of ['en', 'hi', 'am', 'om'] as const) {
      const pdf = await renderPdf(<LabelsDocument labels={labels} size={{ widthMm: 100, heightMm: 150 }} title="Labels" />, { locale, copies: 1 });
      const result = await pages(pdf);
      expect(result).toHaveLength(2);
      expect(Math.round(result[0]!.width)).toBe(283); // 100 mm in points
      expect(Math.round(result[0]!.height)).toBe(425); // 150 mm
      expect(result[0]!.text).toContain('B260315-R12-A-001');
      expect(result[1]!.text).toContain('BD-2026-000042');
    }
  });
  it('keeps a very long product name on its page', async () => {
    const long = { ...labels[1]!, product: 'x'.repeat(400) };
    const pdf = await renderPdf(<LabelsDocument labels={[long]} size={{ widthMm: 100, heightMm: 150 }} title="Labels" />, { locale: 'en', copies: 1 });
    expect(await pages(pdf)).toHaveLength(1);
  });
  it('shortens long text with an ellipsis', () => {
    expect(fit('abcdef', 10)).toBe('abcdef');
    expect(fit('abcdefghijkl', 5)).toBe('abcd…');
  });
});
