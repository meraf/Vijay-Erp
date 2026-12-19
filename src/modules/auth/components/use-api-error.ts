'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/client';

export interface ErrorText { message: string; detail?: string }

/** Turns anything `apiFetch` throws into text in the current language: `errors.<code>` with the server's params. */
export function useApiErrorText() {
  const t = useTranslations();
  const format = useFormatter();
  return (error: unknown): ErrorText => {
    const code = error instanceof ApiError ? error.code : 'server_error';
    const params = error instanceof ApiError ? error.params : {};
    const key = `errors.${code}`;
    const message = t.has(key as never) ? t(key as never, params as never) : t('errors.server_error');
    if (code === 'account_locked' && typeof params.until === 'string') {
      const time = format.dateTime(new Date(params.until), { dateStyle: 'medium', timeStyle: 'short' });
      return { message, detail: t('auth.login.lockedUntil', { time }) };
    }
    return { message };
  };
}
