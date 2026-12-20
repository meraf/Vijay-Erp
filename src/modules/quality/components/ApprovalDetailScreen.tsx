'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, FormField, PageHeader, RadioGroup, Skeleton, Textarea, toast } from '@/components/ui';
import { Link, useRouter } from '@/i18n/navigation';
import { useCan, useSessionUser } from '@/modules/auth/client';
import { blockedBySeparation, gridFromValues, liveGrid, reasonError } from '../lib/screen-logic';
import { DECISIONS, type Decision } from '../lib/types';
import { InspectionDecisions } from './InspectionDecisions';
import { InspectionGrid } from './InspectionGrid';
import { IssueCertificateDialog } from './CertificateDialogs';
import { InspectionStatusPill, OverallPill } from './QcShared';
import { fetchInspection, fetchQualitySettings, postApprove, postDecide, qcKeys } from './qc-client';
import { fe, useQcError } from './use-qc';

/**
 * Review of one submitted inspection: the values, the result summary and the action the result calls for. A passed inspection is
 * approved (`quality.approve`); a failed one needs a decision with a reason (`quality.decide`). With separation of duties on, the person
 * who entered the results sees a message instead of the buttons.
 */
export function ApprovalDetailScreen({ id }: { id: string }) {
  const t = useTranslations('qc.review');
  const td = useTranslations('quality.decision');
  const err = useQcError();
  const qc = useQueryClient();
  const router = useRouter();
  const user = useSessionUser();
  const canApprove = useCan('quality.approve');
  const canDecide = useCan('quality.decide');
  const canIssue = useCan('quality.certificates');
  const detail = useQuery({ queryKey: qcKeys.inspection(id), queryFn: () => fetchInspection(id) });
  const settings = useQuery({ queryKey: qcKeys.settings, queryFn: fetchQualitySettings, staleTime: 60_000 });
  const [note, setNote] = useState('');
  const [decision, setDecision] = useState<Decision | ''>('');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [issuing, setIssuing] = useState(false);

  const done = (title: string) => { void qc.invalidateQueries({ queryKey: qcKeys.all }); void qc.invalidateQueries({ queryKey: ['batches'] }); toast({ title, tone: 'success' }); router.push('/quality/approvals'); };
  const approve = useMutation({ mutationFn: () => postApprove(id, note.trim() || undefined), onSuccess: () => done(t('approved')), onError: (e) => setFormError(err.text(e)) });
  const decide = useMutation({ mutationFn: () => postDecide(id, { decision: decision as Decision, reason: reason.trim() }), onSuccess: () => done(t('decided')), onError: (e) => setFormError(err.text(e)) });

  if (detail.isLoading) return <div className="flex flex-col gap-3"><Skeleton className="h-10 w-64" /><Skeleton className="h-64 w-full" /></div>;
  const insp = detail.data?.inspection;
  if (detail.isError || !insp) return <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-4">{err.text(detail.error)}</p>;

  const params = insp.parameters;
  const samples = gridFromValues(params, insp.values);
  const live = liveGrid(params, samples);
  const failedKeys = [...new Set(insp.values.filter((v) => v.result === 'fail').map((v) => v.key))];
  const separated = blockedBySeparation(insp.enteredBy, user?.id ?? null, settings.data?.separationOfDuties ?? true);
  const reviewing = insp.status === 'submitted';
  const reasonProblem = reasonError(reason);

  function submitDecision() {
    setTried(true); setFormError(null);
    if (!decision || reasonProblem) return;
    decide.mutate();
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title', { number: insp.number })} description={t('description', { batch: insp.batchNo, version: insp.templateVersion })}
        actions={<Button variant="outline" size="lg" asChild><Link href="/quality/approvals">{t('back')}</Link></Button>} />
      <div className="flex flex-wrap items-center gap-2"><InspectionStatusPill status={insp.status} /><OverallPill overall={insp.overall} /></div>

      <section aria-label={t('summary')} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[['samples', samples.length], ['values', insp.values.length], ['failed', live.failed], ['missing', insp.missing.length]].map(([k, n]) => (
          <div key={k as string} className="rounded-xl border border-border p-3"><div className="text-sm text-muted-foreground">{t(`summaryLabels.${k}` as 'summaryLabels.samples')}</div><div className="text-2xl font-semibold tabular-nums">{n as number}</div></div>
        ))}
      </section>
      {failedKeys.length ? <p role="note" className="rounded-lg border border-danger/40 bg-danger-soft p-3 text-sm">{t('failedKeys', { keys: failedKeys.join(', ') })}</p> : null}

      <InspectionGrid params={params} samples={samples} live={live} readOnly />
      <InspectionDecisions detail={detail.data!} />

      {reviewing && separated ? <p role="alert" className="rounded-lg border border-warning/40 bg-warning-soft p-3">{t('separation')}</p> : null}

      {reviewing && !separated && insp.overall === 'pass' && canApprove ? (
        <section className="flex flex-col gap-3 rounded-xl border border-border p-4" aria-label={t('approveTitle')}>
          <h3 className="text-lg font-semibold">{t('approveTitle')}</h3>
          <p className="text-sm text-muted-foreground">{t('approveBody')}</p>
          <FormField label={t('note')}><Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></FormField>
          {formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}
          <div><Button size="lg" loading={approve.isPending} onClick={() => { setFormError(null); approve.mutate(); }}><Check aria-hidden="true" className="size-5" />{t('approve')}</Button></div>
        </section>
      ) : null}

      {reviewing && !separated && insp.overall === 'fail' && canDecide ? (
        <section className="flex flex-col gap-3 rounded-xl border border-border p-4" aria-label={t('decideTitle')}>
          <h3 className="text-lg font-semibold">{t('decideTitle')}</h3>
          <p className="text-sm text-muted-foreground">{t('decideBody')}</p>
          <FormField label={t('decision')} required error={tried && !decision ? fe('decision_required') : undefined}>
            <RadioGroup value={decision || undefined} onValueChange={(v) => setDecision(v as Decision)} invalid={tried && !decision} aria-label={t('decision')}
              options={DECISIONS.map((d) => ({ value: d, label: td(d), description: t(`decisionHelp.${d}` as 'decisionHelp.release') }))} />
          </FormField>
          <FormField label={t('reason')} required error={tried ? fe(reasonProblem) : undefined}><Textarea rows={3} maxLength={500} invalid={tried && Boolean(reasonProblem)} value={reason} onChange={(e) => setReason(e.target.value)} /></FormField>
          {formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}
          <div><Button size="lg" variant={decision === 'reject' ? 'danger' : 'primary'} loading={decide.isPending} onClick={submitDecision}>{t('decide')}</Button></div>
        </section>
      ) : null}

      {insp.status === 'approved' && canIssue ? (
        <div><Button size="lg" onClick={() => setIssuing(true)}>{t('issue')}</Button></div>
      ) : null}
      {issuing ? <IssueCertificateDialog open onOpenChange={setIssuing} inspectionId={insp.id} batchId={insp.batchId} inspectionNumber={insp.number} /> : null}
    </div>
  );
}
