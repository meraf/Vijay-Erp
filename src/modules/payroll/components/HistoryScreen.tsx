'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Button, DataTable, EmptyState, PageHeader, SearchInput, Select, StatusPill } from '@/components/ui';
import { useRouter } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import type { RunRow } from '../lib/types';
import { RUN_TONE, useFormats, usePayrollConfig, useProblem } from './run-shared';

const STATUSES = ['draft', 'calculated', 'under_review', 'approved', 'locked'] as const;

export function HistoryScreen() {
  const t = useTranslations('payroll');
  const router = useRouter();
  const problem = useProblem();
  const config = usePayrollConfig();
  const f = useFormats(config.data);
  const list = useQuery({ queryKey: ['payroll', 'runs'], queryFn: () => apiFetch<RunRow[]>('/api/payroll/runs') });
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const rows = (list.data ?? []).filter((r) => (status === 'all' || r.status === status)
    && `${r.number} ${r.period} ${r.from} ${r.to} ${r.approvedBy ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader title={t('history')} />
      <div className="grid gap-2 sm:grid-cols-[1fr_16rem]">
        <SearchInput value={search} onValueChange={setSearch} label={t('search')} />
        <Select aria-label={t('status')} value={status} onValueChange={setStatus}
          options={[{ value: 'all', label: t('allStatuses') }, ...STATUSES.map((s) => ({ value: s, label: t(`runStatus.${s}`) }))]} />
      </div>
      <DataTable<RunRow>
        label={t('history')}
        rows={rows}
        getRowId={(r) => r.id}
        loading={list.isPending}
        error={list.error ? problem(list.error) : undefined}
        onRetry={() => void list.refetch()}
        emptyState={<EmptyState title={t('noRuns')} />}
        onRowClick={(r) => router.push(`/payroll/run/${r.periodId}`)}
        columns={[
          { id: 'number', header: t('runNumber'), accessor: (r) => r.number, cell: (r) => r.number, sortable: true, mobile: 'title' },
          { id: 'period', header: t('period'), accessor: (r) => r.from, cell: (r) => r.period, sortable: true },
          { id: 'status', header: t('status'), accessor: (r) => r.status, cell: (r) => <StatusPill tone={RUN_TONE[r.status]}>{t(`runStatus.${r.status}`)}</StatusPill> },
          { id: 'employees', header: t('employees'), accessor: (r) => r.totals.employees ?? 0, align: 'end', cell: (r) => r.totals.employees ?? '—' },
          { id: 'net', header: t('net'), accessor: (r) => r.totals.net ?? null, sortType: 'decimal', sortable: true, align: 'end', cell: (r) => f.money(r.totals.net) },
          { id: 'approvedBy', header: t('approvedBy'), accessor: (r) => r.approvedBy ?? '', cell: (r) => r.approvedBy ?? '—' },
          { id: 'lockedAt', header: t('lockedAt'), accessor: (r) => r.lockedAt ?? '', cell: (r) => f.dateTime(r.lockedAt) || '—' },
        ]}
        rowActions={(r) => <Button variant="outline" onClick={() => router.push(`/payroll/run/${r.periodId}`)}>{t('open')}</Button>}
      />
    </div>
  );
}
