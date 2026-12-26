'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Pagination } from '@/components/ui/Pagination';
import { Link } from '@/i18n/navigation';
import { localizedName } from '@/modules/masterdata/lib/names';
import { elapsed } from '../lib/elapsed';

const FIELD = 'min-h-11 w-full rounded-md border border-current/20 bg-transparent px-3';
const STATUS = ['open', 'arrival_done', 'departure_done', 'closed', 'cancelled'] as const;
const TYPE = ['buy', 'sell'] as const;

interface Row {
  id: string; reportNo: string; type: (typeof TYPE)[number]; status: (typeof STATUS)[number]; partyNames: never;
  plate?: string | null; plateFront?: string | null; plateRear?: string | null; driverName: string | null;
  netKg?: string | null; arrivalKg?: string; openedAt: string; arrivedAt?: string;
}

export function VisitList({ mode, initialQuery = '' }: { mode: 'onSite' | 'all'; initialQuery?: string }) {
  const t = useTranslations('weighbridge');
  const locale = useLocale();
  const format = useFormatter();
  const [filters, setFilters] = useState({ q: initialQuery, status: '', type: '', from: '', to: '', sort: 'opened_at' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const all = mode === 'all';
  const set = (key: keyof typeof filters, value: string) => { setFilters({ ...filters, [key]: value }); setPage(1); };

  const query = new URLSearchParams(Object.entries({ ...filters, page: String(page), pageSize: String(pageSize) }).filter(([, v]) => v));
  const url = all ? `/api/weighbridge/transactions?${query}` : '/api/weighbridge/on-site';
  const { data, error, isPending, dataUpdatedAt } = useQuery({
    queryKey: ['weighbridge', url],
    refetchInterval: all ? false : 30_000,
    queryFn: async () => {
      const body = await (await fetch(url)).json();
      if (!body.ok) throw new Error(body.error.code);
      return body.data as Row[] | { rows: Row[]; total: number };
    },
  });
  const list = Array.isArray(data) ? data : (data?.rows ?? []);
  const total = Array.isArray(data) ? data.length : (data?.total ?? 0);
  const title = t(all ? 'list.title' : 'onSite.title');

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {all && (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
          <input type="search" className={`${FIELD} lg:col-span-2`} value={filters.q} onChange={(e) => set('q', e.target.value)} placeholder={t('list.search')} aria-label={t('list.search')} />
          <select className={FIELD} value={filters.status} onChange={(e) => set('status', e.target.value)} aria-label={t('columns.status')}>
            <option value="">{t('list.allStatuses')}</option>
            {STATUS.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </select>
          <select className={FIELD} value={filters.type} onChange={(e) => set('type', e.target.value)} aria-label={t('columns.type')}>
            <option value="">{t('list.allTypes')}</option>
            {TYPE.map((s) => <option key={s} value={s}>{t(`type.${s}`)}</option>)}
          </select>
          <input type="date" className={FIELD} value={filters.from} onChange={(e) => set('from', e.target.value)} aria-label={t('list.from')} title={t('list.from')} />
          <input type="date" className={FIELD} value={filters.to} onChange={(e) => set('to', e.target.value)} aria-label={t('list.to')} title={t('list.to')} />
          <select className={FIELD} value={filters.sort} onChange={(e) => set('sort', e.target.value)} aria-label={t('list.sort')}>
            <option value="opened_at">{t('columns.date')}</option>
            <option value="report_no">{t('columns.reportNo')}</option>
            <option value="net_kg">{t('columns.net')}</option>
            <option value="status">{t('columns.status')}</option>
          </select>
        </div>
      )}
      {error ? (
        <p role="alert" className="text-red-600">{t(`errors.${error.message}` as never)}</p>
      ) : isPending ? (
        <div className="h-32 animate-pulse rounded-md bg-current/10" aria-busy="true" />
      ) : list.length === 0 ? (
        <p>{t(all ? 'list.empty' : 'onSite.empty')}</p>
      ) : (
        <>
          <p aria-live="polite">{t(all ? 'list.count' : 'onSite.count', { count: total })}</p>
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {list.map((row) => (
              <li key={row.id} className="space-y-1 break-words rounded-lg border border-current/15 p-4">
                <p className="text-xl font-bold"><Link href={`/weighbridge/transactions/${row.id}`} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">{row.plate ?? row.plateFront ?? row.plateRear ?? row.reportNo}</Link></p>
                <p>{localizedName({ names: row.partyNames }, locale as never)}</p>
                <p className="text-sm">{row.reportNo} · {t(`type.${row.type}`)} · {t(`status.${row.status}`)}</p>
                {(row.status === 'open' || row.status === 'arrival_done') && (
                  <Link href={row.status === 'open' ? `/weighbridge/gate/${row.id}` : `/weighbridge/gate/${row.id}?pass=departure`} className="inline-flex min-h-11 items-center font-semibold underline">{t(row.status === 'open' ? 'actions.capture' : 'actions.captureDeparture')}</Link>
                )}
                {row.status === 'departure_done' && (
                  <Link href={`/weighbridge/transactions/${row.id}/review`} className="inline-flex min-h-11 items-center font-semibold underline">{t('steps.review')}</Link>
                )}
                <p className="text-sm">{format.dateTime(new Date(row.arrivedAt ?? row.openedAt), { dateStyle: 'medium', timeStyle: 'short' })}</p>
                {row.driverName && <p className="text-sm">{row.driverName}</p>}
                {all
                  ? row.netKg && <p className="font-semibold">{t('list.netWeight', { weight: row.netKg })}</p>
                  : <p className="font-semibold">{t('onSite.elapsed', { time: elapsed(row.arrivedAt!, dataUpdatedAt) })}</p>}
              </li>
            ))}
          </ul>
          {all && <Pagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} onPageSizeChange={(n) => { setPageSize(n); setPage(1); }} />}
        </>
      )}
    </section>
  );
}
