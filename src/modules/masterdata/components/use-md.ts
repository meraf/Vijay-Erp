'use client';

import { useLocale, useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { localizedName, type Names } from '../lib/names';

/** Error text for anything `apiFetch` throws: `masterdata.errors.<code>` first, then the shared `errors.<code>`. */
export function useMdError() {
  const t = useTranslations();
  const fallback = useApiErrorText();
  return (error: unknown): string => {
    if (error instanceof ApiError) {
      const key = `masterdata.errors.${error.code}`;
      if (t.has(key as never)) return t(key as never, error.params as never);
    }
    return fallback(error).message;
  };
}

/** Message key for a field error code of the shared schemas (FormField reads a dotted key as a full key). */
export const fieldErrorKey = (code?: string) => (code ? `masterdata.errors.${code}` : undefined);

/** Name of a master-data row in the reader's language. */
export function useLocalName() {
  const locale = useLocale();
  return (row: { names: Names }) => localizedName(row, locale);
}
