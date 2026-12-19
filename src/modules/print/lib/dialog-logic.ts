import { PRINT_LOCALES } from './schemas';

export type DialogLocale = (typeof PRINT_LOCALES)[number];
export type DialogPaper = 'A4' | 'LETTER';
export interface PrintChoice { locale: DialogLocale; copies: 1 | 2; paper: DialogPaper }
export interface PrintDefaults { copies: 1 | 2; paper: DialogPaper; documentLocale: 'ui' | DialogLocale }

export const storageKey = (userId: string) => `rebar.print.choice.v1.${userId}`;

const isLocale = (v: unknown): v is DialogLocale => typeof v === 'string' && (PRINT_LOCALES as readonly string[]).includes(v);

/** Reads what the dialog saved last time; anything damaged is ignored field by field. */
export function parseStoredChoice(raw: string | null | undefined): Partial<PrintChoice> {
  if (!raw) return {};
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return {}; }
  if (!value || typeof value !== 'object') return {};
  const v = value as Record<string, unknown>;
  const out: Partial<PrintChoice> = {};
  if (isLocale(v.locale)) out.locale = v.locale;
  if (v.copies === 1 || v.copies === 2) out.copies = v.copies;
  if (v.paper === 'A4' || v.paper === 'LETTER') out.paper = v.paper;
  return out;
}

/** Last choice of this user first, then the Settings defaults, then the interface language. */
export function resolveChoice(stored: Partial<PrintChoice>, defaults: PrintDefaults, uiLocale: string): PrintChoice {
  const ui: DialogLocale = isLocale(uiLocale) ? uiLocale : 'en';
  const settingsLocale = defaults.documentLocale === 'ui' ? ui : defaults.documentLocale;
  return { locale: stored.locale ?? settingsLocale, copies: stored.copies ?? defaults.copies, paper: stored.paper ?? defaults.paper };
}

/** Adds the choice to a document endpoint's URL (which may already have a query string). */
export function buildPdfUrl(base: string, choice: PrintChoice, disposition: 'inline' | 'attachment' = 'inline'): string {
  const hash = base.indexOf('#');
  const path = hash >= 0 ? base.slice(0, hash) : base;
  const [head, query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  params.set('locale', choice.locale);
  params.set('copies', String(choice.copies));
  params.set('paper', choice.paper);
  params.set('disposition', disposition);
  return `${head}?${params.toString()}`;
}

/** File name from a Content-Disposition header, or the fallback. */
export function fileNameFromDisposition(header: string | null | undefined, fallback: string): string {
  if (!header) return fallback;
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(header);
  if (star?.[1]) {
    try { return decodeURIComponent(star[1].trim()); } catch { /* fall through */ }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/.exec(header);
  return plain?.[1]?.trim() || fallback;
}

/** Desktop browsers show PDFs in an iframe; many phones and tablets do not. */
export function canPreviewPdf(nav: { pdfViewerEnabled?: boolean } | undefined): boolean {
  return nav?.pdfViewerEnabled === true;
}

/** The audit call must carry only what the server accepts. */
export const copiesHelpKey = (copies: 1 | 2) => (copies === 2 ? 'dialog.copiesHelpTwo' : 'dialog.copiesHelpOne');
