/** Web app manifest content. Pure so it can be tested; the route (`src/app/manifest.webmanifest/route.ts`) supplies the company name. */
export const THEME_COLOR = '#1e4d8c';
export const BACKGROUND_COLOR = '#f4f6f9';
export const DEFAULT_APP_NAME = 'Vijay Rebar ERP';
export const MANIFEST_LOCALES = ['en', 'hi', 'am', 'om'] as const;

export interface ManifestInput {
  /** Company trade or legal name in the reader's language; empty or missing falls back to the product name. */
  companyName?: string | null;
  locale?: string | null;
  /** Translated product name, shown when the company has no name yet. */
  productName?: string;
}

export interface WebManifest {
  id: string; name: string; short_name: string; description?: string; lang: string; dir: 'ltr';
  start_url: string; scope: string; display: 'standalone'; orientation: 'any';
  theme_color: string; background_color: string;
  icons: { src: string; sizes: string; type: string; purpose: 'any' | 'maskable' }[];
}

/** Names longer than 12 characters are cut at a word boundary for the home-screen label. */
export function shortName(name: string, max = 12): string {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (clean.length <= max) return clean;
  const words = clean.split(' ');
  let out = '';
  for (const w of words) {
    const next = out ? `${out} ${w}` : w;
    if (next.length > max) break;
    out = next;
  }
  return out || Array.from(clean).slice(0, max).join('');
}

export function buildManifest(input: ManifestInput = {}): WebManifest {
  const locale = (MANIFEST_LOCALES as readonly string[]).includes(input.locale ?? '') ? (input.locale as string) : 'en';
  const name = (input.companyName?.trim() || input.productName?.trim() || DEFAULT_APP_NAME).slice(0, 45);
  return {
    id: '/', name, short_name: shortName(name), lang: locale, dir: 'ltr',
    start_url: `/${locale}`, scope: '/', display: 'standalone', orientation: 'any',
    theme_color: THEME_COLOR, background_color: BACKGROUND_COLOR,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
