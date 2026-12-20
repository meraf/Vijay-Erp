'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Button, EmptyState, PageHeader, StatusPill } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { useCan } from '@/modules/auth/client';
import { ageTone } from '../lib/screen-logic';
import { AgePill, InspectionStatusPill, OverallPill } from './QcShared';
import { fetchHeld, qcKeys, type HeldBatchRow } from './qc-client';
import { useQcDate } from './use-qc';

/** Board of batches on hold, oldest first. Each card shows how long it has been held, why, and where its inspection stands. */
export function HeldBatchesScreen() {
  const t = useTranslations('qc.held');
  const when = useQcDate();
  const canDecide = useCan('quality.decide');
  const canBatches = useCan('batches.view');
  const list = useQuery({ queryKey: qcKeys.held, queryFn: fetchHeld, refetchInterval: 60_000 });
  const items = list.data?.items ?? [];
  const over = (tone: 'danger' | 'warning') => items.filter((i) => ageTone(i.ageHours) === tone).length;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} />
      {list.isLoading ? <p className="text-muted-foreground">{t('loading')}</p> : list.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-danger bg-danger-soft p-4">{t('loadError')}<Button variant="outline" onClick={() => void list.refetch()}>{t('retry')}</Button></div>
      ) : items.length === 0 ? <EmptyState title={t('empty')} /> : (
        <>
          <dl className="grid grid-cols-3 gap-3" aria-label={t('summary')}>
            {[['total', items.length], ['warning', over('warning')], ['danger', over('danger')]].map(([k, n]) => (
              <div key={k as string} className="rounded-xl border border-border p-3"><dt className="text-sm text-muted-foreground">{t(`summaryLabels.${k}` as 'summaryLabels.total')}</dt><dd className="text-2xl font-semibold tabular-nums">{n as number}</dd></div>
            ))}
          </dl>
          <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {items.map((b) => <HeldCard key={b.id} b={b} since={when(b.since)} canDecide={canDecide} canBatches={canBatches} />)}
          </ul>
        </>
      )}
    </div>
  );
}

function HeldCard({ b, since, canDecide, canBatches }: { b: HeldBatchRow; since: string; canDecide: boolean; canBatches: boolean }) {
  const t = useTranslations('qc.held');
  const needsDecision = b.inspectionStatus === 'submitted' && b.overall === 'fail';
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="break-all font-mono font-semibold">{b.batchNo}</span><AgePill hours={b.ageHours} /></div>
      <span className="break-words text-sm">{b.productCode}{b.heatNumber ? ` · ${t('heat', { heat: b.heatNumber })}` : ''}</span>
      <span className="text-sm text-muted-foreground">{t('since', { date: since })}</span>
      <p className="break-words text-sm">{b.reason ? t('reason', { reason: b.reason }) : t('noReason')}</p>
      <div className="flex flex-wrap items-center gap-2">
        {b.inspectionNumber ? <><span className="font-mono text-sm">{b.inspectionNumber}</span>{b.inspectionStatus ? <InspectionStatusPill status={b.inspectionStatus as never} /> : null}{b.overall ? <OverallPill overall={b.overall as never} /> : null}</> : <StatusPill tone="neutral">{t('noInspection')}</StatusPill>}
      </div>
      <div className="mt-1 flex flex-wrap gap-2">
        {needsDecision && canDecide && b.inspectionId ? <Button size="lg" asChild><Link href={`/quality/approvals/${b.inspectionId}`}>{t('decide')}</Link></Button> : null}
        {b.inspectionId ? <Button size="lg" variant="outline" asChild><Link href={`/quality/inspections/${b.inspectionId}`}>{t('openInspection')}</Link></Button> : null}
        {canBatches ? <Button size="lg" variant="outline" asChild><Link href={`/batches/${b.id}`}>{t('openBatch')}</Link></Button> : null}
      </div>
    </li>
  );
}
