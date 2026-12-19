'use client';

import { LogOut } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui';
import { useSignOut } from '../client/use-sign-out';
import { FormAlert } from './FormAlert';
import { useApiErrorText, type ErrorText } from './use-api-error';

export function SignOutButton({ variant = 'outline' }: { variant?: 'outline' | 'ghost' | 'secondary' }) {
  const t = useTranslations('auth.signOut');
  const errorText = useApiErrorText();
  const { signOut: run, busy } = useSignOut();
  const [error, setError] = useState<ErrorText | null>(null);

  async function signOut() {
    setError(null);
    try {
      await run();
    } catch (e) {
      setError(errorText(e));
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
