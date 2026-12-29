'use client';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, Card, CardContent, CardHeader, CardTitle, EmptyState, KeyValueGrid, PageHeader, Skeleton, StatusPill } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import { useSessionUser } from '@/modules/auth/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { localizedName } from '@/modules/masterdata/lib/names';
import { PrintButton } from '@/modules/print/client';
import { PRINT_ENTITY } from '../lib/print';
import { canCancel } from '../lib/status';
import { CancelVisit } from './CancelVisit';
import type { TransactionDetail } from '../server/detail';

export interface VisitReportRights { print: boolean; reprint: boolean; close: boolean; integrity: boolean; history: boolean; photos: boolean; stock: boolean; cancel: boolean }
const LINK = 'inline-flex min-h-11 items-center rounded-md border border-border px-4 font-semibold';

export function VisitReport({ id, rights, printed }: { id: string; rights: VisitReportRights; printed: { full: boolean; slip: boolean } }) {
  const t = useTranslations('weighbridge');
  const tr = useTranslations('wb_report');
  const locale = useLocale();
  const format = useFormatter();
  const userId = useSessionUser()?.id ?? '';
  const errorText = useApiErrorText();
  const [issue, setIssue] = useState(0);
  const q = useQuery({ queryKey: ['weighbridge', id], queryFn: () => apiFetch<TransactionDetail>(`/api/weighbridge/transactions/${id}`) });

  if (q.isPending) return <div className="flex flex-col gap-3" aria-busy="true"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-64 w-full" /></div>;
  if (q.isError) return <EmptyState title={errorText(q.error).message} action={<Button onClick={() => void q.refetch()}>{tr('retry')}</Button>} />;
  const v = q.data;
  const when = (d: Date | string) => format.dateTime(new Date(d), { dateStyle: 'medium', timeStyle: 'short' });
  const name = (names: TransactionDetail['party']['names']) => localizedName({ names }, locale as never);
  const kg = (value: string | null) => (value === null ? '-' : `${value} kg`);

  const print = (kind: 'full' | 'arrival_slip', label: string, already: boolean) => {
    if (!rights.print) return null;
    if (already && !rights.reprint) return <p className="text-sm text-muted-foreground">{tr('reprintNeedsSupervisor', { document: label })}</p>;
    return (
      <PrintButton label={label} title={`${label} ${v.reportNo}`} userId={userId} entityType={PRINT_ENTITY[kind]} entityId={v.id}
        documentUrl={`/api/weighbridge/transactions/${v.id}/report?kind=${kind}&issue=${issue}`} onIssued={() => setIssue((n) => n + 1)}
        variant={kind === 'full' ? 'primary' : 'secondary'} />
    );
  };

  return (
    <div className="flex flex-col gap-4 break-words">
      <PageHeader
        title={v.reportNo}
        description={[v.plateFrontConfirmed, v.plateRearConfirmed].filter(Boolean).join(' / ')}
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={v.status === 'closed' ? 'success' : v.status === 'cancelled' ? 'danger' : 'warning'}>{t(`status.${v.status}`)}</StatusPill>
            {v.status === 'closed' ? print('full', tr('printReport'), printed.full) : null}
            {v.passes.some((p) => p.kind === 'arrival') ? print('arrival_slip', tr('printSlip'), printed.slip) : null}
            {v.status === 'open' || v.status === 'arrival_done' ? <Link className={LINK} href={v.status === 'open' ? `/weighbridge/gate/${v.id}` : `/weighbridge/gate/${v.id}?pass=departure`}>{t(v.status === 'open' ? 'actions.capture' : 'actions.captureDeparture')}</Link> : null}
            {v.status === 'departure_done' && rights.close ? <Link className={LINK} href={`/weighbridge/transactions/${v.id}/review`}>{t('steps.review')}</Link> : null}
            {rights.cancel && canCancel(v.status) ? <CancelVisit id={v.id} /> : null}
            {rights.integrity ? <Link className={LINK} href={`/weighbridge/integrity?id=${v.id}`}>{tr('checkPictures')}</Link> : null}
            {rights.history ? <Link className={LINK} href="/weighbridge/history">{tr('history')}</Link> : null}
          </div>
        )}
      />
      <Card><CardContent className="p-4 sm:p-6">
        <KeyValueGrid columns={2} items={[
          { label: t('columns.type'), value: t(`type.${v.type}`) },
          { label: t('fields.party'), value: name(v.party.names) },
          { label: t('fields.material'), value: name(v.item.names) },
          { label: t('fields.driver'), value: v.driverName ?? '-' },
          { label: t('fields.reference'), value: v.referenceNo ?? '-' },
          { label: t('fields.notes'), value: v.notes ?? '-' },
          { label: t('weight.gross'), value: kg(v.grossKg) },
          { label: t('weight.tare'), value: kg(v.tareKg) },
          { label: t('weight.net'), value: <strong className="text-2xl">{kg(v.netKg)}</strong> },
        ]} />
      </CardContent></Card>

      {v.passes.map((p) => (
        <Card key={p.id}>
          <CardHeader><CardTitle>{t(`kind.${p.kind}`)}: {kg(p.weightKg)}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm">{when(p.capturedAt)} · {t(`source.${p.weightSource}`)}</p>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {p.images.map((image) => (
                <li key={image.slot} className="space-y-1 text-sm">
                  <p className="font-semibold">{t(`slot.${image.slot}`)}</p>
                  {!image.evidenceId ? <p>{t('detail.pictureMissing', { reason: image.missingReason ?? '-' })}</p> : rights.photos ? (
                    <a href={`/api/evidence/${image.evidenceId}/image`} target="_blank" rel="noopener noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/api/evidence/${image.evidenceId}/image`} alt={t(`slot.${image.slot}`)} loading="lazy" className="aspect-video w-full rounded-md object-cover" />
                    </a>
                  ) : null}
                  {image.plateReading ? <p>{t('detail.readingAs', { value: image.plateReading.normalizedValue ?? image.plateReading.rawText })}</p> : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}

      {v.allocations.length ? (
        <Card><CardHeader><CardTitle>{t('detail.allocations')}</CardTitle></CardHeader><CardContent>
          <ul>{v.allocations.map((a) => <li key={a.id}>{a.batchId ? <Link className="inline-flex min-h-11 items-center underline" href={`/batches/${a.batchId}`}>{a.batchNo}</Link> : '-'} · {kg(a.weightKg)}</li>)}</ul>
        </CardContent></Card>
      ) : null}
      {v.stockLinks.length ? (
        <Card><CardHeader><CardTitle>{t('detail.stock')}</CardTitle></CardHeader><CardContent>
          <ul>{v.stockLinks.map((s, i) => <li key={`${s.movementId}-${i}`}>{rights.stock ? <Link className="inline-flex min-h-11 items-center underline" href={`/inventory/movements/${s.movementId}`}>{s.number}</Link> : s.number} · {s.qtyBase} {v.item.baseUnit}</li>)}</ul>
        </CardContent></Card>
      ) : null}
      <Card><CardHeader><CardTitle>{t('detail.timeline')}</CardTitle></CardHeader><CardContent>
        {v.events.length ? <ol className="space-y-2 text-sm">{v.events.map((e) => <li key={e.id}>{when(e.at)} · {t(`events.${e.kind}` as never)} · {e.actorLabel}</li>)}</ol> : <p>{t('detail.noEvents')}</p>}
      </CardContent></Card>
    </div>
  );
}
