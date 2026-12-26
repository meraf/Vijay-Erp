'use client';

import { keepPreviousData, useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button, DataTable, DateField, FilterBar, PageHeader, SearchInput, StatusPill, toast, type DataColumn, type StatusTone } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import { useCan } from '@/modules/auth/client';
import { get, type DayRow, type Paged } from './client';
import { DayBar, DepartmentSelect, useAttError, useName, useTimes } from './shared';

const TONE: Record<string, StatusTone> = { present: 'success', absent: 'danger', leave: 'info', holiday: 'neutral', weekly_off: 'neutral', incomplete: 'warning' };

export function DayBoard() {
  const t = useTranslations('attendance.ui');
  const sheet = useTranslations('attendance.sheet');
  const s = useTranslations('attendance.status');
  const flags = useTranslations('attendance.flags');
  const nav = useTranslations('nav');
  const name = useName();
  const times = useTimes();
  const errorText = useAttError();
  const client = useQueryClient();
  const canEnter = useCan('attendance.enter');
  const canRecalc = useCan('attendance.approve');
  // A link from the payroll run opens one employee on one day.
  const params = useSearchParams();
  const linked = params.get('date');
  const [date, setDate] = useState(linked && /^\d{4}-\d{2}-\d{2}$/.test(linked) ? linked : times.today);
  const [departmentId, setDepartment] = useState('');
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const q = { from: date, to: date, departmentId, search, page, pageSize };
  const list = useQuery({ queryKey: ['attendance', 'days', q], queryFn: () => get<Paged<DayRow> & { summary: Record<string, number> }>('/api/attendance/days', q), placeholderData: keepPreviousData, refetchInterval: 60_000 });
  const recalc = useMutation({
    mutationFn: () => apiFetch<{ days: number }>('/api/attendance/days/recompute', { method: 'POST', body: { from: date, to: date }, mutationId: true }),
    onSuccess: (r) => { toast({ tone: 'success', title: t('recalculated', { days: r.days }) }); void client.invalidateQueries({ queryKey: ['attendance'] }); },
    onError: (e) => toast({ tone: 'danger', title: errorText(e) }),
  });
  const span = (m: number) => t('hm', { h: Math.floor(m / 60), m: m % 60 });
  const columns: DataColumn<DayRow>[] = [
    { id: 'name', header: t('employee'), mobile: 'title', hideable: false, cell: (r) => <span className="break-words"><span className="font-mono text-sm">{r.code}</span> <span className="font-medium">{name(r)}</span></span> },
    { id: 'bar', header: `${sheet('in')} / ${sheet('out')}`, cell: (r) => <span className="flex min-w-36 flex-col gap-1"><DayBar firstIn={r.firstIn} lastOut={r.lastOut} /><span className="text-sm tabular-nums">{times.clock(r.firstIn) || '–'} / {times.clock(r.lastOut) || '–'}</span></span> },
    { id: 'worked', header: t('worked'), align: 'end', cell: (r) => <span className="tabular-nums">{span(r.workedMinutes)}</span> },
    { id: 'ot', header: t('overtime'), align: 'end', cell: (r) => (r.overtimeMinutes ? <span className="tabular-nums">{span(r.overtimeMinutes)}</span> : '') },
    { id: 'status', header: t('status'), cell: (r) => <StatusPill tone={TONE[r.status]}>{s(r.status as never)}</StatusPill> },
    { id: 'check', header: t('verified'), cell: (r) => (
      <span className="flex flex-wrap gap-1">
        <StatusPill tone={r.verified ? 'success' : 'warning'}>{t(r.verified ? 'verified' : 'notVerified')}</StatusPill>
        {r.late ? <StatusPill tone="warning">{t('late')}</StatusPill> : null}
        {r.early ? <StatusPill tone="warning">{t('early')}</StatusPill> : null}
        {r.flags.map((f) => <StatusPill key={f} tone="neutral">{flags(f as never)}</StatusPill>)}
      </span>
    ) },
  ];
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} actions={(
        <div className="flex flex-wrap gap-2">
          {canEnter ? <Button asChild><Link href="/attendance/manual">{nav('attendanceManual')}</Link></Button> : null}
          {canRecalc ? <Button variant="outline" loading={recalc.isPending} onClick={() => recalc.mutate()}>{t('recalculate')}</Button> : null}
        </div>
      )} />
      <div className="flex flex-wrap items-center gap-2">
        <DateField value={date} onChange={(v) => { setDate(v ?? times.today); setPage(1); }} max="today" required />
        {Object.entries(list.data?.summary ?? {}).map(([k, n]) => <StatusPill key={k} tone={TONE[k]}>{s(k as never)}: {n}</StatusPill>)}
      </div>
      <FilterBar search={<SearchInput value={search} onValueChange={(v) => { setSearch(v); setPage(1); }} label={t('search')} placeholder={t('search')} />}
        activeCount={departmentId ? 1 : 0} onReset={() => setDepartment('')}>
        <DepartmentSelect value={departmentId} onChange={(v) => { setDepartment(v); setPage(1); }} />
      </FilterBar>
      <DataTable manual label={t('title')} columns={columns} rows={list.data?.items ?? []} getRowId={(r) => r.employeeId}
        total={list.data?.total ?? 0} page={page} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
        loading={list.isPending} error={list.isError ? errorText(list.error) : undefined} onRetry={() => void list.refetch()} />
    </div>
  );
}
