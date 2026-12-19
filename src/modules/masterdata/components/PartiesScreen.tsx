'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Pencil, Plus, Power } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button, DataTable, FilterBar, IconButton, PageHeader, SearchInput, Select, StatusPill, Tabs, TabsList, TabsTrigger, toast, useConfirm, type DataColumn, type SortState } from '@/components/ui';
import { useCan } from '@/modules/auth/client';
import { partyTabFilter } from '../lib/screen-logic';
import { PARTY_TYPES, type PartyRecord, type PartySlim, type PartyType } from '../lib/types';
import { MasterdataTabs } from './MasterdataTabs';
import { exportUrl, fetchParties, mdKeys, setPartyActive, type PartyQuery } from './md-client';
import { PartyFormDialog } from './PartyFormDialog';
import { useLocalName, useMdError } from './use-md';

type Row = PartyRecord | PartySlim;
const SORTABLE = new Set(['code', 'name', 'type', 'updated']);
const TABS = ['all', ...PARTY_TYPES] as const;
type Tab = (typeof TABS)[number];
const isFull = (r: Row): r is PartyRecord => 'phones' in r;

export function PartiesScreen() {
  const t = useTranslations('parties');
  const ty = useTranslations('masterdata.partyTypes');
  const c = useTranslations('common');
  const locale = useLocale();
  const name = useLocalName();
  const mdError = useMdError();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const canManage = useCan('masterdata.manage');
  const params = useSearchParams();

  const [tab, setTab] = useState<Tab>('all');
  const [q, setQ] = useState(params.get('q') ?? '');
  const [status, setStatus] = useState<PartyQuery['status']>('active');
  const [sort, setSort] = useState<SortState | null>({ id: 'code', dir: 'asc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [editing, setEditing] = useState<PartyRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const query: PartyQuery = {
    q: q.trim(), type: partyTabFilter(tab), status,
    sort: (sort && SORTABLE.has(sort.id) ? sort.id : 'code') as PartyQuery['sort'], dir: sort?.dir ?? 'asc', page, pageSize,
  };
  const list = useQuery({ queryKey: mdKeys.parties(query), queryFn: () => fetchParties(query), placeholderData: keepPreviousData });

  const toggle = useMutation({
    mutationFn: (v: { id: string; active: boolean }) => setPartyActive(v.id, v.active),
    onSuccess: (_r, v) => { void qc.invalidateQueries({ queryKey: mdKeys.all }); toast({ title: v.active ? t('toast.activated') : t('toast.deactivated'), tone: 'success' }); },
    onError: (e) => toast({ title: t('toast.failed'), description: mdError(e), tone: 'danger' }),
  });
  async function askToggle(row: PartyRecord) {
    if (row.isActive && !(await confirm({ title: t('deactivate.title', { name: name(row) }), description: t('deactivate.body'), confirmLabel: t('deactivate.confirm'), tone: 'danger' }))) return;
    toggle.mutate({ id: row.id, active: !row.isActive });
  }

  const columns: DataColumn<Row>[] = [
    { id: 'code', header: t('columns.code'), mobile: 'title', hideable: false, sortable: true, accessor: (r) => r.code, cell: (r) => <span className="font-mono text-sm font-semibold break-all">{r.code}</span> },
    { id: 'name', header: t('columns.name'), sortable: true, accessor: (r) => name(r), cell: (r) => <span className="break-words font-medium">{name(r)}</span> },
    { id: 'type', header: t('columns.type'), sortable: true, accessor: (r) => r.type, cell: (r) => ty(r.type) },
    ...(canManage ? [
      { id: 'contact', header: t('columns.contact'), accessor: (r: Row) => (isFull(r) ? r.contactPerson ?? '' : ''), cell: (r: Row) => (isFull(r) ? <span className="break-words">{r.contactPerson ?? ''}</span> : null) } satisfies DataColumn<Row>,
      { id: 'phones', header: t('columns.phones'), accessor: (r: Row) => (isFull(r) ? r.phones.join(', ') : ''), cell: (r: Row) => (isFull(r) ? <span className="break-words">{r.phones.join(', ')}</span> : null) } satisfies DataColumn<Row>,
    ] : []),
    { id: 'status', header: t('columns.status'), accessor: (r) => (r.isActive ? 1 : 0), cell: (r) => <StatusPill tone={r.isActive ? 'success' : 'neutral'}>{r.isActive ? c('states.active') : c('states.inactive')}</StatusPill> },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('page.title')}
        description={t('page.description')}
        actions={(
          <div className="flex flex-wrap gap-2">
            {canManage ? <Button variant="outline" onClick={() => window.location.assign(exportUrl('parties', locale))}><Download aria-hidden="true" className="size-5" />{c('actions.export')}</Button> : null}
            {canManage ? <Button onClick={() => { setEditing(null); setFormOpen(true); }}><Plus aria-hidden="true" className="size-5" />{t('page.new')}</Button> : null}
          </div>
        )}
      />
      <MasterdataTabs />
      <Tabs value={tab} onValueChange={(v) => { setTab(v as Tab); setPage(1); }}>
        <TabsList aria-label={t('page.typeTabs')}>
          {TABS.map((v) => <TabsTrigger key={v} value={v}>{v === 'all' ? c('states.all') : ty(v)}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      <FilterBar
        search={<SearchInput value={q} onValueChange={(v) => { setQ(v); setPage(1); }} placeholder={t('page.searchPlaceholder')} label={t('page.search')} />}
        activeCount={status !== 'active' ? 1 : 0}
        onReset={() => { setStatus('active'); setPage(1); }}
      >
        <Select value={status} onValueChange={(v) => { setStatus(v as PartyQuery['status']); setPage(1); }} aria-label={t('columns.status')} options={[{ value: 'active', label: c('states.active') }, { value: 'inactive', label: c('states.inactive') }, { value: 'all', label: c('states.all') }]} />
      </FilterBar>
      <DataTable
        manual
        label={t('page.tableLabel')}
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
        error={list.isError ? t('page.loadError') : undefined}
        onRetry={() => void list.refetch()}
        layout="auto"
        rowActions={canManage ? (r) => (isFull(r) ? (
          <div className="flex gap-1">
            <IconButton label={c('actions.edit')} onClick={() => { setEditing(r); setFormOpen(true); }} icon={<Pencil aria-hidden="true" className="size-5" />} />
            <IconButton label={r.isActive ? t('deactivate.action') : t('activate')} onClick={() => void askToggle(r)} icon={<Power aria-hidden="true" className="size-5" />} />
          </div>
        ) : null) : undefined}
      />
      {canManage ? (
        <PartyFormDialog
          open={formOpen} onOpenChange={setFormOpen} party={editing} defaultType={(partyTabFilter(tab) ?? 'supplier') as PartyType}
          onSaved={(saved, created) => { void qc.invalidateQueries({ queryKey: mdKeys.all }); toast({ title: created ? t('toast.created', { name: name(saved) }) : t('toast.updated', { name: name(saved) }), tone: 'success' }); }}
        />
      ) : null}
    </div>
  );
}
