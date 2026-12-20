'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Ban, FileText, Plus, Replace } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, Checkbox, DataTable, EmptyState, FilterBar, IconButton, PageHeader, SearchInput, Select, type DataColumn } from '@/components/ui';
import { useCan, useSessionUser } from '@/modules/auth/client';
import { PrintDialog } from '@/modules/print/client';
import type { CertificateStatus } from '../lib/certificate';
import { versionTag } from '../lib/screen-logic';
import { IssueCertificateDialog, RevokeDialog, SupersedeDialog } from './CertificateDialogs';
import { CertificateStatusPill } from './QcShared';
import { certificatePdfUrl, fetchCertificates, qcKeys, type CertificateListRow } from './qc-client';
import { useQcDate } from './use-qc';

const STATUSES: CertificateStatus[] = ['valid', 'superseded', 'revoked'];

/** Certificate register. Everyone with `quality.view` can read and print; issue, supersede and revoke need their own permissions. */
export function CertificatesScreen({ initialSearch = '' }: { initialSearch?: string }) {
  const t = useTranslations('qc.certificates');
  const c = useTranslations('common');
  const when = useQcDate();
  const user = useSessionUser();
  const canIssue = useCan('quality.certificates');
  const canRevoke = useCan('quality.revoke');
  const [q, setQ] = useState(initialSearch);
  const [status, setStatus] = useState<'' | CertificateStatus>('');
  const [currentOnly, setCurrentOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [issuing, setIssuing] = useState(false);
  const [printing, setPrinting] = useState<CertificateListRow | null>(null);
  const [superseding, setSuperseding] = useState<CertificateListRow | null>(null);
  const [revoking, setRevoking] = useState<CertificateListRow | null>(null);
  const query = { search: q.trim(), status, currentOnly, limit: pageSize, offset: (page - 1) * pageSize };
  const list = useQuery({ queryKey: qcKeys.certificates(query), queryFn: () => fetchCertificates(query), placeholderData: keepPreviousData });

  const columns: DataColumn<CertificateListRow>[] = [
    { id: 'number', header: t('columns.number'), mobile: 'title', hideable: false, accessor: (r) => r.number, cell: (r) => <span className="break-all font-mono text-sm font-semibold">{r.number} · {versionTag(r.version)}</span> },
    { id: 'status', header: t('columns.status'), accessor: (r) => r.status, cell: (r) => <CertificateStatusPill status={r.status} /> },
    { id: 'batch', header: t('columns.batch'), accessor: (r) => r.batchNo, cell: (r) => <span className="break-all font-mono text-sm">{r.batchNo}</span> },
    { id: 'order', header: t('columns.order'), accessor: (r) => r.orderRef ?? '', cell: (r) => <span className="break-words">{r.orderRef ?? ''}</span> },
    { id: 'bundles', header: t('columns.bundles'), accessor: (r) => r.bundlesCovered ?? '', cell: (r) => <span className="break-words">{r.bundlesCovered ?? ''}</span> },
    { id: 'issued', header: t('columns.issued'), sortable: true, accessor: (r) => r.issuedAt, cell: (r) => when(r.issuedAt) },
    { id: 'reason', header: t('columns.reason'), accessor: (r) => r.revokedReason ?? '', cell: (r) => <span className="break-words">{r.revokedReason ?? ''}</span>, defaultHidden: true },
  ];
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} actions={canIssue ? <Button size="lg" onClick={() => setIssuing(true)}><Plus aria-hidden="true" className="size-5" />{t('issue')}</Button> : null} />
      <FilterBar search={<SearchInput value={q} onValueChange={(v) => { setQ(v); setPage(1); }} placeholder={t('searchPlaceholder')} label={t('search')} />} activeCount={(status ? 1 : 0) + (currentOnly ? 1 : 0)} onReset={() => { setStatus(''); setCurrentOnly(false); setPage(1); }}>
        <Select value={status || 'all'} onValueChange={(v) => { setStatus(v === 'all' ? '' : (v as CertificateStatus)); setPage(1); }} aria-label={t('columns.status')} options={[{ value: 'all', label: c('states.all') }, ...STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))]} />
        <Checkbox label={t('currentOnly')} checked={currentOnly} onCheckedChange={(v) => { setCurrentOnly(v); setPage(1); }} />
      </FilterBar>
      <DataTable
        manual label={t('tableLabel')} columns={columns} rows={list.data?.items ?? []} getRowId={(r) => r.id} page={page} pageSize={pageSize} total={list.data?.total ?? 0}
        onPageChange={setPage} onPageSizeChange={(n) => { setPageSize(n); setPage(1); }} loading={list.isLoading} error={list.isError ? t('loadError') : undefined} onRetry={() => void list.refetch()}
        layout="auto" emptyState={<EmptyState title={t('empty')} />}
        rowActions={(r) => (
          <div className="flex gap-1">
            <IconButton label={t('print', { number: r.number })} onClick={() => setPrinting(r)} icon={<FileText aria-hidden="true" className="size-5" />} />
            {canIssue && r.status === 'valid' ? <IconButton label={t('supersede', { number: r.number })} onClick={() => setSuperseding(r)} icon={<Replace aria-hidden="true" className="size-5" />} /> : null}
            {canRevoke && r.status !== 'revoked' ? <IconButton label={t('revoke', { number: r.number })} onClick={() => setRevoking(r)} icon={<Ban aria-hidden="true" className="size-5" />} /> : null}
          </div>
        )}
      />
      {issuing ? <IssueCertificateDialog open onOpenChange={setIssuing} /> : null}
      {superseding ? <SupersedeDialog cert={superseding} onClose={() => setSuperseding(null)} /> : null}
      {revoking ? <RevokeDialog cert={revoking} onClose={() => setRevoking(null)} /> : null}
      {printing && user ? <PrintDialog open onOpenChange={(o) => { if (!o) setPrinting(null); }} title={t('printTitle', { number: printing.number })} documentUrl={certificatePdfUrl(printing.id)} entityType="certificate" entityId={printing.id} fileName={`${printing.number}-v${printing.version}.pdf`} userId={user.id} /> : null}
    </div>
  );
}
