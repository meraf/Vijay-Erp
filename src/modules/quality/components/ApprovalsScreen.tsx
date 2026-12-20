'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { DataTable, EmptyState, IconButton, PageHeader, type DataColumn } from '@/components/ui';
import { Link, useRouter } from '@/i18n/navigation';
import { fetchInspections, qcKeys, type InspectionListRow } from './qc-client';
import { OverallPill } from './QcShared';
import { useQcDate } from './use-qc';

const QUERY = { search: '', status: 'submitted' as const, overall: '' as const, limit: 200, offset: 0 };

/** Landing page of the QC manager: submitted inspections. Passed ones wait for approval, failed ones for a decision. */
export function ApprovalsScreen() {
  const t = useTranslations('qc.approvals');
  const to = useTranslations('quality.overall');
  const when = useQcDate();
  const router = useRouter();
  const list = useQuery({ queryKey: qcKeys.inspections(QUERY), queryFn: () => fetchInspections(QUERY), placeholderData: keepPreviousData, refetchInterval: 30_000 });
  const items = list.data?.items ?? [];
  const count = (o: 'pass' | 'fail') => items.filter((i) => i.overall === o).length;

  const columns: DataColumn<InspectionListRow>[] = [
    { id: 'number', header: t('columns.number'), mobile: 'title', hideable: false, accessor: (r) => r.number, cell: (r) => <Link href={`/quality/approvals/${r.id}`} className="break-all font-mono text-sm font-semibold underline">{r.number}</Link> },
    { id: 'batch', header: t('columns.batch'), accessor: (r) => r.batchNo, cell: (r) => <span className="break-all font-mono text-sm">{r.batchNo}</span> },
    { id: 'overall', header: t('columns.overall'), accessor: (r) => to(r.overall), cell: (r) => <OverallPill overall={r.overall} /> },
    { id: 'action', header: t('columns.action'), accessor: (r) => r.overall, cell: (r) => (r.overall === 'fail' ? t('needsDecision') : t('needsApproval')) },
    { id: 'submitted', header: t('columns.submitted'), accessor: (r) => r.submittedAt ?? '', cell: (r) => when(r.submittedAt) },
  ];
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} />
      <dl className="grid grid-cols-3 gap-3" aria-label={t('summary')}>
        {[['pending', items.length], ['toApprove', count('pass')], ['toDecide', count('fail')]].map(([k, n]) => (
          <div key={k as string} className="rounded-xl border border-border p-3"><dt className="text-sm text-muted-foreground">{t(`summaryLabels.${k}` as 'summaryLabels.pending')}</dt><dd className="text-2xl font-semibold tabular-nums">{n as number}</dd></div>
        ))}
      </dl>
      <DataTable
        label={t('tableLabel')} columns={columns} rows={items} getRowId={(r) => r.id} loading={list.isLoading} error={list.isError ? t('loadError') : undefined} onRetry={() => void list.refetch()}
        onRowClick={(r) => router.push(`/quality/approvals/${r.id}`)} layout="auto" emptyState={<EmptyState title={t('empty')} />}
        rowActions={(r) => <IconButton label={t('open', { number: r.number })} onClick={() => router.push(`/quality/approvals/${r.id}`)} icon={<ChevronRight aria-hidden="true" className="size-5" />} />}
      />
    </div>
  );
}
