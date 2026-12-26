'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { History, Pencil, Plus } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, Combobox, DataTable, EmptyState, FilterBar, IconButton, PageHeader, SearchInput, type DataColumn, type SortState } from '@/components/ui';
import { apiFetch } from '@/lib/api/client';
import { useCan } from '@/modules/auth/client';
import { localizedName } from '@/modules/masterdata/lib/names';
import { VEHICLE_SORTS, type VehicleType } from '../lib/constants';
import type { VehicleRow } from '../server/vehicles';
import { RegistryHistorySheet, type HistoryTarget } from './RegistryHistorySheet';
import { usePartyOptions } from './registry-client';
import { VehicleFormDialog } from './VehicleFormDialog';

export function VehiclesScreen({ initialQuery = '' }: { initialQuery?: string }) {
  const t = useTranslations('vehicles');
  const c = useTranslations('common.actions');
  const locale = useLocale();
  const format = useFormatter();
  const canEdit = useCan('weighbridge.operate');
  const parties = usePartyOptions();
  const [q, setQ] = useState(initialQuery);
  const [partyId, setParty] = useState<string | null>(null);
  const [sort, setSort] = useState<SortState | null>({ id: 'last_seen', dir: 'desc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  /** undefined = closed, null = new vehicle. */
  const [editing, setEditing] = useState<VehicleRow | null | undefined>(undefined);
  const [history, setHistory] = useState<HistoryTarget | null>(null);

  const query = {
    q: q.trim(), partyId, page, pageSize,
    sort: (VEHICLE_SORTS as readonly string[]).includes(sort?.id ?? '') ? sort!.id : 'last_seen', direction: sort?.dir ?? 'desc',
  };
  const list = useQuery({
    queryKey: ['weighbridge', 'vehicles', query],
    queryFn: () => apiFetch<{ rows: VehicleRow[]; total: number }>('/api/weighbridge/vehicles', { query }),
    placeholderData: keepPreviousData,
  });

  const type = (r: VehicleRow) => (r.vehicleType ? t(`types.${r.vehicleType as VehicleType}`) : '');
  const party = (r: VehicleRow) => (r.partyNames ? localizedName({ names: r.partyNames }, locale) || (r.partyCode ?? '') : '');
  const columns: DataColumn<VehicleRow>[] = [
    { id: 'plate', header: t('plate'), mobile: 'title', hideable: false, sortable: true, accessor: (r) => r.plateDisplay, cell: (r) => <span className="break-all font-mono text-base font-semibold">{r.plateDisplay}</span> },
    { id: 'type', header: t('type'), accessor: type, cell: type },
    { id: 'party', header: t('defaultParty'), accessor: party, cell: (r) => <span className="break-words">{party(r)}</span> },
    { id: 'visits', header: t('visits'), sortable: true, align: 'end', accessor: (r) => r.visits, cell: (r) => r.visits },
    { id: 'last_seen', header: t('lastSeen'), sortable: true, accessor: (r) => String(r.lastSeenAt ?? ''), cell: (r) => (r.lastSeenAt ? format.dateTime(new Date(r.lastSeenAt), { dateStyle: 'medium', timeStyle: 'short' }) : '') },
    { id: 'notes', header: t('notes'), accessor: (r) => r.notes ?? '', cell: (r) => <span className="break-words">{r.notes}</span> },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={canEdit ? <Button size="lg" onClick={() => setEditing(null)}><Plus aria-hidden="true" className="size-5" />{t('add')}</Button> : null}
      />
      <FilterBar
        search={<SearchInput value={q} onValueChange={(v) => { setQ(v); setPage(1); }} placeholder={t('search')} label={t('search')} />}
        activeCount={partyId ? 1 : 0}
        onReset={() => { setParty(null); setPage(1); }}
      >
        <Combobox value={partyId} onValueChange={(v) => { setParty(v); setPage(1); }} options={parties} placeholder={t('defaultParty')} aria-label={t('defaultParty')} />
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
        emptyState={<EmptyState title={q.trim() || partyId ? t('noMatch') : t('empty')} />}
        layout="auto"
        rowActions={(r) => (
          <div className="flex gap-1">
            <IconButton label={t('history.action')} icon={<History aria-hidden="true" className="size-5" />} onClick={() => setHistory({ kind: 'vehicle', id: r.id, title: r.plateDisplay })} />
            {canEdit ? <IconButton label={c('edit')} icon={<Pencil aria-hidden="true" className="size-5" />} onClick={() => setEditing(r)} /> : null}
          </div>
        )}
      />
      {editing !== undefined ? <VehicleFormDialog key={editing?.id ?? 'new'} vehicle={editing} parties={parties} onClose={() => setEditing(undefined)} /> : null}
      {history ? <RegistryHistorySheet key={history.id} target={history} parties={parties} onClose={() => setHistory(null)} /> : null}
    </div>
  );
}
