'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Button, Card, CardContent, Checkbox, EmptyState, FormField, IconButton, Input, NumberField, PageHeader, SegmentedControl, Skeleton, Textarea } from '@/components/ui';
import { ApiError } from '@/lib/api/client';
import { Link } from '@/i18n/navigation';
import { useOfflineMutation } from '@/modules/offline/client';
import { bundlePreview, bundlesTotals, canOutputIn, emptyOutputForm, outputErrors, outputPayload, type OutputForm } from '../lib/screen-logic';
import { batKeys, fetchBatch, outputRoute } from './batches-client';
import { BatchStatusPill } from './BatchStatusPill';
import { fe, useBatError } from './use-bat';

const SHOWN_BUNDLES = 12;

/** Record output: weight + pieces, then a bundle generator ("N bundles of X pieces") or a manual list. Completes the batch or keeps it open. */
export function OutputScreen({ batchId }: { batchId: string }) {
  const t = useTranslations('bat.output');
  const batError = useBatError();
  const detail = useQuery({ queryKey: batKeys.detail(batchId), queryFn: () => fetchBatch(batchId) });
  const [form, setForm] = useState<OutputForm>(emptyOutputForm());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState<{ queued: boolean; bundles: number } | null>(null);
  const counter = useRef(2);
  const batch = detail.data?.batch;
  const set = <K extends keyof OutputForm>(k: K, v: OutputForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const preview = useMemo(() => bundlePreview(form, form.quantity.trim() || '0'), [form]);
  const totals = preview && 'bundles' in preview ? bundlesTotals(preview.bundles) : null;

  const save = useOfflineMutation<ReturnType<typeof outputPayload>>({
    request: (body) => ({ route: outputRoute(batchId), method: 'POST', body, orderKey: `batch:${batchId}`, entity: { type: 'batches', id: batchId }, label: `${t('title')}: ${batch?.batchNo ?? ''} ${body.quantity} kg` }),
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const found = outputErrors(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    if (preview && 'error' in preview) { setFormError(batError.text(new ApiError(preview.error, preview.params))); return; }
    try {
      const result = await save.mutateAsync(outputPayload(form));
      const created = result.status === 'sent' ? ((result.data as { bundles?: unknown[] }).bundles?.length ?? 0) : 0;
      setDone({ queued: result.status !== 'sent', bundles: created });
    } catch (error) {
      setFormError(batError.text(error));
    }
  }

  if (detail.isLoading) return <Skeleton className="h-64 w-full" />;
  if (!batch) return <EmptyState title={t('loadError')} description={batError.text(detail.error)} />;
  if (!canOutputIn(batch.status)) return <EmptyState title={t('notOpenTitle')} description={t('notOpenBody')} action={<Button asChild size="lg"><Link href={`/batches/${batch.id}`}>{t('back')}</Link></Button>} />;
  if (done) {
    return (
      <div className="mx-auto w-full max-w-3xl">
        <Card><CardContent className="flex flex-col gap-4 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">{done.queued ? t('queuedTitle') : t('savedTitle')}</h2>
          <p className="text-sm text-muted-foreground">{done.queued ? t('queuedBody') : t('savedBody', { count: done.bundles })}</p>
          <div className="flex flex-wrap gap-3">
            <Button size="lg" asChild><Link href={`/batches/${batch.id}`}>{t('toBatch')}</Link></Button>
            <Button size="lg" variant="outline" onClick={() => { setDone(null); setForm(emptyOutputForm()); setErrors({}); }}>{t('again')}</Button>
          </div>
        </CardContent></Card>
      </div>
    );
  }

  const unit = batch.product.baseUnit;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <PageHeader title={t('title')} description={<span className="flex flex-wrap items-center gap-2"><span className="break-all font-mono">{batch.batchNo}</span><BatchStatusPill status={batch.status} /><span>{batch.product.code}</span></span>}
        breadcrumbs={[{ label: t('crumb'), href: '/batches' }, { label: batch.batchNo, href: `/batches/${batch.id}` }, { label: t('title') }]} />
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Card><CardContent className="grid gap-4 p-4 sm:grid-cols-2 sm:p-6">
          <FormField label={t('weight')} required error={fe(errors.quantity)} hint={t('weightHint', { unit })}>
            <NumberField value={form.quantity} onValueChange={(v) => set('quantity', v)} decimals={3} invalid={Boolean(errors.quantity)} aria-label={t('weight')} className="min-h-11" />
          </FormField>
          <FormField label={t('pieces')} required error={fe(errors.pieces)}>
            <NumberField value={form.pieces} onValueChange={(v) => set('pieces', v)} decimals={0} invalid={Boolean(errors.pieces)} aria-label={t('pieces')} className="min-h-11" />
          </FormField>
        </CardContent></Card>

        <Card><CardContent className="flex flex-col gap-4 p-4 sm:p-6">
          <h2 className="text-base font-semibold">{t('bundles')}</h2>
          <SegmentedControl value={form.mode} onValueChange={(v) => set('mode', v as OutputForm['mode'])} aria-label={t('bundles')} fullWidth
            options={[{ value: 'generate', label: t('modeGenerate') }, { value: 'manual', label: t('modeManual') }, { value: 'none', label: t('modeNone') }]} />
          {form.mode === 'generate' ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label={t('count')} error={fe(errors.count)}><NumberField value={form.count} onValueChange={(v) => set('count', v)} decimals={0} invalid={Boolean(errors.count)} aria-label={t('count')} className="min-h-11" /></FormField>
              <FormField label={t('perBundle')} error={fe(errors.piecesPerBundle)}><NumberField value={form.piecesPerBundle} onValueChange={(v) => set('piecesPerBundle', v)} decimals={0} invalid={Boolean(errors.piecesPerBundle)} aria-label={t('perBundle')} className="min-h-11" /></FormField>
              <FormField label={t('length')} error={fe(errors.lengthM)}><NumberField value={form.lengthM} onValueChange={(v) => set('lengthM', v)} decimals={3} invalid={Boolean(errors.lengthM)} aria-label={t('length')} className="min-h-11" /></FormField>
            </div>
          ) : null}
          {form.mode === 'manual' ? (
            <div className="flex flex-col gap-3">
              {form.manual.map((b, i) => (
                <div key={b.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
                  <FormField label={t('bundleN', { n: i + 1 })}><Input inputMode="numeric" value={b.pieces} aria-label={t('bundlePieces', { n: i + 1 })} placeholder={t('pcs')} className="min-h-11"
                    onChange={(e) => set('manual', form.manual.map((x) => (x.key === b.key ? { ...x, pieces: e.target.value } : x)))} /></FormField>
                  <FormField label={t('weightKg')}><Input inputMode="decimal" value={b.weightKg} aria-label={t('bundleWeight', { n: i + 1 })} placeholder="kg" className="min-h-11"
                    onChange={(e) => set('manual', form.manual.map((x) => (x.key === b.key ? { ...x, weightKg: e.target.value } : x)))} /></FormField>
                  <FormField label={t('length')}><Input inputMode="decimal" value={b.lengthM} aria-label={t('bundleLength', { n: i + 1 })} placeholder="m" className="min-h-11"
                    onChange={(e) => set('manual', form.manual.map((x) => (x.key === b.key ? { ...x, lengthM: e.target.value } : x)))} /></FormField>
                  <IconButton type="button" variant="ghost" label={t('removeBundle', { n: i + 1 })} disabled={form.manual.length === 1} onClick={() => set('manual', form.manual.filter((x) => x.key !== b.key))} icon={<Trash2 aria-hidden="true" className="size-5" />} />
                </div>
              ))}
              {errors.manual ? <p role="alert" className="text-sm text-danger">{t(`manualErrors.${errors.manual as 'manual_invalid'}`)}</p> : null}
              <div><Button type="button" variant="outline" size="lg" disabled={form.manual.length >= 500} onClick={() => set('manual', [...form.manual, { key: `b${counter.current++}`, pieces: '', weightKg: '', lengthM: '' }])}><Plus aria-hidden="true" className="size-5" />{t('addBundle')}</Button></div>
            </div>
          ) : null}
          {form.mode === 'none' ? <p className="text-sm text-muted-foreground">{t('noneHint')}</p> : null}
          {preview ? (
            'bundles' in preview ? (
              <div className="rounded-lg bg-muted/50 p-3 text-sm" aria-live="polite">
                <p className="font-semibold tabular-nums">{t('previewTitle', { count: preview.bundles.length, pieces: totals?.pieces ?? 0, kg: totals?.weightKg ?? '0' })}</p>
                <ul className="mt-1 grid gap-1 sm:grid-cols-2">
                  {preview.bundles.slice(0, SHOWN_BUNDLES).map((b, i) => <li key={i} className="tabular-nums">{t('previewRow', { n: i + 1, pieces: b.pieces, kg: b.weightKg })}</li>)}
                </ul>
                {preview.bundles.length > SHOWN_BUNDLES ? <p className="mt-1 text-muted-foreground">{t('previewMore', { count: preview.bundles.length - SHOWN_BUNDLES })}</p> : null}
              </div>
            ) : <p role="alert" className="rounded-lg border border-warning bg-warning-soft p-3 text-sm">{t(`planErrors.${(['bundle_pieces_mismatch', 'bundle_plan_invalid', 'bundle_weight_mismatch', 'bundle_weight_too_small'].includes(preview.error) ? preview.error : 'bundle_plan_invalid') as 'bundle_plan_invalid'}`, { expected: String(preview.params?.expected ?? ''), got: String(preview.params?.got ?? ''), max: 500 })}</p>
          ) : null}
        </CardContent></Card>

        <Card><CardContent className="flex flex-col gap-4 p-4 sm:p-6">
          <Checkbox checked={form.completeBatch} onCheckedChange={(on) => set('completeBatch', on)} label={t('complete')} description={t('completeHint')} />
          <FormField label={t('notes')}><Textarea value={form.notes} maxLength={500} rows={2} onChange={(e) => set('notes', e.target.value)} /></FormField>
        </CardContent></Card>
        {formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" size="lg" loading={save.isPending}>{form.completeBatch ? t('submitComplete') : t('submitKeepOpen')}</Button>
          <Button type="button" size="lg" variant="outline" asChild><Link href={`/batches/${batch.id}`}>{t('cancel')}</Link></Button>
        </div>
      </form>
    </div>
  );
}
