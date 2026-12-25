'use client';

import { useQueries, useQuery } from '@tanstack/react-query';
import { Plus, Trash2, Wand2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Button, Card, CardContent, Checkbox, EmptyState, FormField, IconButton, NumberField, PageHeader, Skeleton, StatusPill } from '@/components/ui';
import { add, dec, toDb } from '@/lib/decimal';
import { ApiError } from '@/lib/api/client';
import { Link } from '@/i18n/navigation';
import { QuantityUnitField, type Outcome } from '@/modules/inventory/components/MovementShared';
import { ItemPicker, useItems, type PickerItem } from '@/modules/inventory/components/pickers';
import { ISSUABLE_ITEM_TYPES } from '../lib/types';
import { useOfflineMutation } from '@/modules/offline/client';
import { emptyIssueLine, fifoOrder, fifoPlan, issueErrors, issuePayload, picksSum, canIssueIn, type IssueLineForm, type LotView } from '../lib/screen-logic';
import { batKeys, fetchBatch, fetchBatchSettings, fetchOpenLots, issueRoute, type LotOption } from './batches-client';
import { BatchStatusPill } from './BatchStatusPill';
import { fe, useBatError, useDateTime, useNameOf } from './use-bat';

const MAX_LINES = 50;

/** Issue material to a batch. Oldest lot first is suggested with live availability; choosing lots by hand only when Settings allow it. */
export function IssueScreen({ batchId }: { batchId: string }) {
  const t = useTranslations('bat.issue');
  const batError = useBatError();
  const name = useNameOf();
  const when = useDateTime();
  const detail = useQuery({ queryKey: batKeys.detail(batchId), queryFn: () => fetchBatch(batchId) });
  const settings = useQuery({ queryKey: batKeys.settings, queryFn: fetchBatchSettings, staleTime: 5 * 60_000 });
  const { items } = useItems(ISSUABLE_ITEM_TYPES);
  const counter = useRef(1);
  const newLine = () => emptyIssueLine(`l${counter.current++}`);
  const [lines, setLines] = useState<IssueLineForm[]>(() => [emptyIssueLine('l0')]);
  const [errors, setErrors] = useState<Record<string, string>[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const itemIds = useMemo(() => [...new Set(lines.map((l) => l.itemId).filter(Boolean))], [lines]);
  const lotQueries = useQueries({ queries: itemIds.map((id) => ({ queryKey: batKeys.lots(id), queryFn: () => fetchOpenLots(id), refetchInterval: 20_000 })) });
  const lotsByItem = useMemo(() => Object.fromEntries(itemIds.map((id, i) => [id, (lotQueries[i]?.data ?? []) as LotOption[]])) as Record<string, LotOption[]>, [itemIds, lotQueries]);
  const baseUnits = useMemo(() => Object.fromEntries(items.map((i) => [i.id, i.baseUnit])), [items]);
  const allowManual = settings.data?.allowManualLots ?? false;
  const batch = detail.data?.batch;

  const save = useOfflineMutation<ReturnType<typeof issuePayload>>({
    request: (body) => ({ route: issueRoute(batchId), method: 'POST', body, orderKey: `batch:${batchId}`, entity: { type: 'batches', id: batchId }, label: `${t('title')}: ${batch?.batchNo ?? ''}` }),
  });
  const patch = (key: string, p: Partial<IssueLineForm>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const found = issueErrors(lines, lotsByItem);
    setErrors(found);
    if (found.some((e) => Object.keys(e).length)) return;
    try {
      const result = await save.mutateAsync(issuePayload(lines, baseUnits));
      setOutcome(result.status === 'sent' ? { status: 'sent', id: result.id, data: { movements: [], warnings: [], replayed: false, ...(result.data as object) } as never } : { status: 'queued', id: result.id });
    } catch (error) {
      setFormError(batError.text(error));
    }
  }

  if (detail.isLoading) return <Skeleton className="h-64 w-full" />;
  if (!batch) return <EmptyState title={t('loadError')} description={batError.text(detail.error)} />;
  if (!canIssueIn(batch.status)) return <EmptyState title={t('notOpenTitle')} description={t('notOpenBody')} action={<Button asChild size="lg"><Link href={`/batches/${batch.id}`}>{t('back')}</Link></Button>} />;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <PageHeader title={t('title')} description={<span className="flex flex-wrap items-center gap-2"><span className="break-all font-mono">{batch.batchNo}</span><BatchStatusPill status={batch.status} /></span>}
        breadcrumbs={[{ label: t('crumb'), href: '/batches' }, { label: batch.batchNo, href: `/batches/${batch.id}` }, { label: t('title') }]} />
      {outcome ? (
        <IssuedPanel outcome={outcome} batchId={batch.id} onAgain={() => { setOutcome(null); setLines([newLine()]); setErrors([]); }} />
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          {lines.map((line, index) => (
            <IssueLine
              key={line.key} index={index} line={line} errors={errors[index] ?? {}} items={items} lots={lotsByItem[line.itemId] ?? []}
              lotsLoading={Boolean(line.itemId) && (lotQueries[itemIds.indexOf(line.itemId)]?.isLoading ?? false)} allowManual={allowManual}
              canRemove={lines.length > 1} onChange={(p) => patch(line.key, p)} onRemove={() => setLines((ls) => ls.filter((l) => l.key !== line.key))} name={name} when={when}
            />
          ))}
          {lines.length < MAX_LINES ? <Button type="button" variant="outline" size="lg" onClick={() => setLines((ls) => [...ls, newLine()])}><Plus aria-hidden="true" className="size-5" />{t('addLine')}</Button> : null}
          {formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" size="lg" loading={save.isPending}>{t('submit')}</Button>
            <Button type="button" size="lg" variant="outline" asChild><Link href={`/batches/${batch.id}`}>{t('cancel')}</Link></Button>
          </div>
        </form>
      )}
    </div>
  );
}

function IssueLine({ index, line, errors, items, lots, lotsLoading, allowManual, canRemove, onChange, onRemove, when }: {
  index: number; line: IssueLineForm; errors: Record<string, string>; items: PickerItem[]; lots: LotOption[]; lotsLoading: boolean; allowManual: boolean; canRemove: boolean;
  onChange: (p: Partial<IssueLineForm>) => void; onRemove: () => void; name: ReturnType<typeof useNameOf>; when: ReturnType<typeof useDateTime>;
}) {
  const t = useTranslations('bat.issue');
  const item = items.find((i) => i.id === line.itemId) ?? null;
  const ordered = useMemo(() => fifoOrder(lots as LotView[]) as LotOption[], [lots]);
  const available = useMemo(() => ordered.reduce((s, l) => add(s, l.qtyRemaining), dec('0')), [ordered]);
  const plan = useMemo(() => fifoPlan(lots, line.quantity), [lots, line.quantity]);
  const hasQty = line.quantity.trim() !== '' && !errors.quantity;
  const lotNo = (id: string) => lots.find((l) => l.id === id)?.lotNo ?? id;

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-4 sm:p-6">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-base font-semibold">{t('line', { n: index + 1 })}</h2>
          {canRemove ? <IconButton type="button" variant="ghost" label={t('removeLine', { n: index + 1 })} onClick={onRemove} icon={<Trash2 aria-hidden="true" className="size-5" />} /> : null}
        </div>
        <FormField label={t('material')} required error={fe(errors.itemId)}>
          <ItemPicker value={line.itemId} items={items} invalid={Boolean(errors.itemId)} onChange={(i) => onChange({ itemId: i?.id ?? '', unit: i?.baseUnit ?? '', picks: [], manual: false })} />
        </FormField>
        <FormField label={t('quantity')} required error={fe(errors.quantity)}>
          <QuantityUnitField label={t('quantity')} value={line.quantity} unit={line.unit} item={item} invalid={Boolean(errors.quantity)} onValue={(v) => onChange({ quantity: v })} onUnit={(u) => onChange({ unit: u })} />
        </FormField>
        {item ? (
          <div className="flex flex-col gap-2 rounded-lg bg-muted/50 p-3 text-sm" aria-live="polite">
            {lotsLoading ? <Skeleton className="h-5 w-48" /> : (
              <>
                <p className="font-semibold tabular-nums">{t('available', { qty: toDb(available), unit: item.baseUnit, lots: ordered.length })}</p>
                {hasQty && !line.manual ? (
                  plan.picks.length ? (
                    <>
                      <p className="flex items-center gap-1 text-muted-foreground"><Wand2 aria-hidden="true" className="size-4" />{t('fifoTitle')}</p>
                      <ul className="flex flex-col gap-1">
                        {plan.picks.map((p) => <li key={p.lotId} className="flex justify-between gap-2"><span className="font-mono break-all">{lotNo(p.lotId)}</span><span className="tabular-nums">{p.quantity} {item.baseUnit}</span></li>)}
                      </ul>
                    </>
                  ) : null
                ) : null}
                {hasQty && Number(plan.shortage) > 0 && !line.manual ? <StatusPill tone="danger">{t('shortage', { qty: plan.shortage, unit: item.baseUnit })}</StatusPill> : null}
              </>
            )}
          </div>
        ) : null}
        {item && allowManual ? (
          <Checkbox checked={line.manual} onCheckedChange={(on) => onChange({ manual: on, picks: on ? plan.picks : [] })} label={t('manual')} description={t('manualHint')} />
        ) : null}
        {line.manual ? (
          <fieldset className="flex flex-col gap-3 rounded-lg border border-border p-3">
            <legend className="px-1 text-sm font-semibold">{t('pickLots')}</legend>
            {ordered.map((lot) => {
              const pick = line.picks.find((p) => p.lotId === lot.id);
              return (
                <div key={lot.id} className="grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-2">
                  <div className="min-w-0 text-sm"><p className="font-mono font-semibold break-all">{lot.lotNo}</p><p className="text-muted-foreground tabular-nums">{lot.qtyRemaining} {item?.baseUnit} · {when(lot.receivedAt, false)}{lot.supplierLotNo ? ` · ${lot.supplierLotNo}` : ''}</p></div>
                  <NumberField value={pick?.quantity ?? ''} decimals={3} aria-label={t('pickQty', { lot: lot.lotNo })} className="min-h-11"
                    onValueChange={(v) => onChange({ picks: [...line.picks.filter((p) => p.lotId !== lot.id), ...(v ? [{ lotId: lot.id, quantity: v }] : [])] })} />
                </div>
              );
            })}
            <p className="text-sm tabular-nums">{t('picked', { qty: picksSum(line.picks), total: line.quantity || '0' })}</p>
            {errors.picks ? <p role="alert" className="text-sm text-danger">{t(`pickErrors.${errors.picks as 'picks_required'}`)}</p> : null}
          </fieldset>
        ) : null}
      </CardContent>
    </Card>
  );
}

function IssuedPanel({ outcome, batchId, onAgain }: { outcome: Outcome; batchId: string; onAgain: () => void }) {
  const t = useTranslations('bat.issue');
  const batError = useBatError();
  const sent = outcome.status === 'sent' ? (outcome.data as unknown as { consumptions?: unknown[]; warnings?: { code: string; params?: Record<string, unknown> }[] }) : null;
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-4 sm:p-6">
        <h2 className="text-lg font-semibold">{sent ? t('savedTitle') : t('queuedTitle')}</h2>
        <p className="text-sm text-muted-foreground">{sent ? t('savedBody', { count: sent.consumptions?.length ?? 0 }) : t('queuedBody')}</p>
        {sent?.warnings?.length ? <ul role="status" className="rounded-lg border border-warning bg-warning-soft p-3 text-sm">{sent.warnings.map((w) => <li key={w.code}>{batError.text(new ApiError(w.code, w.params))}</li>)}</ul> : null}
        <div className="flex flex-wrap gap-3">
          <Button size="lg" asChild><Link href={`/batches/${batchId}`}>{t('toBatch')}</Link></Button>
          <Button size="lg" variant="outline" onClick={onAgain}>{t('again')}</Button>
        </div>
      </CardContent>
    </Card>
  );
}
