'use client';

import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';
import { useConnectivity, useOutbox } from '@/modules/offline/client';

/** Figma "Server status" card at the foot of the sidebar: server reachability and what is waiting to sync. */
export function SidebarStatus() {
  const t = useTranslations('layout.status');
  const { status } = useConnectivity();
  const waiting = useOutbox()?.summary.unsent ?? 0;
  const online = status === 'online';
  const line1 = online ? t('online') : status === 'offline' ? t('offline') : t('unreachable');
  return (
    <div role="status" className="flex flex-col gap-2 rounded-xl bg-sidebar-active p-3.5 text-xs text-sidebar-foreground">
      <p className="flex items-center gap-2 text-[13px] font-semibold text-white">
        <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', online ? 'bg-success-solid' : 'bg-warning-solid')} />
        {line1}
      </p>
      <p className="flex items-center gap-2">
        <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', waiting === 0 ? 'bg-success-solid' : 'bg-warning-solid')} />
        {waiting === 0 ? t('synced') : t('waiting', { count: waiting })}
      </p>
    </div>
  );
}
