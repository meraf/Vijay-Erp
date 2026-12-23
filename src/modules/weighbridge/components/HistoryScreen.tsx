'use client';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, Card, CardContent, EmptyState, PageHeader, Pagination, Skeleton, toast } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import { useSessionUser } from '@/modules/auth/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { localizedName, type Names } from '@/modules/masterdata/lib/names';
import { PrintButton } from '@/modules/print/client';
import { PRINT_ENTITY } from '../lib/print';

const FIELD = 'min-h-11 w-full rounded-md border border-border bg-transparent px-3';
interface Row {
  id: string; reportNo: string; type: 'buy' | 'sell'; partyNames: Names; plate: string | null; netKg: string | null; closedAt: string; prints: number;
  documents: { id: string; locale: string; version: number }[];
}
const EMPTY = { q: '', type: '', from: '', to: '', sort: 'closed_at' };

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
  const set = (key: keyof typeof EMPTY, value: string) => { setFilters({ ...filters, [key]: value }); setPage(1); };
  const query = new URLSearchParams(Object.entries({ ...filters, page: String(page), pageSize: String(pageSize) }).filter(([, v]) => v)).toString();
  const found = useQuery({ queryKey: ['weighbridge', 'history', query], queryFn: () => apiFetch<{ rows: Row[]; total: number }>(`/api/weighbridge/history?${query}`) });

  const download = async (id: string) => {
    try {
      const response = await fetch(`/api/weighbridge/documents/${id}`, { credentials: 'same-origin' });
      if (!response.ok) {
        const code = ((await response.json().catch(() => null)) as { error?: { code?: string } } | null)?.error?.code ?? 'server_error';
        toast({ title: te.has(code as never) ? te(code as never) : te('server_error'), tone: 'danger' });
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `weighbridge-${id}.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      void found.refetch();
    } catch {
      toast({ title: te('network_error'), tone: 'danger' });
    }
  };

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
        <select className={FIELD} value={filters.sort} onChange={(e) => set('sort', e.target.value)} aria-label={t('sort')}>
          <option value="closed_at">{t('sortDate')}</option>
          <option value="report_no">{t('sortReport')}</option>
          <option value="net_kg">{t('sortNet')}</option>
        </select>
      </div>
      {found.isPending ? <Skeleton className="h-48 w-full" />
        : found.isError ? <EmptyState title={errorText(found.error).message} action={<Button onClick={() => void found.refetch()}>{t('retry')}</Button>} />
        : !found.data.rows.length ? <EmptyState title={t('empty')} />
        : (
          <>
            <p aria-live="polite">{t('count', { count: found.data.total })}</p>
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {found.data.rows.map((row) => (
                <li key={row.id}>
                  <Card><CardContent className="space-y-2 break-words p-4">
                    <Link href={`/weighbridge/transactions/${row.id}`} className="inline-flex min-h-11 items-center text-xl font-bold underline-offset-4 hover:underline">{row.reportNo}</Link>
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
