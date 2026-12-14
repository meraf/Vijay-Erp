import type { Names } from '@/modules/masterdata/lib/names';

export type Locale = 'en' | 'hi' | 'am' | 'om';
export const LOCALES: readonly Locale[] = ['en', 'hi', 'am', 'om'];
export type PaperSize = 'A4' | 'LETTER';
export type Copies = 1 | 2;
export type Watermark = 'reprint' | 'duplicate';
/** Millimetres. */
export interface Margins { top: number; right: number; bottom: number; left: number }
export interface ImageData { data: Uint8Array; format: 'jpg' | 'png' }
/** What Chapter 3's company profile must provide for the page header. */
export interface CompanyProfile {
  legalName: Names;
  tradeName?: Names;
  address?: Names;
  taxIds?: { label: string; value: string }[];
  logo?: ImageData;
}
export interface PrintOptions {
  locale: Locale;
  copies?: Copies;
  timeZone?: string;
  paper?: PaperSize;
  margins?: Margins;
  company?: CompanyProfile;
  /** From Settings -> Print: names for the first and second copy. */
  copyLabels?: [Names, Names];
  documentNumber?: string;
  generatedAt?: Date;
  watermark?: Watermark;
}
