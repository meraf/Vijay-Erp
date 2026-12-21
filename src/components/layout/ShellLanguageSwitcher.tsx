'use client';

import { useLocale } from 'next-intl';
import { useEffect, useRef } from 'react';
import { LanguageSwitcher } from '@/components/ui';
import { apiFetch } from '@/lib/api/client';
import { useSessionUser } from '@/modules/auth/client';

/**
 * The UI kit switcher plus persistence: when the page language differs from `users.locale` (the person just
 * switched it), it is saved once. A failed save is harmless: the URL language still applies.
 */
export function ShellLanguageSwitcher({ variant }: { variant?: 'icon' | 'full' | 'segmented' }) {
  const locale = useLocale();
  const user = useSessionUser();
  const saved = useRef<string | null>(null);
  useEffect(() => {
    if (!user || locale === user.locale || saved.current === locale) return;
    saved.current = locale;
    void apiFetch('/api/auth/locale', { method: 'PATCH', body: { locale } }).catch(() => {
      saved.current = null;
    });
  }, [locale, user]);
  return <LanguageSwitcher variant={variant} />;
}
