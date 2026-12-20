'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, Send } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, ConfirmDialog, FormField, Input, PageHeader, Skeleton, StatusPill, toast } from '@/components/ui';
import { Link, useRouter } from '@/i18n/navigation';
import { useCan } from '@/modules/auth/client';
import { useOfflineMutation } from '@/modules/offline/client';
import { gridFromValues, liveGrid, overallTone, submitBlock, toPayloadSamples, type GridSample } from '../lib/screen-logic';
import { InspectionGrid } from './InspectionGrid';
import { InspectionDecisions } from './InspectionDecisions';
import { InspectionStatusPill, OverallPill } from './QcShared';
import { fetchInspection, inspectionSubmitRoute, inspectionValuesRoute, qcKeys } from './qc-client';
import { fe, useQcError } from './use-qc';

/**
 * Entry form of one inspection. A draft (`entered`) is editable by people with `quality.enter`; every other state is read-only.
 * Save draft and Submit go through the device queue, so they also work when the connection drops in the lab.
 */
export function InspectionEntryScreen({ id }: { id: string }) {
  const t = useTranslations('qc.entry');
  const err = useQcError();
  const qc = useQueryClient();
  const router = useRouter();
  const canEnter = useCan('quality.enter');
  const detail = useQuery({ queryKey: qcKeys.inspection(id), queryFn: () => fetchInspection(id) });
  const [edited, setEdited] = useState<GridSample[] | null>(null);
  const [refs, setRefs] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const insp = detail.data?.inspection;
  const params = insp?.parameters ?? [];
  const samples = edited ?? (insp ? gridFromValues(params, insp.values) : []);
  const live = liveGrid(params, samples);
  const editable = Boolean(insp && insp.status === 'entered' && canEnter);
  const sampleRefs = refs ?? insp?.sampleRefs ?? '';

  const save = useOfflineMutation<{ sampleRefs: string | null; samples: ReturnType<typeof toPayloadSamples> }>({
    request: (body) => ({ route: inspectionValuesRoute(id), method: 'PUT', body, orderKey: `quality:${id}`, entity: { type: 'quality' }, label: `${t('saveLabel')}: ${insp?.number ?? ''}` }),
  });
  const submit = useOfflineMutation<Record<string, never>>({
    request: () => ({ route: inspectionSubmitRoute(id), method: 'POST', body: {}, orderKey: `quality:${id}`, entity: { type: 'quality' }, label: `${t('submitLabel')}: ${insp?.number ?? ''}` }),
  });

  const body = () => ({ sampleRefs: sampleRefs.trim() || null, samples: toPayloadSamples(params, samples) });
  const refresh = () => { void qc.invalidateQueries({ queryKey: qcKeys.all }); };

  async function saveDraft() {
    setFormError(null);
    const b = body();
    if (b.samples.length === 0) { setFormError(t(`errors.no_samples`)); return; }
    try {
      const r = await save.mutateAsync(b);
      setEdited(null); setRefs(null); refresh();
      toast({ title: r.status === 'sent' ? t('saved') : t('queued'), tone: r.status === 'sent' ? 'success' : 'info' });
    } catch (e) { setFormError(err.text(e)); }
  }
  async function submitNow() {
    setFormError(null);
    try {
      const first = await save.mutateAsync(body());
      const r = await submit.mutateAsync({});
      refresh();
      toast({ title: first.status === 'sent' && r.status === 'sent' ? t('submitted') : t('queued'), tone: first.status === 'sent' && r.status === 'sent' ? 'success' : 'info' });
      router.push('/quality/inspections');
    } catch (e) { setFormError(err.text(e)); setConfirming(false); }
  }
  const block = insp ? submitBlock(live, toPayloadSamples(params, samples).length) : null;

  if (detail.isLoading) return <div className="flex flex-col gap-3"><Skeleton className="h-10 w-64" /><Skeleton className="h-64 w-full" /></div>;
  if (detail.isError || !insp) return <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-4">{err.text(detail.error)}</p>;

  return (
    <div className="flex flex-col gap-4 pb-28">
      <PageHeader
        title={t('title', { number: insp.number })}
        description={t('description', { batch: insp.batchNo, version: insp.templateVersion })}
        actions={<Button variant="outline" size="lg" asChild><Link href="/quality/inspections">{t('back')}</Link></Button>}
      />
      <div className="flex flex-wrap items-center gap-2"><InspectionStatusPill status={insp.status} /><OverallPill overall={insp.overall} /><span className="break-words text-sm text-muted-foreground">{insp.standardText}</span></div>
      {!editable && insp.status === 'entered' ? <p role="note" className="rounded-lg border border-border bg-muted p-3 text-sm">{t('noEnterRight')}</p> : null}
      {editable ? (
        <FormField label={t('sampleRefs')} hint={t('sampleRefsHint')}><Input value={sampleRefs} maxLength={200} className="min-h-11" onChange={(e) => setRefs(e.target.value)} /></FormField>
      ) : insp.sampleRefs ? <p className="break-words text-sm"><span className="font-medium">{t('sampleRefs')}:</span> {insp.sampleRefs}</p> : null}
      <InspectionGrid params={params} samples={samples} live={editable ? live : liveGrid(params, samples)} readOnly={!editable} onChange={setEdited} />
      {!editable ? <InspectionDecisions detail={detail.data!} /> : null}
      {formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}

      {editable ? (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur md:start-[var(--sidebar-width,0px)]">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3">
            <StatusPill tone={overallTone(live.overall)} role="status">{t(`live.${live.overall}` as 'live.pass')}</StatusPill>
            <span className="text-sm text-muted-foreground">{t('liveCounts', { missing: live.missing, failed: live.failed, invalid: live.invalid })}</span>
            <div className="ms-auto flex flex-wrap gap-2">
              <Button size="lg" variant="outline" onClick={() => void saveDraft()} loading={save.isPending && !confirming}><Save aria-hidden="true" className="size-5" />{t('saveDraft')}</Button>
              <Button size="lg" disabled={Boolean(block)} title={block ? t(`blocked.${block}` as 'blocked.no_samples') : undefined} onClick={() => setConfirming(true)}><Send aria-hidden="true" className="size-5" />{t('submit')}</Button>
            </div>
            {block ? <p className="basis-full text-sm text-muted-foreground">{t(`blocked.${block}` as 'blocked.no_samples')}</p> : null}
          </div>
        </div>
      ) : null}
      <ConfirmDialog open={confirming} onOpenChange={setConfirming} title={t('confirmTitle')} description={t(live.overall === 'fail' ? 'confirmBodyFail' : 'confirmBody')} confirmLabel={t('submit')} cancelLabel={t('cancel')} onConfirm={submitNow} />
    </div>
  );
}
