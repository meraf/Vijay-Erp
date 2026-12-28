'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, Settings2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, IconButton, Popover, PopoverContent, PopoverTrigger, Skeleton } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { badgeText } from '../lib/notification-view';
import { NotificationItem } from './NotificationItem';
import { useDesktopNotifications } from './use-desktop-notifications';
import { fetchLatest, fetchUnread, markAllRead, markRead, notificationKeys, POLL_MS, type NotificationRow } from './notification-client';

/** Header widget: unread badge (polled every 30 s and on focus) and a popover with the latest 8. */
export function NotificationBell() {
  const t = useTranslations('notifications');
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  useDesktopNotifications();
  const unread = useQuery({ queryKey: notificationKeys.unread, queryFn: fetchUnread, refetchInterval: POLL_MS, refetchOnWindowFocus: true, retry: false });
  const latest = useQuery({ queryKey: notificationKeys.latest, queryFn: fetchLatest, enabled: open, refetchOnWindowFocus: true });
  const count = unread.data?.unread ?? 0;
  const refresh = () => qc.invalidateQueries({ queryKey: notificationKeys.all });
  const read = useMutation({ mutationFn: markRead, onSuccess: refresh });
  const readAll = useMutation({ mutationFn: markAllRead, onSuccess: refresh });
  const openItem = (n: NotificationRow) => { if (!n.read) read.mutate([n.id]); setOpen(false); };

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (next) void refresh(); }}>
      <PopoverTrigger asChild>
        <span className="relative inline-flex">
          <IconButton variant="outline" className="size-10 min-w-0 [@media(pointer:coarse)]:size-11" label={count > 0 ? t('bell.labelUnread', { count }) : t('bell.label')} icon={<Bell aria-hidden="true" className="size-5" />} />
          {count > 0 ? <span aria-hidden="true" className="pointer-events-none absolute -end-0.5 -top-0.5 min-w-5 rounded-full bg-danger-solid px-1 text-center text-[11px] font-semibold leading-5 text-white">{badgeText(count)}</span> : null}
        </span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[26rem] p-0">
        <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
          <h2 className="text-base font-semibold">{t('title')}</h2>
          <Button variant="ghost" size="sm" disabled={count === 0} loading={readAll.isPending} onClick={() => readAll.mutate()}>
            <CheckCheck aria-hidden="true" className="size-4" />{t('markAllRead')}
          </Button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-1" aria-live="polite">
          {latest.isPending ? <div className="space-y-2 p-3"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
            : latest.isError ? <p role="alert" className="p-4 text-sm">{t('loadError')}</p>
            : latest.data.rows.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">{t('empty.bell')}</p>
            : latest.data.rows.map((n) => <NotificationItem key={n.id} n={n} compact onOpen={openItem} />)}
        </div>
        <div className="flex items-center gap-2 border-t border-border p-2">
          <Link href="/notifications" onClick={() => setOpen(false)} className="flex min-h-11 flex-1 items-center justify-center rounded-md px-2 text-center text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{t('viewAll')}</Link>
          <Link href="/notifications/preferences" onClick={() => setOpen(false)} aria-label={t('preferences.title')} title={t('preferences.title')} className="grid size-11 shrink-0 place-items-center rounded-md hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Settings2 aria-hidden="true" className="size-5" />
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
