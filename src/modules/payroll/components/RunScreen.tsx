'use client';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Checkbox, EmptyState, FormField, Input, KeyValueGrid, PageHeader, Skeleton,
  StatusPill, Stepper, toast, useConfirm,
} from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import type { Exclusion, RunDetail, UnverifiedDay } from '../lib/types';
import { Note, Problem, RUN_TONE, useFormats } from './run-shared';
import { OutputsPanel } from './OutputsPanel';
import { RunReview } from './RunReview';

export interface RunAccess {
  canRun: boolean; canApprove: boolean; canLock: boolean; canProfiles: boolean; canViewAttendance: boolean; canApproveAttendance: boolean; userId: string;
  canPayslips?: boolean; canExport?: boolean; canBank?: boolean;
}
const STEPS = ['attendance', 'calculate', 'review', 'approve', 'lock'] as const;
const link = 'inline-flex min-h-11 items-center font-semibold underline underline-offset-2';

export function RunScreen({ periodId, ...access }: RunAccess & { periodId: string }) {
  const t = useTranslations('payroll');
  const confirm = useConfirm();
  const query = useQuery({ queryKey: ['payroll', 'run', periodId], queryFn: () => apiFetch<RunDetail>('/api/payroll/runs/detail', { query: { periodId } }) });
  const detail = query.data;
  const f = useFormats(detail?.config);
  const [edits, setEdits] = useState<Record<string, { on: boolean; reason: string }>>({});
  const [common, setCommon] = useState('');

  // Run actions are decisions about money: online only, never queued for later.
  const post = (url: string) => (body: unknown) => apiFetch(url, { method: 'POST', body, mutationId: true });
  const done = () => { toast({ title: t('done'), tone: 'success' }); void query.refetch(); };
  const check = useMutation({ mutationFn: post('/api/payroll/runs/check'), onSuccess: () => void query.refetch() });
  const calculate = useMutation({ mutationFn: post('/api/payroll/runs'), onSuccess: () => { setEdits({}); setCommon(''); done(); } });
  const approve = useMutation({ mutationFn: post('/api/payroll/runs/approve'), onSuccess: done, onError: () => void query.refetch() });
  const lock = useMutation({ mutationFn: post('/api/payroll/runs/lock'), onSuccess: done, onError: () => void query.refetch() });

  const run = detail?.run ?? null;
  const editable = Boolean(detail) && (!run || !['approved', 'locked'].includes(run.status));
  // Bring attendance up to date once, so the list is not older than the punches.
  const checked = useRef(false);
  const startCheck = check.mutate;
  useEffect(() => {
    if (checked.current || !editable || !access.canRun) return;
    checked.current = true;
    startCheck({ periodId });
  }, [editable, access.canRun, periodId, startCheck]);

  if (query.isPending) return <div className="mx-auto max-w-5xl space-y-3"><Skeleton className="h-10 w-full" /><Skeleton className="h-40 w-full" /></div>;
  if (!detail) return (
    <div className="mx-auto max-w-5xl space-y-3"><Problem error={query.error} /><Button variant="outline" onClick={() => void query.refetch()}>{t('retry')}</Button></div>
  );

  const stored = new Map(detail.exclusions.map((e) => [e.key, e.reason]));
  const choice = (d: UnverifiedDay) => edits[d.key] ?? { on: stored.has(d.key), reason: stored.get(d.key) ?? '' };
  const reasonOf = (d: UnverifiedDay) => (choice(d).reason.trim() || common.trim());
  const chosen = detail.unverified.filter((d) => choice(d).on);
  const exclusions: Exclusion[] = chosen.map((d) => ({ key: d.key, reason: reasonOf(d) }));
  const reasonsMissing = exclusions.some((e) => e.reason.length < 3);
  const stillOpen = detail.unverified.filter((d) => !stored.has(d.key)).length;
  const sameApprover = run?.status === 'under_review' && run.firstApprovedById === access.userId && detail.config.secondApprover;
  const awaiting = run?.status === 'calculated' || run?.status === 'under_review';
  const current = !run || run.status === 'draft' ? (detail.unverified.length > chosen.length ? 'attendance' : 'calculate')
    : run.status === 'calculated' ? 'review' : run.status === 'under_review' ? 'approve' : 'lock';
  const approveLabel = !detail.config.secondApprover ? t('approve') : run?.status === 'under_review' ? t('secondApprove') : t('firstApprove');
  const set = (d: UnverifiedDay, patch: Partial<{ on: boolean; reason: string }>) => setEdits((old) => ({ ...old, [d.key]: { ...choice(d), ...patch } }));

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader
        title={detail.period.name}
        description={t('range', { from: f.date(detail.period.from), to: f.date(detail.period.to) })}
        breadcrumbs={[{ label: t('periods'), href: '/payroll/periods' }, { label: detail.period.name }]}
        actions={run ? <span className="inline-flex flex-wrap items-center gap-2">{run.number}<StatusPill tone={RUN_TONE[run.status]}>{t(`runStatus.${run.status}`)}</StatusPill></span> : <StatusPill>{t('notStarted')}</StatusPill>}
      />
      <Stepper current={current} label={t('run')} steps={STEPS.map((id) => ({ id, label: t(`steps.${id}`), ...(run?.status === 'locked' ? { status: 'complete' as const } : {}) }))} />

      {editable && !detail.period.ended ? <Note>{t('notEnded')}</Note> : null}
      {run?.status === 'draft' ? <Note>{t('outOfDate')}</Note> : null}
      {run?.status === 'locked' ? <Note tone="info">{t('lockedNote')}</Note> : null}

      {editable ? (
        <Card>
          <CardHeader><CardTitle as="h2">{t('attendanceTitle')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {!detail.unverified.length ? <p>{t('attendanceOk')}</p> : (
              <>
                <p className="font-semibold">{t('unverifiedCount', { count: detail.unverified.length })}</p>
                <p className="text-sm text-muted-foreground">{access.canApprove ? t('excludeHint') : t('excludeNeedsApprover')}</p>
                {access.canApprove && access.canRun ? (
                  <div className="space-y-2">
                    <Checkbox label={t('selectAllDays')} checked={chosen.length === detail.unverified.length}
                      onCheckedChange={(on) => setEdits(Object.fromEntries(detail.unverified.map((d) => [d.key, { on, reason: choice(d).reason }])))} />
                    <FormField label={t('reason')}><Input value={common} maxLength={300} onChange={(e) => setCommon(e.target.value)} /></FormField>
                  </div>
                ) : null}
                <ul className="max-h-96 divide-y overflow-y-auto">
                  {detail.unverified.map((d) => (
                    <li key={d.key} className="space-y-1 py-3">
                      <p className="font-semibold">{d.code} {f.name(d.names)} · {f.date(d.workDate)}</p>
                      <p className="flex flex-wrap gap-1">{d.flags.map((x) => <StatusPill key={x} tone="warning">{t.has(`dayFlags.${x}`) ? t(`dayFlags.${x}`) : x}</StatusPill>)}</p>
                      <div className="flex flex-wrap gap-4">
                        {access.canApproveAttendance && d.flags.includes('pending_approval') ? (
                          <Link className={link} href={`/attendance/approvals?from=${d.workDate}&to=${d.workDate}`}>{t('openApprovals')}</Link>
                        ) : null}
                        {access.canViewAttendance ? <Link className={link} href={`/attendance?date=${d.workDate}&q=${encodeURIComponent(d.code)}`}>{t('openDay')}</Link> : null}
                      </div>
                      {access.canRun ? (
                        <>
                          <Checkbox label={t('exclude')} checked={choice(d).on} disabled={!access.canApprove} onCheckedChange={(on) => set(d, { on })} />
                          {choice(d).on && access.canApprove ? (
                            <Input aria-label={t('reason')} placeholder={common || t('reason')} value={choice(d).reason} maxLength={300} onChange={(e) => set(d, { reason: e.target.value })} />
                          ) : null}
                        </>
                      ) : null}
                      {stored.has(d.key) ? <p className="text-sm text-muted-foreground">{t('excluded', { reason: stored.get(d.key)! })}</p> : null}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <Problem error={check.error} />
            {access.canRun ? <Button variant="outline" loading={check.isPending} onClick={() => check.mutate({ periodId })}>{t('checkAgain')}</Button> : null}
          </CardContent>
        </Card>
      ) : null}

      {!editable && detail.exclusions.length ? (
        <Card>
          <CardHeader><CardTitle as="h2">{t('excludedTitle')}</CardTitle></CardHeader>
          <CardContent>
            <ul>{detail.exclusions.map((e) => {
              const [id, day] = e.key.split(':') as [string, string];
              const who = detail.lines.find((l) => l.employeeId === id);
              return <li key={e.key}>{who ? `${who.code} ${f.name(who.names)}` : id} · {f.date(day)} · {e.reason}</li>;
            })}</ul>
          </CardContent>
        </Card>
      ) : null}
      {detail.missing.length ? (
        <Card>
          <CardHeader><CardTitle as="h2">{t('missingTitle')}</CardTitle></CardHeader>
          <CardContent>
            <ul>{detail.missing.map((p) => <li key={p.employeeId}>{p.code} {f.name(p.names)} · {t(`missingReason.${p.reason}`)}</li>)}</ul>
            {access.canProfiles ? <Link className={link} href="/payroll/profiles">{t('openProfiles')}</Link> : null}
          </CardContent>
        </Card>
      ) : null}
      {detail.unapplied.length ? (
        <Card>
          <CardHeader><CardTitle as="h2">{t('unappliedTitle')}</CardTitle></CardHeader>
          <CardContent>
            <ul>{detail.unapplied.map((p) => <li key={p.adjustmentId}>{p.code} {f.name(p.names)}</li>)}</ul>
            <Link className={link} href="/payroll/adjustments">{t('openAdjustments')}</Link>
          </CardContent>
        </Card>
      ) : null}

      {editable && access.canRun ? (
        <div className="space-y-2">
          {reasonsMissing ? <Note>{t('reasonNeeded')}</Note> : null}
          <Problem error={calculate.error} />
          <Button loading={calculate.isPending} disabled={reasonsMissing || check.isPending} variant={run && run.status !== 'draft' ? 'outline' : 'primary'}
            onClick={() => calculate.mutate({ periodId, exclusions })}>{run ? t('recalculate') : t('calculate')}</Button>
        </div>
      ) : null}

      {!run ? (access.canRun ? null : <EmptyState title={t('notStarted')} />) : <RunReview detail={detail} />}

      {run ? (
        <OutputsPanel runId={run.id} status={run.status} people={detail.lines} userId={access.userId}
          canPayslips={access.canPayslips} canExport={access.canExport} canBank={access.canBank} />
      ) : null}

      {run ? (
        <section className="space-y-3">
          <KeyValueGrid items={[
            { label: t('calculatedBy'), value: run.calculatedBy },
            { label: t('calculatedAt'), value: f.dateTime(run.calculatedAt) },
            { label: t('firstApprovedBy'), value: run.firstApprovedBy, hidden: !run.firstApprovedBy },
            { label: t('approvedBy'), value: run.approvedBy, hidden: !run.approvedBy },
            { label: t('lockedAt'), value: f.dateTime(run.lockedAt), hidden: !run.lockedAt },
          ]} />
          {awaiting && access.canApprove ? (
            <div className="space-y-2">
              {sameApprover ? <Note>{t('sameApproverHint')}</Note> : null}
              <Problem error={approve.error} />
              <Button loading={approve.isPending} disabled={sameApprover || !detail.period.ended || stillOpen > 0 || detail.unapplied.length > 0}
                onClick={async () => {
                  const text = t('approveText', { net: f.money(run.totals.net), count: run.totals.employees });
                  if (await confirm({ title: t('approveTitle'), description: text, confirmLabel: approveLabel })) approve.mutate({ id: run.id });
                }}>{approveLabel}</Button>
            </div>
          ) : null}
          {run.status === 'approved' && access.canLock ? (
            <div className="space-y-2">
              <Problem error={lock.error} />
              <Button variant="danger" loading={lock.isPending} onClick={async () => {
                if (await confirm({ title: t('lockTitle'), description: t('lockText'), confirmLabel: t('lock'), tone: 'danger' })) lock.mutate({ id: run.id });
              }}>{t('lock')}</Button>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
