import { renderToBuffer, type DocumentProps } from '@react-pdf/renderer';
import type { ReactElement } from 'react';
import { serverEnv } from '@/config/env';
import { localizedName, type Names } from '@/modules/masterdata/lib/names';
import { LOCALES, type Copies, type Locale, type PrintOptions } from '../lib/types';
import { RenderProvider, type RenderState } from '../pdf/context';
import { registerFonts } from '../pdf/fonts';
import { pdfT } from '../pdf/translate';

/** One copy carries no label; two are the driver's and the office's. */
export function copyLabels(copies: Copies, locale: Locale, custom?: [Names, Names]): (string | null)[] {
  if (copies === 1) return [null];
  return ([0, 1] as const).map((index) =>
    (custom && localizedName({ names: custom[index] }, locale)) || pdfT(locale, `pdf.copy.${index === 0 ? 'driver' : 'office'}`));
}

function renderState(options: PrintOptions): RenderState {
  const copies = options.copies ?? 1;
  if (copies !== 1 && copies !== 2) throw new RangeError('invalid_copies');
  if (!LOCALES.includes(options.locale)) throw new RangeError('invalid_locale');
  return {
    locale: options.locale,
    copies,
    timeZone: options.timeZone ?? serverEnv().DEFAULT_TIMEZONE,
    paper: options.paper ?? 'A4',
    margins: options.margins ?? { top: 12, right: 12, bottom: 10, left: 12 },
    company: options.company ?? null,
    copyLabels: copyLabels(copies, options.locale, options.copyLabels),
    documentNumber: options.documentNumber ?? null,
    generatedAt: options.generatedAt ?? new Date(),
    watermark: options.watermark ?? null,
  };
}

/** `element` renders a <PdfDocument>. Nothing is written to disk. */
export async function renderPdf(element: ReactElement, options: PrintOptions): Promise<Buffer> {
  await registerFonts();
  const tree = <RenderProvider value={renderState(options)}>{element}</RenderProvider>;
  return renderToBuffer(tree as unknown as ReactElement<DocumentProps>);
}
