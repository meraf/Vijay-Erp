'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Pencil, Plus, Power } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Button, DataTable, FilterBar, IconButton, PageHeader, SearchInput, Select, StatusPill, Tabs, TabsList, TabsTrigger, toast, useConfirm, type DataColumn, type SortState } from '@/components/ui';
import { useCan } from '@/modules/auth/client';
import { itemTabFilter, ITEM_TABS, type ItemTab } from '../lib/screen-logic';
import type { ItemRecord } from '../lib/types';
import { ItemFormDialog } from './ItemFormDialog';
import { MasterdataTabs } from './MasterdataTabs';
import { exportUrl, fetchCategories, fetchItems, fetchUnits, mdKeys, setItemActive, type ItemQuery } from './md-client';
import { useLocalName, useMdError } from './use-md';

const SORTABLE = new Set(['code', 'name', 'type', 'updated']);

export function ItemsScreen() {
  const t = useTranslations('items');
  const tOffline = useTranslations('offline');
  const ty = useTranslations('masterdata.itemTypes');
  const c = useTranslations('common');
  const locale = useLocale();
  const name = useLocalName();
  const mdError = useMdError();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const canManage = useCan('masterdata.manage');
  const params = useSearchParams();

  const [tab, setTab] = useState<ItemTab>('all');
  const [q, setQ] = useState(params.get('q') ?? '');
  const [categoryId, setCategoryId] = useState('all');
  const [status, setStatus] = useState<ItemQuery['status']>('active');
  const [sort, setSort] = useState<SortState | null>({ id: 'code', dir: 'asc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [editing, setEditing] = useState<ItemRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const query: ItemQuery = {
    q: q.trim(), type: itemTabFilter(tab), categoryId: categoryId === 'all' ? undefined : categoryId, status,
    sort: (sort && SORTABLE.has(sort.id) ? sort.id : 'code') as ItemQuery['sort'], dir: sort?.dir ?? 'asc', page, pageSize,
  };
  const list = useQuery({ queryKey: mdKeys.items(query), queryFn: () => fetchItems(query), placeholderData: keepPreviousData });
  const cats = useQuery({ queryKey: mdKeys.categories, queryFn: fetchCategories, staleTime: 60_000 });
  const units = useQuery({ queryKey: mdKeys.units, queryFn: fetchUnits, staleTime: 60_000 });
  const catName = useMemo(() => new Map((cats.data ?? []).map((x) => [x.id, name(x)])), [cats.data, name]);

  const toggle = useMutation({
    mutationFn: (v: { id: string; active: boolean }) => setItemActive(v.id, v.active),
    onSuccess: (_r, v) => { void qc.invalidateQueries({ queryKey: mdKeys.all }); toast({ title: v.active ? t('toast.activated') : t('toast.deactivated'), tone: 'success' }); },
    onError: (e) => toast({ title: t('toast.failed'), description: mdError(e), tone: 'danger' }),
  });
  async function askToggle(row: ItemRecord) {
    if (row.isActive && !(await confirm({ title: t('deactivate.title', { name: name(row) }), description: t('deactivate.body'), confirmLabel: t('deactivate.confirm'), tone: 'danger' }))) return;
    toggle.mutate({ id: row.id, active: !row.isActive });
  }

  const resetPage = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  const columns: DataColumn<ItemRecord>[] = [
    { id: 'code', header: t('columns.code'), mobile: 'title', hideable: false, sortable: true, accessor: (r) => r.code, cell: (r) => <span className="font-mono text-sm font-semibold break-all">{r.code}</span> },
    { id: 'name', header: t('columns.name'), sortable: true, accessor: (r) => name(r), cell: (r) => <span className="break-words font-medium">{name(r)}</span> },
    { id: 'type', header: t('columns.type'), sortable: true, accessor: (r) => r.type, cell: (r) => ty(r.type) },
    { id: 'category', header: t('columns.category'), accessor: (r) => (r.categoryId ? catName.get(r.categoryId) ?? '' : ''), cell: (r) => (r.categoryId ? catName.get(r.categoryId) ?? '' : '') },
    { id: 'unit', header: t('columns.unit'), accessor: (r) => r.baseUnit, cell: (r) => <span className="font-mono text-sm">{r.baseUnit}</span> },
    { id: 'minStock', header: t('columns.minStock'), align: 'end', sortType: 'decimal', accessor: (r) => r.minStock ?? '', cell: (r) => (r.minStock ? `${r.minStock} ${r.baseUnit}` : '') },
    { id: 'batch', header: t('columns.batch'), accessor: (r) => (r.batchTracked ? 1 : 0), cell: (r) => (r.batchTracked ? c('states.enabled') : '') },
    { id: 'status', header: t('columns.status'), accessor: (r) => (r.isActive ? 1 : 0), cell: (r) => <StatusPill tone={r.isActive ? 'success' : 'neutral'}>{r.isActive ? c('states.active') : c('states.inactive')}</StatusPill> },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('page.title')}
        description={t('page.description')}
        actions={(
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => window.location.assign(exportUrl('items', locale))}><Download aria-hidden="true" className="size-5" />{c('actions.export')}</Button>
            {canManage ? <Button onClick={() => { setEditing(null); setFormOpen(true); }}><Plus aria-hidden="true" className="size-5" />{t('page.new')}</Button> : null}
          </div>
        )}
      />
      <MasterdataTabs />
      <Tabs value={tab} onValueChange={(v) => { setTab(v as ItemTab); setPage(1); }}>
        <TabsList aria-label={t('page.typeTabs')}>
          {ITEM_TABS.map((v) => <TabsTrigger key={v} value={v}>{v === 'all' ? c('states.all') : ty(v)}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      <FilterBar
        search={<SearchInput value={q} onValueChange={resetPage(setQ)} placeholder={t('page.searchPlaceholder')} label={t('page.search')} />}
        activeCount={(categoryId !== 'all' ? 1 : 0) + (status !== 'active' ? 1 : 0)}
        onReset={() => { setCategoryId('all'); setStatus('active'); setPage(1); }}
      >
        <Select value={categoryId} onValueChange={resetPage(setCategoryId)} aria-label={t('columns.category')} options={[{ value: 'all', label: t('page.allCategories') }, ...(cats.data ?? []).map((x) => ({ value: x.id, label: name(x) }))]} />
        <Select value={status} onValueChange={(v) => { setStatus(v as ItemQuery['status']); setPage(1); }} aria-label={t('columns.status')} options={[{ value: 'active', label: c('states.active') }, { value: 'inactive', label: c('states.inactive') }, { value: 'all', label: c('states.all') }]} />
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
        rowActions={canManage ? (r) => (
          <div className="flex gap-1">
            <IconButton label={c('actions.edit')} onClick={() => { setEditing(r); setFormOpen(true); }} icon={<Pencil aria-hidden="true" className="size-5" />} />
            <IconButton label={r.isActive ? t('deactivate.action') : t('activate')} onClick={() => void askToggle(r)} icon={<Power aria-hidden="true" className="size-5" />} />
          </div>
        ) : undefined}
      />
      {canManage ? (
        <ItemFormDialog
          open={formOpen} onOpenChange={setFormOpen} item={editing} defaultType={itemTabFilter(tab) ?? 'raw_material'}
          categories={cats.data ?? []} units={units.data ?? []}
          onQueued={(code) => toast({ title: tOffline('saveState.device'), description: code, tone: 'info' })}
          onSaved={(saved, created) => { void qc.invalidateQueries({ queryKey: mdKeys.all }); toast({ title: created ? t('toast.created', { name: name(saved) }) : t('toast.updated', { name: name(saved) }), tone: 'success' }); }}
        />
      ) : null}
    </div>
  );
}
