import { db } from '@/db/client';
import type { ReportContext } from '@/lib/registry-types';
import type { SessionUser } from '@/modules/auth/lib/types';
import type { Executor } from '@/modules/inventory/server/sql';
import { pdfT } from '@/modules/print/pdf/translate';
import type { Locale } from '@/modules/print/lib/types';
import { LOCALIZATION_KEYS } from '@/modules/settings/lib/schemas';
import { getSetting } from '@/modules/settings/server';
import type { FilterField } from '../lib/filter-fields';

export async function reportContext(user: Pick<SessionUser, 'id' | 'locale'>, locale?: Locale, tx: Executor = db as unknown as Executor): Promise<ReportContext> {
  const zone = await getSetting<string>(tx, LOCALIZATION_KEYS.timeZone);
  return { locale: locale ?? user.locale, timeZone: typeof zone === 'string' && zone ? zone : 'UTC', userId: user.id };
}

const tryT = (locale: Locale, key: string, fallback: string) => {
  try { return pdfT(locale, key); } catch { return fallback; }
};

/** Translated description of the filters used, for the header of Excel, CSV and PDF files. */
export function describeFilters(fields: readonly FilterField[], filters: Record<string, unknown>, locale: Locale): { label: string; value: string }[] {
  return fields.filter((f) => filters[f.key] !== undefined).map((f) => {
    const raw = filters[f.key];
    const value = typeof raw === 'boolean' ? pdfT(locale, raw ? 'reports.yes' : 'reports.no') : f.kind === 'enum' ? tryT(locale, `reports.values.${String(raw)}`, String(raw)) : String(raw);
    return { label: tryT(locale, `reports.filters.${f.key}`, f.key), value };
  });
}
