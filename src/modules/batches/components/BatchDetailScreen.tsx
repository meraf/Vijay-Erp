'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowRightLeft, GitBranch, PackagePlus, Printer, Undo2, Wrench } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Badge, Button, Card, CardContent, EmptyState, KeyValueGrid, PageHeader, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { useCan } from '@/modules/auth/client';
import { useItems } from '@/modules/inventory/components/pickers';
import { canCorrectIn, canIssueIn, canOutputIn } from '../lib/screen-logic';
import { batKeys, fetchBatch, type BatchDetail } from './batches-client';
import { LabelsDialog, ReverseDialog, StatusDialog } from './BatchDialogs';
import { BatchStatusPill } from './BatchStatusPill';
import { useBatError, useDateTime, useNameOf } from './use-bat';

const KG = 'kg';

type Dlg = { kind: 'status' } | { kind: 'labels'; selected?: string[] } | { kind: 'reverse'; what: 'consumption' | 'output'; id: string; label: string } | null;

export function BatchDetailScreen({ id }: { id: string }) {
  const t = useTranslations('bat.detail');
  const batError = useBatError();
  const query = useQuery({ queryKey: batKeys.detail(id), queryFn: () => fetchBatch(id), refetchInterval: 30_000 });
  if (query.isLoading) return <div className="flex flex-col gap-4"><Skeleton className="h-20 w-full" /><Skeleton className="h-64 w-full" /></div>;
  if (query.isError || !query.data) {
    return (
      <EmptyState title={t('loadError')} description={batError.text(query.error)} action={<Button size="lg" onClick={() => void query.refetch()}>{t('retry')}</Button>} />
    );
  }
  return <Detail detail={query.data} />;
}

