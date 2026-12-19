'use client';

import { useQuery } from '@tanstack/react-query';
import { FileBarChart } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { EmptyState, PageHeader, Skeleton } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { fetchReports, reportKeys } from './report-client';

/** The reports the signed-in user may open, grouped by module. */
export function ReportsIndex() {
  const t = useTranslations();
  const r = useTranslations('reports');
  const errorText = useApiErrorText();
  const list = useQuery({ queryKey: reportKeys.list, queryFn: fetchReports });
  const groups = new Map<string, NonNullable<typeof list.data>>();
  for (const item of list.data ?? []) groups.set(item.group, [...(groups.get(item.group) ?? []), item]);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <PageHeader title={r('index.title')} description={r('index.description')} />
      {list.isPending ? <Skeleton className="h-40 w-full" /> : null}
      {list.isError ? <p role="alert" className="text-sm text-danger">{errorText(list.error).message}</p> : null}
      {list.data && !list.data.length ? <EmptyState title={r('index.empty')} /> : null}
      {[...groups].map(([group, items]) => (
        <section key={group} aria-labelledby={`g-${group}`} className="flex flex-col gap-2">
          <h2 id={`g-${group}`} className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            {t.has(`reports.groups.${group}` as never) ? t(`reports.groups.${group}` as never) : group}
          </h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {items.map((item) => (
              <li key={item.id}>
                <Link href={`/reports/${item.id}`} className="flex min-h-[44px] items-center gap-3 rounded-lg border border-border bg-card p-3 hover:bg-muted focus-visible:outline focus-visible:outline-2">
                  <FileBarChart className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 break-words font-medium">{t(item.titleKey as never)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
