import type { SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db/client';
import type { ReportContext } from '@/lib/registry-types';
import type { SessionUser } from '@/modules/auth/lib/types';
import { one, sql, type Executor } from '@/modules/inventory/server/sql';
import { localizedName, type Names } from '@/modules/masterdata/lib/names';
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

const LOOKUP_SQL: Record<string, (id: string) => SQL> = {
  party: (id) => sql`SELECT names, NULL::text AS name FROM parties WHERE id = ${id}::uuid`,
  material: (id) => sql`SELECT names, NULL::text AS name FROM items WHERE id = ${id}::uuid`,
  operator: (id) => sql`SELECT NULL::jsonb AS names, full_name AS name FROM users WHERE id = ${id}::uuid`,
};

/** The names behind the chosen IDs, so an exported file says who was chosen rather than a code. */
export async function lookupNames(fields: readonly FilterField[], filters: Record<string, unknown>, locale: Locale, tx: Executor = db as unknown as Executor): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const f of fields) {
    const id = filters[f.key];
    if (f.kind !== 'lookup' || typeof id !== 'string' || !z.uuid().safeParse(id).success) continue;
    const query = LOOKUP_SQL[f.lookup];
    const found = query ? await one<{ names: Names | null; name: string | null }>(tx, query(id)) : null;
    if (found) out[f.key] = found.name ?? localizedName({ names: found.names ?? {} }, locale);
  }
  return out;
}

/** Translated description of the filters used, for the header of Excel, CSV and PDF files. */
export function describeFilters(fields: readonly FilterField[], filters: Record<string, unknown>, locale: Locale, names: Record<string, string> = {}): { label: string; value: string }[] {
  return fields.filter((f) => filters[f.key] !== undefined).map((f) => {
    const raw = filters[f.key];
    const value = f.kind === 'lookup' ? names[f.key] ?? String(raw) : typeof raw === 'boolean' ? pdfT(locale, raw ? 'reports.yes' : 'reports.no') : f.kind === 'enum' ? tryT(locale, `reports.values.${String(raw)}`, String(raw)) : String(raw);
    return { label: tryT(locale, `reports.filters.${f.key}`, f.key), value };
  });
}