function Detail({ detail }: { detail: BatchDetail }) {
  const t = useTranslations('bat.detail');
  const ts = useTranslations('batches.status');
  const src = useTranslations('batches.eventSource');
  const name = useNameOf();
  const when = useDateTime();
  const canIssue = useCan('batches.issue');
  const canOutput = useCan('batches.output');
  const canLabels = useCan('batches.labels');
  const canTrace = useCan('batches.trace');
  const { items } = useItems();
  const [dlg, setDlg] = useState<Dlg>(null);
  const { batch, events, consumptions, outputs, bundles } = detail;
  const itemOf = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const activeBundles = bundles.filter((b) => !b.voidedAt);
  const correctable = canCorrectIn(batch.status);
  const unit = batch.product.baseUnit;
  const canChange = detail.allowedStatuses.length > 0;
  const customs = Object.entries(batch.customFields ?? {});

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={<span className="break-all font-mono">{batch.batchNo}</span>}
        description={<span className="flex flex-wrap items-center gap-2"><BatchStatusPill status={batch.status} /><span>{batch.product.code} · {name(batch.product)}</span></span>}
        breadcrumbs={[{ label: t('crumb'), href: '/batches' }, { label: batch.batchNo }]}
        actions={(
          <div className="flex flex-wrap gap-2">
            {canIssue && canIssueIn(batch.status) ? <Button size="lg" asChild><Link href={`/batches/${batch.id}/issue`}><PackagePlus aria-hidden="true" className="size-5" />{t('issue')}</Link></Button> : null}
            {canOutput && canOutputIn(batch.status) ? <Button size="lg" asChild><Link href={`/batches/${batch.id}/output`}><Wrench aria-hidden="true" className="size-5" />{t('output')}</Link></Button> : null}
            {canLabels ? <Button size="lg" variant="outline" onClick={() => setDlg({ kind: 'labels' })}><Printer aria-hidden="true" className="size-5" />{t('labels')}</Button> : null}
            {canTrace ? <Button size="lg" variant="outline" asChild><Link href={`/batches/trace?batch=${batch.id}`}><GitBranch aria-hidden="true" className="size-5" />{t('trace')}</Link></Button> : null}
            {canChange ? <Button size="lg" variant="outline" onClick={() => setDlg({ kind: 'status' })}><ArrowRightLeft aria-hidden="true" className="size-5" />{t('changeStatus')}</Button> : null}
          </div>
        )}
      />
      <Card>
        <CardContent className="p-4 sm:p-6">
          <KeyValueGrid columns={3} items={[
            { label: t('product'), value: `${batch.product.code} · ${name(batch.product)}` },
            { label: t('produced'), value: <span className="tabular-nums">{batch.producedQtyBase} {unit}</span> },
            { label: t('planned'), value: batch.plannedQty ? <span className="tabular-nums">{batch.plannedQty} {unit}</span> : '–' },
            { label: t('pieces'), value: <span className="tabular-nums">{batch.pieces}</span> },
            { label: t('date'), value: when(batch.productionDate, false) },
            { label: t('shift'), value: batch.shiftKey ?? '–' },
            { label: t('heat'), value: batch.heatNumber ?? '–' },
            { label: t('rollingRef'), value: batch.rollingBatchRef ?? '–' },
            { label: t('line'), value: batch.line ?? '–' },
            { label: t('started'), value: when(batch.startedAt) || '–' },
            { label: t('completed'), value: when(batch.completedAt) || '–' },
            { label: t('labelsPrinted'), value: <span className="tabular-nums">{batch.labelsPrinted}</span> },
            ...customs.map(([k, v]) => ({ label: k, value: v })),
            { label: t('notes'), value: batch.notes || '–', wide: true },
          ]} />
        </CardContent>
      </Card>

      <Tabs defaultValue="bundles">
        <TabsList aria-label={t('sections')}>
          <TabsTrigger value="bundles">{t('tabBundles', { count: activeBundles.length })}</TabsTrigger>
          <TabsTrigger value="issues">{t('tabIssues', { count: consumptions.length })}</TabsTrigger>
          <TabsTrigger value="outputs">{t('tabOutputs', { count: outputs.length })}</TabsTrigger>
          <TabsTrigger value="history">{t('tabHistory', { count: events.length })}</TabsTrigger>
        </TabsList>

        <TabsContent value="bundles">
          {bundles.length === 0 ? <EmptyState title={t('noBundles')} description={t('noBundlesHint')} /> : (
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {bundles.map((b) => (
                <li key={b.id} className={`flex items-center justify-between gap-3 rounded-lg border border-border p-3 ${b.voidedAt ? 'opacity-60' : ''}`}>
                  <div className="min-w-0">
                    <p className="break-all font-mono text-sm font-semibold">{b.bundleNo}</p>
                    <p className="text-sm text-muted-foreground tabular-nums">{b.pieces} {t('pcs')} · {b.weightKg} {KG}{b.lengthM ? ` · ${b.lengthM} m` : ''}</p>
                    {b.voidedAt ? <Badge tone="danger">{t('voided')}</Badge> : b.labelPrintedCount > 0 ? <Badge tone="success">{t('printedTimes', { count: b.labelPrintedCount })}</Badge> : null}
                  </div>
                  {canLabels && !b.voidedAt ? <Button size="sm" variant="outline" aria-label={t('printBundle', { no: b.bundleNo })} onClick={() => setDlg({ kind: 'labels', selected: [b.id] })}><Printer aria-hidden="true" className="size-4" /></Button> : null}
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="issues">
          {consumptions.length === 0 ? <EmptyState title={t('noIssues')} /> : (
            <ul className="flex flex-col gap-2">
              {consumptions.map((c) => {
                const item = itemOf.get(c.itemId);
                const label = `${item?.code ?? ''} · ${c.qtyBase} ${item?.baseUnit ?? ''}`;
                return (
                  <li key={c.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 ${c.reversedAt ? 'opacity-60' : ''}`}>
                    <div className="min-w-0">
                      <p className="font-medium break-words">{item ? `${item.code} · ${name(item)}` : c.itemId}</p>
                      <p className="text-sm text-muted-foreground tabular-nums">{c.qtyBase} {item?.baseUnit ?? ''}{c.qtyKg ? ` · ${c.qtyKg} kg` : ''} · {when(c.createdAt)}</p>
                      {c.reversedAt ? <p className="text-sm text-danger">{t('reversedWhy', { reason: c.reverseReason ?? '' })}</p> : null}
                    </div>
                    {canIssue && correctable && !c.reversedAt ? <Button size="sm" variant="outline" onClick={() => setDlg({ kind: 'reverse', what: 'consumption', id: c.id, label })}><Undo2 aria-hidden="true" className="size-4" />{t('reverse')}</Button> : null}
                  </li>
                );
              })}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="outputs">
          {outputs.length === 0 ? <EmptyState title={t('noOutputs')} /> : (
            <ul className="flex flex-col gap-2">
              {outputs.map((o) => (
                <li key={o.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 ${o.reversedAt ? 'opacity-60' : ''}`}>
                  <div className="min-w-0">
                    <p className="font-medium tabular-nums">{o.weightKg} {KG} · {o.pieces} {t('pcs')}</p>
                    <p className="text-sm text-muted-foreground">{when(o.recordedAt)}{o.shiftKey ? ` · ${o.shiftKey}` : ''}{o.notes ? ` · ${o.notes}` : ''}</p>
                    {o.reversedAt ? <p className="text-sm text-danger">{t('reversedWhy', { reason: o.reverseReason ?? '' })}</p> : null}
                  </div>
                  {canOutput && correctable && !o.reversedAt ? <Button size="sm" variant="outline" onClick={() => setDlg({ kind: 'reverse', what: 'output', id: o.id, label: `${o.weightKg} kg · ${o.pieces} ${t('pcs')}` })}><Undo2 aria-hidden="true" className="size-4" />{t('reverse')}</Button> : null}
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="history">
          <ol className="flex flex-col gap-2">
            {[...events].reverse().map((e) => (
              <li key={e.id} className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  {e.fromStatus ? <><BatchStatusPill status={e.fromStatus} /><span aria-hidden="true">→</span></> : null}
                  <BatchStatusPill status={e.toStatus} />
                  <span className="ms-auto text-sm text-muted-foreground">{when(e.at)}</span>
                </div>
                <p className="mt-1 text-sm">{e.actorLabel} · {src(e.source)}{e.reason ? ` · ${e.reason}` : ''}</p>
                <span className="sr-only">{ts(e.toStatus)}</span>
              </li>
            ))}
          </ol>
        </TabsContent>
      </Tabs>

      {dlg?.kind === 'status' ? <StatusDialog open onOpenChange={(o) => !o && setDlg(null)} detail={detail} /> : null}
      {dlg?.kind === 'labels' ? <LabelsDialog open onOpenChange={(o) => !o && setDlg(null)} detail={detail} initialSelected={dlg.selected} /> : null}
      {dlg?.kind === 'reverse' ? <ReverseDialog open onOpenChange={(o) => !o && setDlg(null)} kind={dlg.what} targetId={dlg.id} label={dlg.label} /> : null}
    </div>
  );
}
