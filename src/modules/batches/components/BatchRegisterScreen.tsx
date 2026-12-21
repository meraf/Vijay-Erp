'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronRight, Plus, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Button, Combobox, DataTable, DateField, FilterBar, IconButton, PageHeader, SearchInput, Select, type DataColumn, type SortState } from '@/components/ui';
import { Link, useRouter } from '@/i18n/navigation';
import { useCan } from '@/modules/auth/client';
import { useItems } from '@/modules/inventory/components/pickers';
import { BATCH_STATUSES, type BatchStatus } from '../lib/types';
import { batKeys, fetchBatches, type BatchListPage, type BatchView, type ListParams } from './batches-client';
import { BatchStatusPill } from './BatchStatusPill';
import { NewBatchDialog } from './NewBatchDialog';
import { useDateTime, useNameOf } from './use-bat';

const SORTABLE: Record<string, ListParams['sort']> = { batchNo: 'batch_no', date: 'production_date' };

/** Batch register: filters by status, product and date; a table on desktop, cards on phones (DataTable `layout="auto"`). */
/** `initial` is the first page of the default register, fetched on the server so the screen shows data on first paint. */
export function BatchRegisterScreen({ initial }: { initial?: BatchListPage }) {
  const t = useTranslations('bat.register');
  const ts = useTranslations('batches.status');
  const c = useTranslations('common');
  const name = useNameOf();
  const when = useDateTime();
  const router = useRouter();
  const canCreate = useCan('batches.create');
  const canTrace = useCan('batches.trace');
  const { items } = useItems(['finished_product']);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'all' | BatchStatus>('all');
  const [product, setProduct] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState<SortState | null>({ id: 'date', dir: 'desc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [creating, setCreating] = useState(false);

  const query: ListParams = {
    search: q.trim(), status: status === 'all' ? [] : [status], productItemId: product, from, to,
    sort: sort && SORTABLE[sort.id] ? SORTABLE[sort.id]! : 'production_date', dir: sort?.dir ?? 'desc', page, pageSize,
  };
  const isDefaultView = !query.search && query.status.length === 0 && !query.productItemId && !query.from && !query.to && query.sort === 'production_date' && query.dir === 'desc' && query.page === 1 && query.pageSize === 25;
  const list = useQuery({ queryKey: batKeys.list(query), queryFn: () => fetchBatches(query), placeholderData: keepPreviousData, refetchInterval: 60_000, ...(initial && isDefaultView ? { initialData: initial } : {}) });
  const reset1 = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  const active = (status !== 'all' ? 1 : 0) + (product ? 1 : 0) + (from ? 1 : 0) + (to ? 1 : 0);
  const statusOptions = useMemo(() => [{ value: 'all', label: c('states.all') }, ...BATCH_STATUSES.map((s) => ({ value: s, label: ts(s) }))], [c, ts]);

  const columns: DataColumn<BatchView>[] = [
    { id: 'batchNo', header: t('columns.batchNo'), mobile: 'title', hideable: false, sortable: true, accessor: (r) => r.batchNo, cell: (r) => <Link href={`/batches/${r.id}`} className="break-all font-mono text-sm font-semibold underline-offset-4 hover:underline">{r.batchNo}</Link> },
    { id: 'product', header: t('columns.product'), accessor: (r) => name(r.product), cell: (r) => <span className="break-words font-medium">{r.product.code} · {name(r.product)}</span> },
    { id: 'status', header: t('columns.status'), accessor: (r) => r.status, cell: (r) => <BatchStatusPill status={r.status} /> },
    { id: 'date', header: t('columns.date'), sortable: true, accessor: (r) => r.productionDate, cell: (r) => when(r.productionDate, false) },
    { id: 'shift', header: t('columns.shift'), accessor: (r) => r.shiftKey ?? '', cell: (r) => r.shiftKey ?? '' },
    { id: 'heat', header: t('columns.heat'), accessor: (r) => r.heatNumber ?? '', cell: (r) => r.heatNumber ?? '' },
    { id: 'produced', header: t('columns.produced'), align: 'end', sortType: 'decimal', accessor: (r) => r.producedQtyBase, cell: (r) => <span className="tabular-nums">{r.producedQtyBase} {r.product.baseUnit}</span> },
    { id: 'pieces', header: t('columns.pieces'), align: 'end', accessor: (r) => r.pieces, cell: (r) => <span className="tabular-nums">{r.pieces}</span>, defaultHidden: true },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={(
          <div className="flex flex-wrap gap-2">
            {canCreate ? <Button size="lg" onClick={() => setCreating(true)}><Plus aria-hidden="true" className="size-5" />{t('new')}</Button> : null}
            {canTrace ? <Button size="lg" variant="outline" asChild><Link href="/batches/trace"><Search aria-hidden="true" className="size-5" />{t('trace')}</Link></Button> : null}
          </div>
        )}
      />
      <FilterBar
        search={<SearchInput value={q} onValueChange={reset1(setQ)} placeholder={t('searchPlaceholder')} label={t('search')} />}
        activeCount={active}
        onReset={() => { setStatus('all'); setProduct(''); setFrom(''); setTo(''); setPage(1); }}
      >
        <Select value={status} onValueChange={(v) => { setStatus(v as 'all' | BatchStatus); setPage(1); }} aria-label={t('columns.status')} options={statusOptions} />
        <div className="min-w-56">
          <Combobox value={product || null} clearable placeholder={t('allProducts')} aria-label={t('columns.product')}
            options={items.map((i) => ({ value: i.id, label: `${i.code} · ${name(i)}` }))} onValueChange={(v) => { setProduct(v ?? ''); setPage(1); }} />
        </div>
        <DateField value={from || null} max={to || undefined} onChange={(v) => { setFrom(v ?? ''); setPage(1); }} aria-label={t('from')} />
        <DateField value={to || null} min={from || undefined} onChange={(v) => { setTo(v ?? ''); setPage(1); }} aria-label={t('to')} />
      </FilterBar>
      <DataTable
        manual
        label={t('tableLabel')}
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
        onRowClick={(r) => router.push(`/batches/${r.id}`)}
        layout="auto"
        rowActions={(r) => <IconButton label={t('open', { no: r.batchNo })} onClick={() => router.push(`/batches/${r.id}`)} icon={<ChevronRight aria-hidden="true" className="size-5" />} />}
      />
      {creating ? <NewBatchDialog open={creating} onOpenChange={setCreating} /> : null}
    </div>
  );
}
