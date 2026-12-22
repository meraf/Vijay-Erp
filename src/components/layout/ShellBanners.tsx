'use client';

import { CloudOff, LogIn } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button-variants';
import { Link, usePathname } from '@/i18n/navigation';
import { nextQuery } from '@/modules/auth/lib/public-paths';
import { useSessionExpired } from '@/modules/auth/client';
import { useConnectivity, useOutbox } from '@/modules/offline/client';

/**
 * Banners above the page: the session ran out (stay on the page, work is kept, sign in again) and the offline /
 * server-unreachable strip with the number of changes waiting on this device.
 */
export function ShellBanners() {
  const t = useTranslations('shell');
  const expired = useSessionExpired();
  const { status } = useConnectivity();
  const queued = useOutbox()?.summary.unsent ?? 0;
  const pathname = usePathname();
  const offline = status !== 'online';
  if (!expired && !offline) return null;
  return (
    <div className="flex flex-col">
      {expired ? (
        <div role="alert" className="flex flex-col gap-2 border-b border-danger-solid/40 bg-danger-soft px-4 py-3 text-danger sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="font-semibold">{t('session.title')}</p>
            <p className="text-sm">{t('session.description')}</p>
          </div>
          <Link href={`/login${nextQuery(pathname)}`} className={buttonVariants({ variant: 'secondary', size: 'md' })}>
            <LogIn className="size-5" aria-hidden="true" />
            {t('session.action')}
          </Link>
        </div>
      ) : null}
      {offline ? (
        <div role="status" className="flex items-start gap-3 border-b border-warning-solid/40 bg-warning-soft px-4 py-2.5 text-warning">
          <CloudOff className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 text-sm">
            <p className="font-semibold">{status === 'offline' ? t('offline.offlineTitle') : t('offline.unreachableTitle')}</p>
            <p>{t('offline.description')}</p>
            {queued > 0 ? <p className="font-medium">{t('offline.queued', { count: queued })}</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
