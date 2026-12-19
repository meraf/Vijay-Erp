'use client';

import { ArrowDown, ArrowUp, ChevronsUpDown, Columns3, Download, TriangleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { Pagination } from './Pagination';
import { Popover, PopoverContent, PopoverTrigger } from './Popover';
import { Skeleton } from './Skeleton';
import { controlBase, controlBorder } from './styles';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './Table';
import { clampPage, nextSort, paginate, sortRows, toCsv, type CellValue, type SortState, type SortType } from './table-logic';

export interface DataColumn<T> {
  id: string;
  /** Already translated column title. Also the CSV header. */
  header: string;
  cell: (row: T) => ReactNode;
  /** Plain value used for client sorting and CSV. Without it the column cannot sort or export. */
  accessor?: (row: T) => CellValue;
  sortable?: boolean;
  /** How to compare values. Use 'decimal' for quantity strings such as "10.500". Default: guessed from the values. */
  sortType?: SortType;
  align?: 'start' | 'end' | 'center';
  /** Cards layout: 'title' is the card heading (default: the first column), 'hide' leaves the column out of cards. */
  mobile?: 'title' | 'show' | 'hide';
  /** False keeps the column always visible (not in the Columns menu). Default true. */
  hideable?: boolean;
  defaultHidden?: boolean;
  className?: string;
}

export interface DataTableProps<T> {
  /** Accessible name of the table (already translated). */
  label: string;
  columns: ReadonlyArray<DataColumn<T>>;
  rows: readonly T[];
  getRowId: (row: T) => string;
  /**
   * false (default): the table sorts and pages `rows` itself.
   * true: server-driven. `rows` is the current page, already sorted; use sort/onSortChange, page/pageSize/total and their handlers.
   */
  manual?: boolean;
  sort?: SortState | null;
  onSortChange?: (sort: SortState | null) => void;
  defaultSort?: SortState | null;
  page?: number;
  pageSize?: number;
  /** Total rows on the server (manual mode). */
  total?: number;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  defaultPageSize?: number;
  pageSizeOptions?: readonly number[];
  /** false hides the pager (client mode shows every row). */
  pagination?: boolean;
  loading?: boolean;
  /** Message when loading failed; shows an error panel with a retry button. */
  error?: ReactNode;
  onRetry?: () => void;
  /** Shown when there are no rows. A default empty state is used otherwise. */
  emptyState?: ReactNode;
  selectable?: boolean;
  selectedIds?: readonly string[];
  onSelectionChange?: (ids: string[]) => void;
  rowActions?: (row: T) => ReactNode;
  onRowClick?: (row: T) => void;
  /** 'auto' switches to cards under 640 px. */
  layout?: 'auto' | 'table' | 'cards';
  stickyHeader?: boolean;
  /** CSS max-height of the table area; the header sticks inside it. */
  maxHeight?: string;
  /** Adds an Export CSV button; the value is the file name without extension. */
  csvFilename?: string;
  /** Extra buttons next to Columns and Export. */
  toolbar?: ReactNode;
  /** Remembers the chosen columns in this browser. */
  storageKey?: string;
  className?: string;
}

const CARDS_QUERY = '(max-width: 639px)';
function subscribeCards(cb: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const mq = window.matchMedia(CARDS_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
const cardsSnapshot = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(CARDS_QUERY).matches;

const alignClass = { start: 'text-start', end: 'text-end', center: 'text-center' } as const;
const INTERACTIVE = 'button, a, input, select, textarea, label, [role="checkbox"], [role="menuitem"]';

export function DataTable<T>({
  label,
  columns,
  rows,
  getRowId,
  manual = false,
  sort: sortProp,
  onSortChange,
  defaultSort = null,
  page: pageProp,
  pageSize: pageSizeProp,
  total: totalProp,
  onPageChange,
  onPageSizeChange,
  defaultPageSize = 25,
  pageSizeOptions,
  pagination = true,
  loading = false,
  error,
  onRetry,
  emptyState,
  selectable = false,
  selectedIds,
  onSelectionChange,
  rowActions,
  onRowClick,
  layout = 'auto',
  stickyHeader = true,
  maxHeight,
  csvFilename,
  toolbar,
  storageKey,
  className,
}: DataTableProps<T>) {
  const t = useTranslations('ui');
  const locale = useLocale();
  const isNarrow = useSyncExternalStore(subscribeCards, cardsSnapshot, () => false);
  const cards = layout === 'cards' || (layout === 'auto' && isNarrow);

  const [innerSort, setInnerSort] = useState<SortState | null>(defaultSort);
  const [innerPage, setInnerPage] = useState(1);
  const [innerSize, setInnerSize] = useState(defaultPageSize);
  const [innerSelected, setInnerSelected] = useState<string[]>([]);
  const [hidden, setHidden] = useState<string[]>(() => columns.filter((c) => c.defaultHidden).map((c) => c.id));

  useEffect(() => {
    if (!storageKey) return;
    try {
      const raw = window.localStorage.getItem(`datatable:${storageKey}`);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) setHidden(parsed.filter((x): x is string => typeof x === 'string'));
      }
    } catch {
      /* storage unavailable: keep defaults */
    }
  }, [storageKey]);

  const sort = sortProp !== undefined ? sortProp : innerSort;
  const pageSize = pageSizeProp ?? innerSize;
  const selected = selectedIds ?? innerSelected;

  const visibleColumns = useMemo(() => columns.filter((c) => c.hideable === false || !hidden.includes(c.id)), [columns, hidden]);
  const sortColumn = sort ? columns.find((c) => c.id === sort.id) : undefined;

  const sortedAll = useMemo(() => {
    if (manual || !sort || !sortColumn?.accessor) return rows;
    return sortRows(rows, sortColumn.accessor, sort.dir, sortColumn.sortType, locale);
  }, [manual, rows, sort, sortColumn, locale]);

  const total = manual ? (totalProp ?? rows.length) : sortedAll.length;
  const page = clampPage(pageProp ?? innerPage, total, pageSize);
  const shown = useMemo(() => (manual || !pagination ? sortedAll : paginate(sortedAll, page, pageSize)), [manual, pagination, sortedAll, page, pageSize]);

  const changeSort = (id: string) => {
    const next = nextSort(sort, id);
    if (sortProp === undefined) setInnerSort(next);
    if (!manual) setInnerPage(1);
    onSortChange?.(next);
  };
  const changePage = (p: number) => {
    setInnerPage(p);
    onPageChange?.(p);
  };
  const changeSize = (n: number) => {
    setInnerSize(n);
    setInnerPage(1);
    onPageSizeChange?.(n);
    onPageChange?.(1);
  };
  const setSelection = (ids: string[]) => {
    if (selectedIds === undefined) setInnerSelected(ids);
    onSelectionChange?.(ids);
  };

  const pageIds = shown.map(getRowId);
  const selectedOnPage = pageIds.filter((id) => selected.includes(id)).length;
  const allOnPage = pageIds.length > 0 && selectedOnPage === pageIds.length;
  const toggleAll = () => setSelection(allOnPage ? selected.filter((id) => !pageIds.includes(id)) : Array.from(new Set([...selected, ...pageIds])));
  const toggleRow = (id: string) => setSelection(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  const toggleColumn = (id: string) => {
    setHidden((current) => {
      const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
      if (storageKey) {
        try {
          window.localStorage.setItem(`datatable:${storageKey}`, JSON.stringify(next));
        } catch {
          /* ignore */
        }
      }
      return next;
    });
  };

  const exportCsv = useCallback(() => {
    const cols = visibleColumns.filter((c) => c.accessor);
    const source = manual ? shown : sortedAll;
    const text = toCsv(cols.map((c) => c.header), source.map((row) => cols.map((c) => c.accessor!(row))));
    const url = URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${csvFilename ?? 'export'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }, [visibleColumns, manual, shown, sortedAll, csvFilename]);

  const hideable = columns.filter((c) => c.hideable !== false);
  const sortable = columns.filter((c) => c.sortable && (manual || c.accessor));
  const showToolbar = hideable.length > 1 || Boolean(csvFilename) || Boolean(toolbar) || (cards && sortable.length > 0);
  const hasRows = shown.length > 0;

  const rowClick = (row: T) => (e: MouseEvent) => {
    if (!onRowClick || (e.target as HTMLElement).closest(INTERACTIVE)) return;
    onRowClick(row);
  };
  const rowKey = (row: T) => (e: KeyboardEvent) => {
    if (onRowClick && e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      onRowClick(row);
    }
  };

  const selectBox = (id: string) => (
    <label className="inline-flex min-h-touch min-w-touch cursor-pointer items-center justify-center">
      <input type="checkbox" className="size-5 accent-primary" aria-label={t('table.selectRow')} checked={selected.includes(id)} onChange={() => toggleRow(id)} />
    </label>
  );

  let body: ReactNode;
  if (error) {
    body = (
      <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-danger/40 bg-danger-soft px-6 py-10 text-center">
        <TriangleAlert aria-hidden="true" className="size-8 text-danger" />
        <p className="text-lg font-semibold">{t('table.errorTitle')}</p>
        <p className="max-w-md text-base text-muted-foreground">{error}</p>
        {onRetry ? (
          <Button variant="outline" onClick={onRetry}>
            {t('table.retry')}
          </Button>
        ) : null}
      </div>
    );
  } else if (loading && !hasRows) {
    body = (
      <div role="status" aria-label={t('table.loading')} className="flex flex-col gap-2">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    );
  } else if (!hasRows) {
    body = emptyState ?? <EmptyState title={t('table.emptyTitle')} description={t('table.emptyDescription')} />;
  } else if (cards) {
    const titleCol = visibleColumns.find((c) => c.mobile === 'title') ?? visibleColumns.find((c) => c.mobile !== 'hide');
    const detail = visibleColumns.filter((c) => c !== titleCol && c.mobile !== 'hide');
    body = (
      <ul aria-label={label} className={cn('flex flex-col gap-3', loading && 'opacity-60')}>
        {shown.map((row) => {
          const id = getRowId(row);
          return (
            <li
              key={id}
              data-selected={selected.includes(id) || undefined}
              tabIndex={onRowClick ? 0 : undefined}
              onClick={rowClick(row)}
              onKeyDown={rowKey(row)}
              className={cn('rounded-lg border border-border bg-card p-3 shadow-sm data-[selected]:border-primary data-[selected]:bg-primary-soft', onRowClick && 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
            >
              <div className="flex items-start gap-2">
                {selectable ? selectBox(id) : null}
                <div className="min-w-0 flex-1 break-words text-lg font-semibold">{titleCol?.cell(row)}</div>
              </div>
              {detail.length > 0 ? (
                <dl className="mt-2 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-1.5 text-base">
                  {detail.map((c) => (
                    <div key={c.id} className="contents">
                      <dt className="break-words text-sm text-muted-foreground">{c.header}</dt>
                      <dd className="min-w-0 break-words">{c.cell(row)}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {rowActions ? <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-border pt-2">{rowActions(row)}</div> : null}
            </li>
          );
        })}
      </ul>
    );
  } else {
    body = (
      <Table aria-label={label} aria-busy={loading || undefined} containerClassName={cn(loading && 'opacity-60')} containerStyle={maxHeight ? { maxHeight } : undefined}>
        <TableHeader>
          <TableRow className="border-b">
            {selectable ? (
              <TableHead sticky={stickyHeader} className="w-12 px-1">
                <label className="inline-flex min-h-touch min-w-touch cursor-pointer items-center justify-center">
                  <input
                    type="checkbox"
                    className="size-5 accent-primary"
                    aria-label={t('table.selectAll')}
                    checked={allOnPage}
                    ref={(el) => {
                      if (el) el.indeterminate = selectedOnPage > 0 && !allOnPage;
                    }}
                    onChange={toggleAll}
                  />
                </label>
              </TableHead>
            ) : null}
            {visibleColumns.map((c) => {
              const canSort = Boolean(c.sortable && (manual || c.accessor));
              const active = sort?.id === c.id ? sort.dir : null;
              return (
                <TableHead
                  key={c.id}
                  sticky={stickyHeader}
                  aria-sort={active ? (active === 'asc' ? 'ascending' : 'descending') : canSort ? 'none' : undefined}
                  className={cn(alignClass[c.align ?? 'start'], c.className)}
                >
                  {canSort ? (
                    <button
                      type="button"
                      onClick={() => changeSort(c.id)}
                      aria-label={t('table.sortColumn', { column: c.header })}
                      className={cn('-mx-2 inline-flex min-h-touch items-center gap-1.5 rounded-md px-2 font-semibold hover:bg-background/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', c.align === 'end' && 'flex-row-reverse')}
                    >
                      <span>{c.header}</span>
                      {active === 'asc' ? <ArrowUp aria-hidden="true" className="size-4" /> : active === 'desc' ? <ArrowDown aria-hidden="true" className="size-4" /> : <ChevronsUpDown aria-hidden="true" className="size-4 opacity-50" />}
                    </button>
                  ) : (
                    c.header
                  )}
                </TableHead>
              );
            })}
            {rowActions ? (
              <TableHead sticky={stickyHeader} className="text-end">
                <span className="sr-only">{t('table.actions')}</span>
              </TableHead>
            ) : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((row) => {
            const id = getRowId(row);
            return (
              <TableRow
                key={id}
                data-selected={selected.includes(id) || undefined}
                tabIndex={onRowClick ? 0 : undefined}
                onClick={rowClick(row)}
                onKeyDown={rowKey(row)}
                className={cn(onRowClick && 'cursor-pointer hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring')}
              >
                {selectable ? <TableCell className="w-12 px-1">{selectBox(id)}</TableCell> : null}
                {visibleColumns.map((c) => (
                  <TableCell key={c.id} className={cn(alignClass[c.align ?? 'start'], c.align === 'end' && 'tabular-nums', c.className)}>
                    {c.cell(row)}
                  </TableCell>
                ))}
                {rowActions ? (
                  <TableCell className="text-end">
                    <div className="flex justify-end gap-1">{rowActions(row)}</div>
                  </TableCell>
                ) : null}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    );
  }

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {selected.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md bg-primary-soft px-3 py-2 text-sm font-medium" role="status">
          <span>{t('table.selected', { count: selected.length })}</span>
          <Button size="sm" variant="ghost" onClick={() => setSelection([])}>
            {t('table.clearSelection')}
          </Button>
        </div>
      ) : null}
      {showToolbar ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {cards && sortable.length > 0 ? (
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <select
                aria-label={t('table.sortBy')}
                className={cn(controlBase, controlBorder(false), 'min-w-0 flex-1 py-0')}
                value={sort?.id ?? ''}
                onChange={(e) => {
                  const id = e.target.value;
                  const next = id ? { id, dir: sort?.dir ?? ('asc' as const) } : null;
                  if (sortProp === undefined) setInnerSort(next);
                  onSortChange?.(next);
                }}
              >
                <option value="">{t('table.noSort')}</option>
                {sortable.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.header}
                  </option>
                ))}
              </select>
              <select
                aria-label={t('table.sortDirection')}
                className={cn(controlBase, controlBorder(false), 'w-auto py-0')}
                value={sort?.dir ?? 'asc'}
                disabled={!sort}
                onChange={(e) => {
                  if (!sort) return;
                  const next = { id: sort.id, dir: e.target.value === 'desc' ? ('desc' as const) : ('asc' as const) };
                  if (sortProp === undefined) setInnerSort(next);
                  onSortChange?.(next);
                }}
              >
                <option value="asc">{t('table.ascending')}</option>
                <option value="desc">{t('table.descending')}</option>
              </select>
            </div>
          ) : null}
          {toolbar}
          {hideable.length > 1 ? (
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" aria-label={t('table.columnsMenu')}>
                  <Columns3 aria-hidden="true" className="size-4" />
                  {t('table.columns')}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64">
                <ul className="flex flex-col">
                  {hideable.map((c) => (
                    <li key={c.id}>
                      <label className="flex min-h-touch cursor-pointer items-center gap-3 px-1">
                        <input type="checkbox" className="size-5 accent-primary" checked={!hidden.includes(c.id)} onChange={() => toggleColumn(c.id)} />
                        <span className="break-words text-base">{c.header}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </PopoverContent>
            </Popover>
          ) : null}
          {csvFilename ? (
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={!hasRows}>
              <Download aria-hidden="true" className="size-4" />
              {t('table.exportCsv')}
            </Button>
          ) : null}
        </div>
      ) : null}
      <div>{body}</div>
      {pagination && !error && total > 0 ? (
        <Pagination page={page} pageSize={pageSize} total={total} onPageChange={changePage} onPageSizeChange={changeSize} pageSizeOptions={pageSizeOptions} />
      ) : null}
    </div>
  );
}
