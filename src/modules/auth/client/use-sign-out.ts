'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { useConfirm } from '@/components/ui';
import { useRouter } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import { offlineRuntime } from '@/modules/offline/client';
import { hasUnsentWork } from './permission';

/**
 * Sign out. When work is still waiting in the outbox the person is asked first; it stays on the device and is sent
 * after the next sign-in. Returns false when they cancelled. Errors are thrown for the caller to show.
 */
export function useSignOut() {
  const t = useTranslations('sync.confirm');
  const label = useTranslations('auth.signOut')('label');
  const confirm = useConfirm();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const signOut = useCallback(async (): Promise<boolean> => {
    const outbox = offlineRuntime().outbox;
    const summary = await outbox.summary().catch(() => null);
    if (hasUnsentWork(summary)) {
      const go = await confirm({ title: t('logoutTitle'), description: t('logoutBody', { count: summary!.unsent }), confirmLabel: label });
      if (!go) return false;
    }
    setBusy(true);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
      await outbox.setUser(null).catch(() => undefined);
      router.replace('/login');
      router.refresh();
      return true;
    } finally {
      setBusy(false);
    }
  }, [confirm, label, router, t]);

  return { signOut, busy };
}
