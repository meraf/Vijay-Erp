'use client';

import { useLocale, useTranslations, useTimeZone } from 'next-intl';
import { screenLocale } from '@/lib/format';
import { useCallback } from 'react';
import { ApiError } from '@/lib/api/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { localizedName, type Names } from '@/modules/masterdata/lib/names';
import { OfflineError } from '@/modules/offline/client';

/** Message key for a field problem found by the screen logic (FormField reads a dotted code as a full key). */
export const fe = (code?: string | null) => (code ? `qc.fieldErrors.${code}` : undefined);

export function useQcName() {
  const locale = useLocale();
  return useCallback((row: { names: Names }) => localizedName(row, locale), [locale]);
}

/** Date-time text in the reader's language with Latin digits. */
export function useQcDate() {
  const locale = useLocale();
  const timeZone = useTimeZone() ?? 'Africa/Addis_Ababa';
  return useCallback((iso: string | null | undefined, withTime = true) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat(`${screenLocale(locale)}-u-nu-latn`, { timeZone, dateStyle: 'medium', ...(withTime ? { timeStyle: 'short' as const } : {}) }).format(d);
  }, [locale, timeZone]);
}

/** Error text for anything thrown by `apiFetch` or the device queue: `quality.errors.<code>`, `batches.errors.<code>`, offline, then shared. */
export function useQcError() {
  const t = useTranslations();
  const fallback = useApiErrorText();
  const text = (error: unknown): string => {
    if (error instanceof ApiError || error instanceof OfflineError) {
      for (const key of [`quality.errors.${error.code}`, `batches.errors.${error.code}`, `offline.errors.${error.code}`]) {
        if (t.has(key as never)) return t(key as never, (error.params ?? {}) as never);
      }
      if (error instanceof OfflineError) return fallback(new ApiError(error.code, error.params as Record<string, unknown>)).message;
    }
    return fallback(error).message;
  };
  return { text };
}
