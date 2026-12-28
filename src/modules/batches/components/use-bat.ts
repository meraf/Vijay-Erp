'use client';

import { useLocale, useTimeZone } from 'next-intl';
import { screenLocale } from '@/lib/format';
import { useCallback } from 'react';
import { localizedName, type Names } from '@/modules/masterdata/lib/names';

export { useInvError as useBatError } from '@/modules/inventory/components/use-inv';

/** Message key for a field problem found by the screen logic (FormField reads a dotted code as a full key). */
export const fe = (code?: string) => (code ? `bat.fieldErrors.${code}` : undefined);

export function useNameOf() {
  const locale = useLocale();
  return useCallback((row: { names: Names }) => localizedName(row, locale), [locale]);
}

/** Date-time text for the plant's display: the browser's locale, Latin digits. */
export function useDateTime() {
  const locale = useLocale();
  const timeZone = useTimeZone() ?? 'Africa/Addis_Ababa';
  return useCallback((iso: string | null | undefined, withTime = true) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat(`${screenLocale(locale)}-u-nu-latn`, { timeZone, dateStyle: 'medium', ...(withTime ? { timeStyle: 'short' as const } : {}) }).format(d);
  }, [locale, timeZone]);
}
