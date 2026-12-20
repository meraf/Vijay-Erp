'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, ClipboardPlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, DataTable, EmptyState, FilterBar, IconButton, PageHeader, SearchInput, Select, toast, type DataColumn } from '@/components/ui';
import { Link, useRouter } from '@/i18n/navigation';
import { useCan } from '@/modules/auth/client';
import { batKeys, fetchBatches, type BatchView } from '@/modules/batches/components/batches-client';
import { useOfflineMutation } from '@/modules/offline/client';
import type { InspectionStatus, Overall } from '../lib/types';
import { InspectionStatusPill, OverallPill } from './QcShared';
import { CREATE_INSPECTION_ROUTE, fetchInspections, qcKeys, type InspectionListRow } from './qc-client';
import { useQcDate, useQcError, useQcName } from './use-qc';

const AWAITING = { search: '', status: ['awaiting_qc'] as ('awaiting_qc')[], productItemId: '', from: '', to: '', sort: 'production_date' as const, dir: 'asc' as const, page: 1, pageSize: 50 };
const STATUSES: InspectionStatus[] = ['entered', 'submitted', 'approved', 'rejected'];
const OVERALLS: Overall[] = ['pass', 'fail', 'pending'];

/** Landing page of the lab: batches waiting for a test and every inspection with its state. Starting a test needs `quality.enter`. */
export function InspectionsScreen() {
  const t = useTranslations('qc.inspections');
  const ts = useTranslations('quality.status');
  const to = useTranslations('quality.overall');
  const c = useTranslations('common');
  const when = useQcDate();
  const router = useRouter();
  const canEnter = useCan('quality.enter');
  const canBatches = useCan('batches.view');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'' | InspectionStatus>('');
  const [overall, setOverall] = useState<'' | Overall>('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const query = { search: q.trim(), status, overall, limit: pageSize, offset: (page - 1) * pageSize };
  const list = useQuery({ queryKey: qcKeys.inspections(query), queryFn: () => fetchInspections(query), placeholderData: keepPreviousData, refetchInterval: 60_000 });
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };

  const columns: DataColumn<InspectionListRow>[] = [
    { id: 'number', header: t('columns.number'), mobile: 'title', hideable: false, accessor: (r) => r.number, cell: (r) => <Link href={`/quality/inspections/${r.id}`} className="break-all font-mono text-sm font-semibold underline">{r.number}</Link> },
    { id: 'batch', header: t('columns.batch'), accessor: (r) => r.batchNo, cell: (r) => <span className="break-all font-mono text-sm">{r.batchNo}</span> },
    { id: 'status', header: t('columns.status'), accessor: (r) => ts(r.status), cell: (r) => <InspectionStatusPill status={r.status} /> },
    { id: 'overall', header: t('columns.overall'), accessor: (r) => to(r.overall), cell: (r) => <OverallPill overall={r.overall} /> },
    { id: 'date', header: t('columns.date'), accessor: (r) => r.createdAt, cell: (r) => when(r.createdAt) },
  ];
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('title')} description={t('description')} />
      {canEnter && canBatches ? <AwaitingBatches /> : null}
      <section className="flex flex-col gap-3" aria-label={t('listTitle')}>
        <h2 className="text-lg font-semibold">{t('listTitle')}</h2>
        <FilterBar search={<SearchInput value={q} onValueChange={reset(setQ)} placeholder={t('searchPlaceholder')} label={t('search')} />} activeCount={(status ? 1 : 0) + (overall ? 1 : 0)} onReset={() => { setStatus(''); setOverall(''); setPage(1); }}>
          <Select value={status || 'all'} onValueChange={(v) => { setStatus(v === 'all' ? '' : (v as InspectionStatus)); setPage(1); }} aria-label={t('columns.status')} options={[{ value: 'all', label: c('states.all') }, ...STATUSES.map((s) => ({ value: s, label: ts(s) }))]} />
          <Select value={overall || 'all'} onValueChange={(v) => { setOverall(v === 'all' ? '' : (v as Overall)); setPage(1); }} aria-label={t('columns.overall')} options={[{ value: 'all', label: c('states.all') }, ...OVERALLS.map((s) => ({ value: s, label: to(s) }))]} />
        </FilterBar>
        <DataTable
          manual label={t('tableLabel')} columns={columns} rows={list.data?.items ?? []} getRowId={(r) => r.id} page={page} pageSize={pageSize} total={list.data?.total ?? 0}
          onPageChange={setPage} onPageSizeChange={(n) => { setPageSize(n); setPage(1); }} loading={list.isLoading} error={list.isError ? t('loadError') : undefined} onRetry={() => void list.refetch()}
          onRowClick={(r) => router.push(`/quality/inspections/${r.id}`)} layout="auto" emptyState={<EmptyState title={t('empty')} />}
          rowActions={(r) => <IconButton label={t('open', { number: r.number })} onClick={() => router.push(`/quality/inspections/${r.id}`)} icon={<ChevronRight aria-hidden="true" className="size-5" />} />}
        />
      </section>
    </div>
  );
}

/** Batches in `awaiting_qc`. "Start test" opens the entry form for the product's active template. */
function AwaitingBatches() {
  const t = useTranslations('qc.inspections');
  const name = useQcName();
  const err = useQcError();
  const router = useRouter();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const awaiting = useQuery({ queryKey: [...batKeys.list(AWAITING), 'qc'], queryFn: () => fetchBatches(AWAITING), refetchInterval: 60_000 });
  const start = useOfflineMutation<{ batchId: string }>({
    request: (body) => ({ route: CREATE_INSPECTION_ROUTE, method: 'POST', body, orderKey: 'quality:inspections', entity: { type: 'quality' }, label: t('startLabel') }),
  });
  async function begin(batch: BatchView) {
    setBusy(batch.id);
    try {
      const r = await start.mutateAsync({ batchId: batch.id });
      void qc.invalidateQueries({ queryKey: qcKeys.all });
      if (r.status === 'sent') router.push(`/quality/inspections/${(r.data as { id: string }).id}`);
      else toast({ title: t('queued'), description: t('queuedBody'), tone: 'info' });
    } catch (e) { toast({ title: err.text(e), tone: 'danger' }); } finally { setBusy(null); }
  }
  const rows = awaiting.data?.rows ?? [];
  return (
    <section className="flex flex-col gap-3" aria-label={t('awaitingTitle')}>
      <h2 className="text-lg font-semibold">{t('awaitingTitle')} {rows.length ? <span className="text-muted-foreground">({awaiting.data?.total ?? rows.length})</span> : null}</h2>
      {awaiting.isLoading ? <p className="text-muted-foreground">{t('loading')}</p> : awaiting.isError ? <p role="alert" className="text-danger">{t('loadError')}</p> : rows.length === 0 ? <p className="rounded-xl border border-dashed border-border p-4 text-muted-foreground">{t('awaitingEmpty')}</p> : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((b) => (
            <li key={b.id} className="flex flex-col gap-2 rounded-xl border border-border p-3">
              <span className="break-all font-mono font-semibold">{b.batchNo}</span>
              <span className="break-words text-sm">{b.product.code} · {name(b.product)}</span>
              <span className="text-sm text-muted-foreground">{b.heatNumber ? t('heat', { heat: b.heatNumber }) : ''} {b.producedQtyBase} {b.product.baseUnit}</span>
              <Button size="lg" loading={busy === b.id} onClick={() => void begin(b)}><ClipboardPlus aria-hidden="true" className="size-5" />{t('start')}</Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
