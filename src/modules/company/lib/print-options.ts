import type { Names } from '@/modules/masterdata/lib/names';
import type { CompanyProfile, Copies, Locale, PaperSize, PrintOptions } from '@/modules/print/lib/types';

export interface PrintSettingValues {
  'print.paper'?: string; 'print.margin_mm'?: number; 'print.default_copies'?: number;
  'print.copy_label_first'?: Names; 'print.copy_label_second'?: Names; 'localization.time_zone'?: string;
}

/** Pure mapping from stored settings to the print engine's options; explicit overrides always win. */
export function buildPrintOptions(locale: Locale, v: PrintSettingValues, company: CompanyProfile | undefined, overrides: Partial<PrintOptions> = {}): PrintOptions {
  const paper: PaperSize = v['print.paper'] === 'Letter' ? 'LETTER' : 'A4';
  const mm = typeof v['print.margin_mm'] === 'number' ? v['print.margin_mm'] : 12;
  const copies: Copies = v['print.default_copies'] === 2 ? 2 : 1;
  const first = v['print.copy_label_first'];
  const second = v['print.copy_label_second'];
  const options: PrintOptions = {
    locale, paper, copies,
    margins: { top: mm, right: mm, bottom: mm, left: mm },
    ...(v['localization.time_zone'] ? { timeZone: v['localization.time_zone'] } : {}),
    ...(first && second ? { copyLabels: [first, second] as [Names, Names] } : {}),
    ...(company ? { company } : {}),
  };
  return { ...options, ...overrides, locale };
}
