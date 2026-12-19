'use client';

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { Download, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useFormatter, useTimeZone, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Button, DataTable, DateField, FilterBar, Input, PageHeader, SearchInput, Select, type DataColumn } from '@/components/ui';
import { useCan } from '@/modules/auth/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { actionLabel } from '../lib/action-name';
import { dayRangeToIso } from '../lib/audit-range';
import { AuditSheet } from './AuditSheet';
import { auditKeys, emptyFilters, exportUrl, fetchAudit, fetchFacets, filterQuery, verifyAudit, type AuditFilters, type AuditRow, type VerifyResult } from './audit-client';

export function AuditScreen() {
  const t = useTranslations('audit');
  const format = useFormatter();
  const zone = useTimeZone() ?? 'UTC';
  const errorText = useApiErrorText();
  const canVerify = useCan('audit.verify');
  const canExport = useCan('audit.export');

  const [filters, setFilters] = useState<AuditFilters>(emptyFilters);
  const [selected, setSelected] = useState<AuditRow | null>(null);
  const [verdict, setVerdict] = useState<VerifyResult | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const query = useMemo(() => filterQuery(filters, dayRangeToIso(filters.from, filters.to, zone)), [filters, zone]);
  const facets = useQuery({ queryKey: auditKeys.facets, queryFn: fetchFacets, staleTime: 60_000 });
  const list = useInfiniteQuery({
    queryKey: auditKeys.list(query),
    queryFn: ({ pageParam }) => fetchAudit(query, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    placeholderData: keepPreviousData,
  });
  const rows = useMemo(() => list.data?.pages.flatMap((p) => p.rows) ?? [], [list.data]);

  const verify = useMutation({
    mutationFn: verifyAudit,
    onMutate: () => { setVerifyError(null); setVerdict(null); },
    onSuccess: setVerdict,
    onError: (error) => { const text = errorText(error); setVerifyError(text.detail ? `${text.message} ${text.detail}` : text.message); },
  });

  const patch = (next: Partial<AuditFilters>) => setFilters((f) => ({ ...f, ...next }));
  const activeCount = (filters.from ? 1 : 0) + (filters.to ? 1 : 0) + (filters.user !== 'all' ? 1 : 0) + (filters.action !== 'all' ? 1 : 0) + (filters.entityType !== 'all' ? 1 : 0) + (filters.entityId.trim() ? 1 : 0);
  const pick = (all: string, values: readonly { value: string; label: string }[]) => [{ value: 'all', label: all }, ...values];
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'medium' });

  const columns: DataColumn<AuditRow>[] = [
    { id: 'at', header: t('columns.time'), mobile: 'title', hideable: false, accessor: (r) => r.at, cell: (r) => <span className="text-sm">{when(r.at)}</span> },
    { id: 'actor', header: t('columns.user'), accessor: (r) => r.actorLabel, cell: (r) => <span className="break-words">{r.actorUserId ? r.actorLabel : t('system', { name: r.actorLabel })}</span> },
    { id: 'action', header: t('columns.action'), accessor: (r) => r.action, cell: (r) => <div className="min-w-0 text-sm"><div className="break-words font-medium">{actionLabel(t, r.action)}</div><div className="break-all font-mono text-xs text-muted-foreground">{r.action}</div></div> },
    { id: 'entity', header: t('columns.entity'), accessor: (r) => `${r.entityType} ${r.entityId ?? ''}`, cell: (r) => <div className="min-w-0 break-all text-sm"><div className="font-medium">{r.entityType}</div>{r.entityId ? <div className="text-muted-foreground">{r.entityId}</div> : null}</div> },
    { id: 'reason', header: t('columns.reason'), accessor: (r) => r.reason ?? '', cell: (r) => <span className="break-words text-sm">{r.reason ?? ''}</span> },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('page.title')}
        description={t('page.description')}
        actions={(
          <div className="flex flex-wrap gap-2">
            {canVerify ? <Button variant="secondary" loading={verify.isPending} onClick={() => verify.mutate()}><ShieldCheck aria-hidden="true" className="size-5" />{verify.isPending ? t('actions.verifying') : t('actions.verify')}</Button> : null}
            {canExport ? <Button variant="outline" onClick={() => window.location.assign(exportUrl(query))}><Download aria-hidden="true" className="size-5" />{t('actions.export')}</Button> : null}
          </div>
        )}
      />
      <div aria-live="polite">
        {verdict ? (
          <div role="status" className={`flex items-start gap-3 rounded-lg border px-4 py-3 ${verdict.ok ? 'border-success/40 bg-success-soft' : 'border-danger bg-danger-soft'}`}>
            {verdict.ok ? <ShieldCheck aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-success" /> : <ShieldAlert aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-danger" />}
            <div className="min-w-0">
              <p className="font-semibold">{verdict.ok ? t('verify.okTitle') : t('verify.brokenTitle')}</p>
              <p className="break-words text-sm">{verdict.ok ? t('verify.okBody', { count: verdict.checked, at: when(verdict.verifiedAt) }) : t('verify.brokenBody', { seq: verdict.brokenSeq ?? '?', id: verdict.brokenId ?? '?', count: verdict.checked })}</p>
            </div>
          </div>
        ) : null}
        {verifyError ? <div role="alert" className="rounded-lg border border-danger bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{verifyError}</div> : null}
      </div>
      <FilterBar
        search={<SearchInput value={filters.q} onValueChange={(q) => patch({ q })} placeholder={t('page.searchPlaceholder')} label={t('page.search')} />}
        activeCount={activeCount}
        onReset={() => setFilters({ ...emptyFilters, q: filters.q })}
      >
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium">{t('filters.from')}</span><DateField value={filters.from} onChange={(from) => patch({ from })} max={filters.to ?? 'today'} /></label>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium">{t('filters.to')}</span><DateField value={filters.to} onChange={(to) => patch({ to })} min={filters.from ?? undefined} max="today" /></label>
        <Select value={filters.user} onValueChange={(user) => patch({ user })} aria-label={t('filters.user')} options={pick(t('filters.allUsers'), (facets.data?.actors ?? []).map((a) => ({ value: a.id, label: a.label })))} />
        <Select value={filters.action} onValueChange={(action) => patch({ action })} aria-label={t('filters.action')} options={pick(t('filters.allActions'), (facets.data?.actions ?? []).map((v) => ({ value: v, label: actionLabel(t, v) })))} />
        <Select value={filters.entityType} onValueChange={(entityType) => patch({ entityType })} aria-label={t('filters.entityType')} options={pick(t('filters.allEntityTypes'), (facets.data?.entityTypes ?? []).map((v) => ({ value: v, label: v })))} />
        <Input value={filters.entityId} onChange={(e) => patch({ entityId: e.target.value })} aria-label={t('filters.entityId')} placeholder={t('filters.entityIdPlaceholder')} maxLength={120} autoComplete="off" spellCheck={false} />
      </FilterBar>
      <DataTable
        label={t('page.tableLabel')}
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        onRowClick={setSelected}
        pageSize={50}
        pageSizeOptions={[25, 50, 100]}
        loading={list.isLoading}
        error={list.isError ? t('page.loadError') : undefined}
        onRetry={() => void list.refetch()}
        layout="auto"
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" aria-live="polite">{t('page.loaded', { count: rows.length })}</p>
        {list.hasNextPage ? <Button variant="outline" loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>{t('page.loadMore')}</Button> : rows.length > 0 ? <p className="text-sm text-muted-foreground">{t('page.end')}</p> : null}
      </div>
      <AuditSheet row={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
