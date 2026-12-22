'use client';

import { Inbox, RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui';
import { buttonVariants } from '@/components/ui/button-variants';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';

/** Buttons of the offline page: retry the page that failed, or open the device queue (it works without a network). */
export function OfflineActions() {
  const t = useTranslations('pwa.offlinePage');
  return (
    <div className="flex w-full flex-col gap-3 sm:flex-row sm:justify-center">
      <Button onClick={() => window.location.reload()} className="w-full sm:w-auto">
        <RefreshCw className="size-5" aria-hidden />
        {t('retry')}
      </Button>
      <Link href="/sync/outbox" className={cn(buttonVariants({ variant: 'outline' }), 'w-full sm:w-auto')}>
        <Inbox className="size-5" aria-hidden />
        {t('outbox')}
      </Link>
    </div>
  );
}
