import { createContext, useContext } from 'react';
import type { CompanyProfile, Copies, Locale, Margins, PaperSize, Watermark } from '../lib/types';
import { pdfT, type Params } from './translate';

export interface RenderState {
  locale: Locale;
  copies: Copies;
  timeZone: string;
  paper: PaperSize;
  margins: Margins;
  company: CompanyProfile | null;
  /** One entry per copy; null means no label. */
  copyLabels: (string | null)[];
  documentNumber: string | null;
  generatedAt: Date;
  watermark: Watermark | null;
}
const RenderContext = createContext<RenderState | null>(null);
const CopyContext = createContext<string | null>(null);
export const RenderProvider = RenderContext.Provider;
export const CopyProvider = CopyContext.Provider;
export const useCopyLabel = () => useContext(CopyContext);

export function useRender() {
  const state = useContext(RenderContext);
  if (!state) throw new Error('document_must_be_rendered_with_renderPdf');
  return state;
}
/** The returned function is not a hook, so react-pdf `render` callbacks may call it. */
export function useT() {
  const { locale } = useRender();
  return (key: string, params?: Params) => pdfT(locale, key, params);
}
