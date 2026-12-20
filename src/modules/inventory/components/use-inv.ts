'use client';

import { useLocale, useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/client';
import { OfflineError } from '@/modules/offline/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { localizedName, type Names } from '@/modules/masterdata/lib/names';

export interface Violation { guard?: string; code: string; itemId?: string; batchId?: string | null; params?: Record<string, string> }

/** Error text for anything thrown by `apiFetch` or the device queue: `inventory.errors.<code>`, `batches.errors.<code>`, offline, then shared. */
export function useInvError() {
  const t = useTranslations();
  const fallback = useApiErrorText();
  const resolve = (code: string, params?: Record<string, unknown>): string | null => {
    for (const key of [`inventory.errors.${code}`, `batches.errors.${code}`, `offline.errors.${code}`]) {
      if (t.has(key as never)) return t(key as never, (params ?? {}) as never);
    }
    return null;
  };
  /** One line per guard violation of a blocked dispatch, in the reader's language. */
  const violations = (list: Violation[]): string[] => list.map((v) => resolve(v.code, v.params) ?? t('inv.dispatch.violationGeneric', { code: v.code }));
  const text = (error: unknown): string => {
    if ((error instanceof ApiError || error instanceof OfflineError) && error.code !== 'dispatch_blocked') {
      const own = resolve(error.code, error.params as Record<string, unknown>);
      if (own) return own;
    }
    if (error instanceof ApiError || error instanceof OfflineError) {
      if (error.code === 'dispatch_blocked') return t('inventory.errors.dispatch_blocked');
      if (error instanceof OfflineError) return fallback(new ApiError(error.code, error.params as Record<string, unknown>)).message;
    }
    return fallback(error).message;
  };
  /** Violations carried by a `dispatch_blocked` error, or an empty list. */
  const violationsOf = (error: unknown): Violation[] => {
    if ((error instanceof ApiError || error instanceof OfflineError) && error.code === 'dispatch_blocked') {
      const list = (error.params as { violations?: Violation[] } | undefined)?.violations;
      return Array.isArray(list) ? list : [];
    }
    return [];
  };
  return { text, violations, violationsOf };
}

/** Full message key for a field problem found by the screen logic (FormField reads a dotted code as a full key). */
export const fieldErrorKey = (code?: string) => (code ? `inv.fieldErrors.${code}` : undefined);

export function useInvName() {
  const locale = useLocale();
  return (row: { names: Names }) => localizedName(row, locale);
}
