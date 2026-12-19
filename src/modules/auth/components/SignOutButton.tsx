'use client';

import { LogOut } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui';
import { useRouter } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import { FormAlert } from './FormAlert';
import { useApiErrorText, type ErrorText } from './use-api-error';

export function SignOutButton({ variant = 'outline' }: { variant?: 'outline' | 'ghost' | 'secondary' }) {
  const t = useTranslations('auth.signOut');
  const router = useRouter();
  const errorText = useApiErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorText | null>(null);

  async function signOut() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
      router.replace('/login');
      router.refresh();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button variant={variant} size="md" loading={busy} onClick={signOut}>
        <LogOut className="size-5" aria-hidden="true" />
        {t('label')}
      </Button>
      <FormAlert error={error} />
    </div>
  );
}
