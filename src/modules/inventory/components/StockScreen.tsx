'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AlertTriangle, BookOpen, PackagePlus, SlidersHorizontal, Truck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, DataTable, FilterBar, IconButton, PageHeader, SearchInput, SegmentedControl, Select, StatusPill, Tabs, TabsList, TabsTrigger, type DataColumn, type SortState } from '@/components/ui';
import { Link, useRouter } from '@/i18n/navigation';
import { useCan } from '@/modules/auth/client';
import { fetchStock, invKeys, type StockParams } from './inv-client';
import { STOCK_TABS, groupDigits, levelTone, showQuantity, stockTabType, type StockTab, type UnitView } from '../lib/screen-logic';
import type { StockOverview, StockRow } from '../server/queries';
import { useInvName } from './use-inv';

const SORTABLE: Record<string, StockParams['sort']> = { code: 'code', name: 'name', onHand: 'onHand', level: 'level' };

/** `initial` is the first page of the default view, fetched on the server so the screen shows data on first paint (no extra round trip). */
export function StockScreen({ initial }: { initial?: StockOverview }) {
  const t = useTranslations('inv.stock');
  const tt = useTranslations('inventory.types');
  const ts = useTranslations('inventory.stockStatus');
  const c = useTranslations('common');
  const name = useInvName();
  const router = useRouter();
  const params = useSearchParams();
  const canReceive = useCan('inventory.receive');
  const canDispatch = useCan('inventory.dispatch');
  const canAdjust = useCan('inventory.adjust');

  const [tab, setTab] = useState<StockTab>('all');
  const [q, setQ] = useState(params.get('q') ?? '');
  const [level, setLevel] = useState<StockParams['level']>('all');
  const [view, setView] = useState<UnitView>('base');
  const [sort, setSort] = useState<SortState | null>({ id: 'code', dir: 'asc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // A low-stock notification links here with ?item=<id>: go straight to that item's ledger.
  const itemParam = params.get('item');
  useEffect(() => { if (itemParam) router.replace(`/inventory/stock/${itemParam}`); }, [itemParam, router]);

  const query: StockParams = { q: q.trim(), type: stockTabType(tab), level, sort: sort && SORTABLE[sort.id] ? SORTABLE[sort.id] : 'code', dir: sort?.dir ?? 'asc', page, pageSize };
  const isDefaultView = !query.q && !query.type && query.level === 'all' && query.sort === 'code' && query.dir === 'asc' && query.page === 1 && query.pageSize === 25;
  const list = useQuery({ queryKey: invKeys.stock(query), queryFn: () => fetchStock(query), placeholderData: keepPreviousData, refetchInterval: 60_000, ...(initial && isDefaultView ? { initialData: initial } : {}) });
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  const show = (row: StockRow, qty: string) => { const s = showQuantity(qty, row.unit, view); return `${groupDigits(s.value)} ${s.unit}`; };
  const toneClass = (row: StockRow) => (row.level === 'out' ? 'text-danger' : row.level === 'low' ? 'text-warning' : '');

  const columns: DataColumn<StockRow>[] = [
    { id: 'code', header: t('columns.code'), mobile: 'title', hideable: false, sortable: true, accessor: (r) => r.code, cell: (r) => <Link href={`/inventory/stock/${r.itemId}`} className="font-mono text-sm font-semibold underline-offset-4 hover:underline break-all">{r.code}</Link> },
    { id: 'name', header: t('columns.name'), sortable: true, accessor: (r) => name(r), cell: (r) => <span className="break-words font-medium">{name(r)}</span> },
    { id: 'type', header: t('columns.type'), accessor: (r) => r.type, cell: (r) => tt(r.type as never) },
    { id: 'onHand', header: t('columns.onHand'), align: 'end', sortable: true, sortType: 'decimal', accessor: (r) => r.onHand, cell: (r) => <span className={`font-semibold tabular-nums ${toneClass(r)}`}>{show(r, r.onHand)}</span> },
    { id: 'min', header: t('columns.min'), align: 'end', sortType: 'decimal', accessor: (r) => r.min ?? '', cell: (r) => (r.min ? show(r, r.min) : '') },
    { id: 'level', header: t('columns.level'), sortable: true, accessor: (r) => r.level, cell: (r) => <StatusPill tone={levelTone(r.level)}>{ts(r.level)}</StatusPill> },
  ];
  const data = list.data;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={(
          <div className="flex flex-wrap gap-2">
            {canReceive ? <Button asChild><Link href="/inventory/receive"><PackagePlus aria-hidden="true" className="size-5" />{t('receive')}</Link></Button> : null}
            {canDispatch ? <Button variant="outline" asChild><Link href="/inventory/dispatch"><Truck aria-hidden="true" className="size-5" />{t('dispatch')}</Link></Button> : null}
            {canAdjust ? <Button variant="outline" asChild><Link href="/inventory/adjust"><SlidersHorizontal aria-hidden="true" className="size-5" />{t('adjust')}</Link></Button> : null}
          </div>
        )}
      />
      {data && (data.lowCount > 0 || data.outCount > 0) ? (
        <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-warning bg-warning-soft p-3 text-sm">
          <AlertTriangle aria-hidden="true" className="size-5 shrink-0" />
          <span className="font-semibold">{t('attention', { low: data.lowCount, out: data.outCount })}</span>
          <button type="button" className="min-h-11 font-semibold underline underline-offset-4" onClick={() => { setLevel('attention'); setPage(1); }}>{t('showAttention')}</button>
        </div>
      ) : null}
      <Tabs value={tab} onValueChange={(v) => { setTab(v as StockTab); setPage(1); }}>
        <TabsList aria-label={t('typeTabs')}>
          {STOCK_TABS.map((v) => <TabsTrigger key={v} value={v}>{v === 'all' ? c('states.all') : tt(v as never)}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      <FilterBar
        search={<SearchInput value={q} onValueChange={reset(setQ)} placeholder={t('searchPlaceholder')} label={t('search')} />}
        activeCount={level !== 'all' ? 1 : 0}
        onReset={() => { setLevel('all'); setPage(1); }}
      >
        <Select value={level} onValueChange={(v) => { setLevel(v as StockParams['level']); setPage(1); }} aria-label={t('columns.level')} options={[
          { value: 'all', label: c('states.all') }, { value: 'attention', label: t('levelAttention') }, { value: 'low', label: ts('low') }, { value: 'out', label: ts('out') }, { value: 'ok', label: ts('ok') },
        ]} />
        <SegmentedControl value={view} onValueChange={(v) => setView(v as UnitView)} aria-label={t('unitView')} options={[{ value: 'base', label: t('unitBase') }, { value: 'tonne', label: t('unitTonne') }]} />
      </FilterBar>
      <DataTable
        manual
        label={t('tableLabel')}
        columns={columns}
        rows={data?.rows ?? []}
        getRowId={(r) => r.itemId}
        sort={sort}
        onSortChange={(s) => { setSort(s); setPage(1); }}
        page={page}
        pageSize={pageSize}
        total={data?.total ?? 0}
        onPageChange={setPage}
        onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
        loading={list.isLoading}
        error={list.isError ? t('loadError') : undefined}
        onRetry={() => void list.refetch()}
        onRowClick={(r) => router.push(`/inventory/stock/${r.itemId}`)}
        layout="auto"
        rowActions={(r) => <IconButton label={t('openLedger', { code: r.code })} onClick={() => router.push(`/inventory/stock/${r.itemId}`)} icon={<BookOpen aria-hidden="true" className="size-5" />} />}
      />
    </div>
  );
}
