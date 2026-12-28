'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellOff, CheckCheck, Settings2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, buttonVariants, EmptyState, FilterBar, PageHeader, Pagination, Select, SegmentedControl, Skeleton } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { SEVERITIES } from '../lib/notification-view';
import { NotificationItem } from './NotificationItem';
import { fetchPage, markAllRead, markRead, notificationKeys, type NotificationFilters, type NotificationRow } from './notification-client';

export function NotificationsScreen() {
  const t = useTranslations('notifications');
  const errorText = useApiErrorText();
  const qc = useQueryClient();
  const [filters, setFilters] = useState<NotificationFilters>({ status: 'all', severity: 'all', page: 1, pageSize: 25 });
  const patch = (next: Partial<NotificationFilters>) => setFilters((f) => ({ ...f, page: 1, ...next }));
  const list = useQuery({ queryKey: notificationKeys.list(filters), queryFn: () => fetchPage(filters), placeholderData: keepPreviousData, refetchOnWindowFocus: true });
  const refresh = () => qc.invalidateQueries({ queryKey: notificationKeys.all });
  const read = useMutation({ mutationFn: markRead, onSuccess: refresh });
  const readAll = useMutation({ mutationFn: markAllRead, onSuccess: refresh });
  const unread = list.data?.unread ?? 0;
  const open = (n: NotificationRow) => { if (!n.read) read.mutate([n.id]); };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('title')}
        description={t('page.description')}
        actions={<>
          <Link href="/notifications/preferences" className={buttonVariants({ variant: 'outline' })}><Settings2 aria-hidden="true" className="size-5" />{t('preferences.title')}</Link>
          <Button variant="secondary" disabled={unread === 0} loading={readAll.isPending} onClick={() => readAll.mutate()}><CheckCheck aria-hidden="true" className="size-5" />{t('markAllRead')}</Button>
        </>}
      />
      <FilterBar activeCount={(filters.status !== 'all' ? 1 : 0) + (filters.severity !== 'all' ? 1 : 0)} onReset={() => patch({ status: 'all', severity: 'all' })}>
        <SegmentedControl size="md" fullWidth={false} aria-label={t('filters.status')} value={filters.status} onValueChange={(v) => patch({ status: v as NotificationFilters['status'] })}
          options={[{ value: 'all', label: t('filters.all') }, { value: 'unread', label: t('filters.unread', { count: unread }) }]} />
        <Select value={filters.severity} onValueChange={(v) => patch({ severity: v as NotificationFilters['severity'] })} aria-label={t('filters.severity')}
          options={[{ value: 'all', label: t('filters.allSeverities') }, ...SEVERITIES.map((s) => ({ value: s, label: t(`severity.${s}`) }))]} />
      </FilterBar>
      {list.isPending ? <div className="space-y-2"><Skeleton className="h-20" /><Skeleton className="h-20" /><Skeleton className="h-20" /></div>
        : list.isError ? <div role="alert" className="rounded-lg border border-border p-4"><p>{errorText(list.error).message}</p><Button className="mt-3" variant="outline" onClick={() => list.refetch()}>{t('retry')}</Button></div>
        : list.data.rows.length === 0 ? <EmptyState icon={<BellOff aria-hidden="true" className="size-8" />} title={t('empty.title')} description={filters.status === 'unread' ? t('empty.unread') : t('empty.all')} />
        : (
          <ul aria-label={t('page.listLabel')} className="divide-y divide-border rounded-lg border border-border bg-card">
            {list.data.rows.map((n) => <li key={n.id}><NotificationItem n={n} onOpen={open} /></li>)}
          </ul>
        )}
      {list.data && list.data.total > 0 ? (
        <Pagination page={filters.page} pageSize={filters.pageSize} total={list.data.total} onPageChange={(page) => setFilters((f) => ({ ...f, page }))} onPageSizeChange={(pageSize) => setFilters((f) => ({ ...f, pageSize, page: 1 }))} />
      ) : null}
    </div>
  );
}
