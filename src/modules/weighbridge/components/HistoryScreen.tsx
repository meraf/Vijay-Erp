'use client';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, Card, CardContent, Checkbox, EmptyState, PageHeader, Pagination, Skeleton, toast } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { ApiError, apiFetch } from '@/lib/api/client';
import { useSessionUser } from '@/modules/auth/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { localizedName, type Names } from '@/modules/masterdata/lib/names';
import { PrintButton } from '@/modules/print/client';
import { PRINT_ENTITY } from '../lib/print';
import { BULK_LIMIT } from '../lib/report-logic';

const FIELD = 'min-h-11 w-full rounded-md border border-border bg-transparent px-3';
interface Row {
  id: string; reportNo: string; type: 'buy' | 'sell'; partyNames: Names; plate: string | null; netKg: string | null; closedAt: string; prints: number;
  documents: { id: string; locale: string; version: number }[];
}
const EMPTY = { q: '', type: '', from: '', to: '', party: '', material: '', operator: '', corrections: '', sort: 'closed_at' };
interface Option { id: string; code: string | null; names: Names | null; name: string | null }
interface Options { parties: Option[]; items: Option[]; operators: Option[] }

export function HistoryScreen({ canPrint, canReprint }: { canPrint: boolean; canReprint: boolean }) {
  const t = useTranslations('wb_history');
  const tw = useTranslations('weighbridge');
  const tl = useTranslations('lang');
  const te = useTranslations('errors');
  const locale = useLocale();
  const format = useFormatter();
  const errorText = useApiErrorText();
  const userId = useSessionUser()?.id ?? '';
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [issue, setIssue] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // A new filter clears the selection, so nothing stays chosen out of sight.
  const set = (key: keyof typeof EMPTY, value: string) => { setFilters({ ...filters, [key]: value }); setPage(1); setSelected([]); };
  const options = useQuery({ queryKey: ['weighbridge', 'history', 'options'], queryFn: () => apiFetch<Options>('/api/weighbridge/history/options') });
  const optionLabel = (o: Option) => (o.names ? localizedName({ names: o.names }, locale as never) : o.name ?? '') + (o.code ? ` (${o.code})` : '');
  const query = new URLSearchParams(Object.entries({ ...filters, page: String(page), pageSize: String(pageSize) }).filter(([, v]) => v)).toString();
  const found = useQuery({ queryKey: ['weighbridge', 'history', query], queryFn: () => apiFetch<{ rows: Row[]; total: number }>(`/api/weighbridge/history?${query}`) });

  const fail = async (response: Response) => {
    const error = ((await response.json().catch(() => null)) as { error?: { code?: string; params?: Record<string, unknown> } } | null)?.error;
    const code = error?.code ?? 'server_error';
    const title = tw.has(`errors.${code}` as never) ? tw(`errors.${code}` as never, (error?.params ?? {}) as never) : errorText(new ApiError(code, error?.params ?? {}, response.status)).message;
    toast({ title, tone: 'danger' });
  };

  const save = async (request: () => Promise<Response>, name: string) => {
    try {
      const response = await request();
      if (!response.ok) { await fail(response); return false; }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      void found.refetch();
      return true;
    } catch {
      toast({ title: te('network_error'), tone: 'danger' });
      return false;
    }
  };

  const exportRecords = (file: 'xlsx' | 'csv') => {
    const { sort: _sort, ...rest } = filters;
    const params = new URLSearchParams(Object.entries({ format: file, ...rest }).filter(([, v]) => v));
    return save(() => fetch(`/api/reports/weighbridge.records/export?${params}`, { credentials: 'same-origin' }), `weighbridge-records.${file}`);
  };

  const download = (id: string) => save(() => fetch(`/api/weighbridge/documents/${id}`, { credentials: 'same-origin' }), `weighbridge-${id}.pdf`);

  const downloadSelected = async (file: 'pdf' | 'zip') => {
    setBusy(true);
    const done = await save(() => fetch('/api/weighbridge/history/bulk', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: selected, format: file, locale }),
    }), `weighbridge-reports.${file}`);
    if (done) setSelected([]);
    setBusy(false);
  };

  const selectable = canPrint ? (found.data?.rows ?? []).filter((row) => row.prints === 0 || canReprint).map((row) => row.id) : [];
  const allSelected = selectable.length > 0 && selectable.every((id) => selected.includes(id));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} />
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
        <input type="search" className={`${FIELD} lg:col-span-2`} value={filters.q} onChange={(e) => set('q', e.target.value)} placeholder={t('search')} aria-label={t('search')} />
        <select className={FIELD} value={filters.type} onChange={(e) => set('type', e.target.value)} aria-label={tw('columns.type')}>
          <option value="">{t('allTypes')}</option>
          <option value="buy">{tw('type.buy')}</option>
          <option value="sell">{tw('type.sell')}</option>
        </select>
        <input type="date" className={FIELD} value={filters.from} onChange={(e) => set('from', e.target.value)} aria-label={t('from')} title={t('from')} />
        <input type="date" className={FIELD} value={filters.to} onChange={(e) => set('to', e.target.value)} aria-label={t('to')} title={t('to')} />
        {(['party', 'material', 'operator'] as const).map((key) => (
          <select key={key} className={`${FIELD} lg:col-span-2`} value={filters[key]} onChange={(e) => set(key, e.target.value)} aria-label={t(`${key}.label`)} disabled={options.isPending}>
            <option value="">{t(`${key}.all`)}</option>
            {(options.data?.[key === 'party' ? 'parties' : key === 'material' ? 'items' : 'operators'] ?? []).map((o) => <option key={o.id} value={o.id}>{optionLabel(o)}</option>)}
          </select>
        ))}
        <select className={`${FIELD} lg:col-span-2`} value={filters.corrections} onChange={(e) => set('corrections', e.target.value)} aria-label={t('corrections.label')}>
          <option value="">{t('corrections.all')}</option>
          <option value="true">{t('corrections.with')}</option>
          <option value="false">{t('corrections.without')}</option>
        </select>
        <select className={FIELD} value={filters.sort} onChange={(e) => set('sort', e.target.value)} aria-label={t('sort')}>
          <option value="closed_at">{t('sortDate')}</option>
          <option value="report_no">{t('sortReport')}</option>
          <option value="net_kg">{t('sortNet')}</option>
        </select>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => void exportRecords('xlsx')}><Download className="size-5" aria-hidden />{t('export.excel')}</Button>
        <Button variant="outline" onClick={() => void exportRecords('csv')}><Download className="size-5" aria-hidden />{t('export.csv')}</Button>
        <Button asChild variant="ghost"><Link href="/reports">{t('export.more')}</Link></Button>
      </div>
      {options.isError ? <p role="alert" className="text-sm text-danger">{errorText(options.error).message}</p> : null}
      {found.isPending ? <Skeleton className="h-48 w-full" />
        : found.isError ? <EmptyState title={errorText(found.error).message} action={<Button onClick={() => void found.refetch()}>{t('retry')}</Button>} />
        : !found.data.rows.length ? <EmptyState title={t('empty')} />
        : (
          <>
            <p aria-live="polite">{t('count', { count: found.data.total })}</p>
            {canPrint ? (
              <div className="flex flex-col gap-2 rounded-md border border-border p-3">
                <Checkbox label={t('bulk.selectPage')} checked={allSelected ? true : selected.length ? 'indeterminate' : false} disabled={!selectable.length || busy}
                  onCheckedChange={(on) => setSelected(on ? [...new Set([...selected, ...selectable])].slice(0, BULK_LIMIT) : selected.filter((id) => !selectable.includes(id)))} />
                <p aria-live="polite" className="text-sm text-muted-foreground">{t('bulk.selected', { count: selected.length, limit: BULK_LIMIT })}</p>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => void downloadSelected('pdf')} disabled={!selected.length || busy}>{t('bulk.pdf')}</Button>
                  <Button variant="outline" onClick={() => void downloadSelected('zip')} disabled={!selected.length || busy}>{t('bulk.zip')}</Button>
                  {selected.length ? <Button variant="ghost" onClick={() => setSelected([])} disabled={busy}>{t('bulk.clear')}</Button> : null}
                </div>
                {busy ? <p role="status" className="text-sm">{t('bulk.preparing')}</p> : null}
              </div>
            ) : null}
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {found.data.rows.map((row) => (
                <li key={row.id}>
                  <Card><CardContent className="space-y-2 break-words p-4">
                    <Link href={`/weighbridge/transactions/${row.id}`} className="inline-flex min-h-11 items-center text-xl font-bold underline-offset-4 hover:underline">{row.reportNo}</Link>
                    {canPrint ? (
                      <Checkbox label={t('bulk.select', { reportNo: row.reportNo })} checked={selected.includes(row.id)}
                        description={row.prints > 0 && !canReprint ? t('bulk.printedAlready') : undefined}
                        disabled={busy || (row.prints > 0 && !canReprint) || (!selected.includes(row.id) && selected.length >= BULK_LIMIT)}
                        onCheckedChange={(on) => setSelected(on ? [...selected, row.id] : selected.filter((id) => id !== row.id))} />
                    ) : null}
                    <p>{row.plate ?? '-'} · {tw(`type.${row.type}`)}</p>
                    <p>{localizedName({ names: row.partyNames }, locale as never)}</p>
                    <p className="text-sm">{format.dateTime(new Date(row.closedAt), { dateStyle: 'medium', timeStyle: 'short' })}</p>
                    {row.netKg ? <p className="font-semibold">{t('net', { weight: row.netKg })}</p> : null}
                    <p className="text-sm text-muted-foreground">{t('printed', { count: row.prints })}</p>
                    {canPrint && (row.prints === 0 || canReprint) ? (
                      <PrintButton label={t('print')} title={row.reportNo} userId={userId} entityType={PRINT_ENTITY.full} entityId={row.id}
                        documentUrl={`/api/weighbridge/transactions/${row.id}/report?kind=full&issue=${issue}`}
                        onIssued={() => { setIssue((n) => n + 1); void found.refetch(); }} />
                    ) : null}
                    {row.documents.length ? (
                      <ul className="flex flex-wrap gap-2" aria-label={t('versions')}>
                        {row.documents.map((d) => (
                          <li key={d.id}>
                            <Button variant="ghost" onClick={() => void download(d.id)}>
                              <Download className="size-5" aria-hidden />{t('version', { language: tl(`names.${d.locale}` as never), version: d.version })}
                            </Button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </CardContent></Card>
                </li>
              ))}
            </ul>
            <Pagination page={page} pageSize={pageSize} total={found.data.total} onPageChange={setPage} onPageSizeChange={(n) => { setPageSize(n); setPage(1); }} />
          </>
        )}
    </div>
  );
}
