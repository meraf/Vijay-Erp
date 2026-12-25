'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileBarChart, Star } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { EmptyState, Input, PageHeader, Skeleton, toast } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import { formatDateTime } from '@/lib/format';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { arrangeReports, type HubReport, type RecentExport } from '../lib/hub';
import { exportUrl, fetchReports, reportKeys } from './report-client';

interface Hub { timeZone: string; favourites: string[]; recent: RecentExport[] }
const HUB_KEY = ['reports', 'hub'] as const;
const FORMATS = { xlsx: 'viewer.excel', pdf: 'viewer.pdf', csv: 'viewer.csv' } as const;
const FOCUS = 'focus-visible:outline focus-visible:outline-2';

/** Reports hub: search, favourites, reports by module and the user's recent exports. */
export function ReportsIndex() {
  const t = useTranslations();
  const r = useTranslations('reports');
  const locale = useLocale() as Parameters<typeof formatDateTime>[1]['locale'];
  const errorText = useApiErrorText();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const list = useQuery({ queryKey: reportKeys.list, queryFn: fetchReports });
  const hub = useQuery({ queryKey: HUB_KEY, queryFn: () => apiFetch<Hub>('/api/reports/hub'), refetchOnMount: 'always' });

  const toggle = useMutation({
    mutationFn: (body: { reportId: string; favourite: boolean }) => apiFetch('/api/reports/hub', { method: 'PUT', body, mutationId: true }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: HUB_KEY }),
    onError: (e) => toast({ tone: 'danger', title: errorText(e).message }),
  });

  const items: HubReport[] = (list.data ?? []).map((i) => ({
    id: i.id,
    group: i.group,
    title: t(i.titleKey as never),
    groupLabel: t.has(`reports.groups.${i.group}` as never) ? t(`reports.groups.${i.group}` as never) : i.group,
  }));
  const favourites = hub.data?.favourites ?? [];
  const view = arrangeReports(items, favourites, search);
  const sections = [
    ...(view.favourites.length ? [{ key: 'favourites', label: r('index.favourites'), items: view.favourites }] : []),
    ...view.groups.map(([key, group]) => ({ key, label: group[0]!.groupLabel, items: group })),
  ];
  const failed = list.error ?? hub.error;
  const data = hub.data;

  const card = (item: HubReport) => {
    const on = favourites.includes(item.id);
    return (
      <li key={item.id} className="flex items-stretch rounded-lg border border-border bg-card">
        <Link href={`/reports/${item.id}`} className={`flex min-h-[56px] min-w-0 flex-1 items-center gap-3 rounded-l-lg p-3 hover:bg-muted ${FOCUS}`}>
          <FileBarChart className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 break-words font-medium">{item.title}</span>
        </Link>
        <button
          type="button"
          className={`grid w-12 shrink-0 place-items-center rounded-r-lg border-l border-border hover:bg-muted disabled:opacity-50 ${FOCUS}`}
          aria-pressed={on}
          aria-label={r(on ? 'index.removeFavourite' : 'index.addFavourite', { name: item.title })}
          disabled={!hub.data || toggle.isPending}
          onClick={() => toggle.mutate({ reportId: item.id, favourite: !on })}
        >
          <Star className={on ? 'size-5 fill-current text-foreground' : 'size-5 text-muted-foreground'} aria-hidden />
        </button>
      </li>
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <PageHeader title={r('index.title')} description={r('index.description')} />
      {failed ? <p role="alert" className="text-sm text-danger">{errorText(failed).message}</p> : null}
      {list.isPending ? <Skeleton className="h-40 w-full" /> : null}
      {list.data && !items.length ? <EmptyState as="h2" title={r('index.empty')} /> : null}
      {items.length ? (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="flex min-w-0 flex-col gap-5">
            <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={r('index.search')} aria-label={r('index.search')} maxLength={100} />
            {!view.total ? <EmptyState as="h2" title={r('index.noMatch')} /> : null}
            {sections.map((s) => (
              <section key={s.key} aria-labelledby={`g-${s.key}`} className="flex flex-col gap-2">
                <h2 id={`g-${s.key}`} className="text-base font-semibold">{s.label}</h2>
                <ul className="grid gap-2 sm:grid-cols-2">{s.items.map(card)}</ul>
              </section>
            ))}
          </div>
          <aside aria-labelledby="recent-exports" className="flex min-w-0 flex-col gap-2">
            <h2 id="recent-exports" className="text-base font-semibold">{r('index.recent')}</h2>
            {hub.isPending ? <Skeleton className="h-24 w-full" /> : null}
            {hub.data && !hub.data.recent.length ? <p className="text-sm text-muted-foreground">{r('index.recentEmpty')}</p> : null}
            <ul className="flex flex-col divide-y divide-border">
              {data?.recent.map((x) => {
                const name = items.find((i) => i.id === x.reportId)?.title ?? x.reportId;
                const format = r(FORMATS[x.format]);
                return (
                  <li key={x.id} className="flex items-center gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-medium">{name}</p>
                      <p className="text-xs text-muted-foreground">{formatDateTime(x.at, { locale, timeZone: data.timeZone })}</p>
                    </div>
                    <a href={exportUrl(x.reportId, x.format, x.filters)} aria-label={r('index.downloadAgain', { name, format })} className={`flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg border border-border px-3 text-sm hover:bg-muted ${FOCUS}`}>
                      <Download className="size-4" aria-hidden />{format}
                    </a>
                  </li>
                );
              })}
            </ul>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
