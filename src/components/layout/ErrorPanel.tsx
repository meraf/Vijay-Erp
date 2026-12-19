'use client';

import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { Button, buttonVariants, EmptyState } from '@/components/ui';
import { Link } from '@/i18n/navigation';

/** Body of the translated error pages: what happened in plain words, a retry, and the reference for support. */
export function ErrorPanel({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations('shell.error');
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto max-w-xl py-8" role="alert">
      <EmptyState
        as="h2"
        icon={<TriangleAlert />}
        title={t('title')}
        description={
          <>
            {t('description')}
            {error.digest ? <span className="mt-2 block break-all text-sm">{t('reference', { id: error.digest })}</span> : null}
          </>
        }
        action={
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button onClick={reset}>{t('retry')}</Button>
            <Link href="/" className={buttonVariants({ variant: 'secondary', size: 'md' })}>{t('home')}</Link>
          </div>
        }
      />
    </div>
  );
}
