import type { Context } from 'react';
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

/**
 * Route handlers are bundled with React's server-only build, which has no createContext/useContext, so Next refuses a
 * static `import { createContext } from 'react'` here. @react-pdf/renderer is an external package and renders with the
 * full React from node_modules; the contexts must come from that same copy, so it is loaded at runtime, outside the
 * bundler. The base path is the runtime folder: `import.meta.url` is frozen to the build machine's
 * path, which does not exist on Vercel (500 on every PDF). (webpack rewrites `createRequire(import.meta.url)` into its own require, so the builtin is fetched through
 * `process.getBuiltinModule`, which it does not analyse.)
 */
type NodeModule = { createRequire: (url: string) => (id: string) => unknown };
const getBuiltin = (process as unknown as { getBuiltinModule: (id: string) => unknown }).getBuiltinModule;
const nodeModule = getBuiltin('node:module') as NodeModule;
const React = nodeModule.createRequire(`${process.cwd()}/package.json`)('react') as typeof import('react');
const { createContext, useContext } = React;

const RenderContext: Context<RenderState | null> = createContext<RenderState | null>(null);
const CopyContext: Context<string | null> = createContext<string | null>(null);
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
