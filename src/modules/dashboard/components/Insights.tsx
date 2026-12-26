'use client';
import { useQuery } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { apiFetch } from '@/lib/api/client';
import { dec } from '@/lib/decimal';
import type { InsightDay } from '../server/insights';

const TrendChart = dynamic(() => import('./TrendChart'), { ssr: false, loading: () => <div className="h-64" /> });
interface Data { from: string; to: string; days: InsightDay[]; shifts: { id: string; names: Record<string, string> }[] }
const control = 'min-h-11 w-full rounded-md border bg-background px-3';

export function Insights() {
  const t = useTranslations('dashboard.insights');
  const locale = useLocale();
  const [filter, setFilter] = useState({ from: '', to: '', shift: '' });
  const params: Record<string, string> = Object.fromEntries(Object.entries(filter).filter(([, v]) => v));
  // refetchInterval stops while the tab is hidden (refetchIntervalInBackground defaults to false).
  const { data, isError } = useQuery({ queryKey: ['dashboard', 'insights', params], queryFn: () => apiFetch<Data>('/api/dashboard/insights', { query: params }), refetchInterval: 60_000 });
  const days = data?.days ?? [];
  const tonnes = (kg: string) => dec(kg).div('1000');
  const total = (key: 'received' | 'dispatched' | 'produced') => days.reduce((sum, d) => sum.plus(tonnes(d[key])), dec('0')).toFixed(3);
  const count = (key: 'visits' | 'manual' | 'certificates' | 'pieces') => String(days.reduce((sum, d) => sum + d[key], 0));
  const figures = [['received', total('received')], ['dispatched', total('dispatched')], ['produced', total('produced')], ['pieces', count('pieces')], ['visits', count('visits')], ['manual', count('manual')], ['certificates', count('certificates')]] as const;
  const download = (format: 'pdf' | 'xlsx') => `/api/reports/dashboard.management/export?${new URLSearchParams({ ...params, format, locale })}`;

  return (
    <section aria-label={t('summary')} className="flex min-w-0 flex-col gap-3 rounded-lg border p-4">
      <h2 className="font-semibold">{t('summary')}</h2>
      <div className="grid gap-2 sm:grid-cols-3">
        {(['from', 'to'] as const).map((key) => (
          <label key={key} className="text-sm">{t(key)}
            <input type="date" className={control} value={filter[key] || data?.[key] || ''} onChange={(e) => setFilter({ ...filter, [key]: e.target.value })} />
          </label>
        ))}
        <label className="text-sm">{t('shift')}
          <select className={control} value={filter.shift} onChange={(e) => setFilter({ ...filter, shift: e.target.value })}>
            <option value="">{t('allShifts')}</option>
            {data?.shifts.map((s) => <option key={s.id} value={s.id}>{s.names[locale] || s.names.en}</option>)}
          </select>
        </label>
      </div>
      {isError ? <p role="alert" className="text-danger">{t('error')}</p> : null}
      {data ? (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {figures.map(([key, value]) => (
              <div key={key}><dt className="text-sm text-muted-foreground">{t(key)}</dt><dd className="text-2xl font-semibold tabular-nums">{value}</dd></div>
            ))}
          </dl>
          <TrendChart names={[t('received'), t('dispatched'), t('produced')]} data={days.map((d) => ({ date: d.date, received: tonnes(d.received).toNumber(), dispatched: tonnes(d.dispatched).toNumber(), produced: tonnes(d.produced).toNumber() }))} />
          <div className="flex gap-4">
            {(['pdf', 'xlsx'] as const).map((f) => <a key={f} href={download(f)} className="inline-flex min-h-11 items-center font-semibold underline">{t(f)}</a>)}
          </div>
        </>
      ) : null}
    </section>
  );
}
