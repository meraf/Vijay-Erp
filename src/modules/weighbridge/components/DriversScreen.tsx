'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { History, Pencil, Plus } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, DataTable, EmptyState, FilterBar, IconButton, PageHeader, SearchInput, Select, StatusPill, type DataColumn, type SortState } from '@/components/ui';
import { apiFetch } from '@/lib/api/client';
import { useCan } from '@/modules/auth/client';
import { DRIVER_STATUSES, type DriverStatus } from '../lib/constants';
import type { DriverRow } from '../server/vehicles';
import { DriverFormDialog } from './DriverFormDialog';
import { RegistryHistorySheet, type HistoryTarget } from './RegistryHistorySheet';

export function DriversScreen() {
  const t = useTranslations('vehicles.drivers');
  const v = useTranslations('vehicles');
  const c = useTranslations('common.actions');
  const states = useTranslations('common.states');
  const format = useFormatter();
  const canEdit = useCan('weighbridge.operate');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<DriverStatus>('active');
  const [sort, setSort] = useState<SortState | null>({ id: 'last_seen', dir: 'desc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  /** undefined = closed, null = new driver. */
  const [editing, setEditing] = useState<DriverRow | null | undefined>(undefined);
  const [history, setHistory] = useState<HistoryTarget | null>(null);

  const query = { q: q.trim(), status, page, pageSize, sort: sort?.id === 'name' ? 'name' : 'last_seen', direction: sort?.dir ?? 'desc' };
  const list = useQuery({
    queryKey: ['weighbridge', 'drivers', query],
    queryFn: () => apiFetch<{ rows: DriverRow[]; total: number }>('/api/weighbridge/drivers', { query }),
    placeholderData: keepPreviousData,
  });

  const columns: DataColumn<DriverRow>[] = [
    { id: 'name', header: t('name'), mobile: 'title', hideable: false, sortable: true, accessor: (r) => r.name, cell: (r) => <span className="break-words font-semibold">{r.name}</span> },
    { id: 'phone', header: t('phone'), accessor: (r) => r.phone ?? '', cell: (r) => (r.phone ? <a href={`tel:${r.phone}`} className="inline-flex min-h-11 items-center underline underline-offset-4">{r.phone}</a> : null) },
    { id: 'idNote', header: t('idNote'), accessor: (r) => r.idNote ?? '', cell: (r) => <span className="break-words">{r.idNote}</span> },
    { id: 'last_seen', header: v('lastSeen'), sortable: true, accessor: (r) => String(r.lastSeenAt ?? ''), cell: (r) => (r.lastSeenAt ? format.dateTime(new Date(r.lastSeenAt), { dateStyle: 'medium', timeStyle: 'short' }) : '') },
    { id: 'status', header: t('status'), accessor: (r) => (r.isActive ? 1 : 0), cell: (r) => <StatusPill tone={r.isActive ? 'success' : 'neutral'}>{r.isActive ? states('active') : states('inactive')}</StatusPill> },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={canEdit ? <Button size="lg" onClick={() => setEditing(null)}><Plus aria-hidden="true" className="size-5" />{t('add')}</Button> : null}
      />
      <FilterBar
        search={<SearchInput value={q} onValueChange={(value) => { setQ(value); setPage(1); }} placeholder={t('search')} label={t('search')} />}
        activeCount={status !== 'active' ? 1 : 0}
        onReset={() => { setStatus('active'); setPage(1); }}
      >
        <Select value={status} onValueChange={(value) => { setStatus(value as DriverStatus); setPage(1); }} aria-label={t('status')} options={DRIVER_STATUSES.map((s) => ({ value: s, label: states(s) }))} />
      </FilterBar>
      <DataTable
        manual
        label={t('title')}
        columns={columns}
        rows={list.data?.rows ?? []}
        getRowId={(r) => r.id}
        sort={sort}
        onSortChange={(s) => { setSort(s); setPage(1); }}
        page={page}
        pageSize={pageSize}
        total={list.data?.total ?? 0}
        onPageChange={setPage}
        onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
        loading={list.isLoading}
        error={list.isError ? t('loadError') : undefined}
        onRetry={() => void list.refetch()}
        emptyState={<EmptyState title={q.trim() || status !== 'active' ? t('noMatch') : t('empty')} />}
        layout="auto"
        rowActions={(r) => (
          <div className="flex gap-1">
            <IconButton label={v('history.action')} icon={<History aria-hidden="true" className="size-5" />} onClick={() => setHistory({ kind: 'driver', id: r.id, title: r.name })} />
            {canEdit ? <IconButton label={c('edit')} icon={<Pencil aria-hidden="true" className="size-5" />} onClick={() => setEditing(r)} /> : null}
          </div>
        )}
      />
      {editing !== undefined ? <DriverFormDialog key={editing?.id ?? 'new'} driver={editing} onClose={() => setEditing(undefined)} /> : null}
      {history ? <RegistryHistorySheet key={history.id} target={history} onClose={() => setHistory(null)} /> : null}
    </div>
  );
}
