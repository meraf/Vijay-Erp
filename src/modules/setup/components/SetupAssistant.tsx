'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, Circle, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Badge, buttonVariants, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, PageHeader, ProgressBar, Skeleton, toast } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { ApiError } from '@/lib/api/client';
import { allows, useSessionUser } from '@/modules/auth/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import type { SetupStep } from '../lib/steps';
import { confirmSetupStep, fetchSetup, setupKey } from './setup-client';

function StepCard({ step, index, isNext, canManage, canImport }: { step: SetupStep; index: number; isNext: boolean; canManage: boolean; canImport: boolean }) {
  const t = useTranslations('setup');
  const all = useTranslations();
  const client = useQueryClient();
  const errorText = useApiErrorText();
  const [busy, setBusy] = useState(false);
  const base = `steps.${step.id}`;
  const detailKey = `${base}.${step.done ? 'doneDetail' : 'todoDetail'}`;
  const confirm = async () => {
    setBusy(true);
    try {
      client.setQueryData(setupKey, await confirmSetupStep(step.id));
      toast({ tone: 'success', title: t('toast.confirmed') });
    } catch (error) {
      const key = error instanceof ApiError ? `setup.errors.${error.code}` : '';
      toast({ tone: 'danger', title: key && all.has(key as never) ? all(key as never) : errorText(error).message });
    } finally { setBusy(false); }
  };
  return (
    <li>
      <Card className={cn('min-w-0', isNext && 'border-primary ring-1 ring-primary')} aria-current={isNext ? 'step' : undefined}>
        <CardHeader>
          <div className="flex items-start gap-3">
            <span aria-hidden="true" className={cn('mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full border', step.done ? 'border-success bg-success text-success-foreground' : 'border-border-strong text-muted-foreground')}>
              {step.done ? <Check className="size-5" /> : <Circle className="size-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-muted-foreground">{t('step', { n: index + 1 })}</p>
              <CardTitle as="h2" className="break-words">{t(`${base}.title` as never)}</CardTitle>
              <CardDescription className="break-words">{t(`${base}.description` as never)}</CardDescription>
            </div>
            <Badge tone={step.done ? 'success' : isNext ? 'primary' : 'neutral'} className="shrink-0">
              {step.done ? (step.by === 'confirmed' ? t('status.confirmed') : t('status.done')) : isNext ? t('status.next') : t('status.todo')}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p className="break-words text-sm">{t(detailKey as never, step.detail as never)}</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Link href={step.href} className={cn(buttonVariants({ variant: step.done ? 'secondary' : 'primary', size: 'md' }), 'w-full sm:w-auto')}>
              {t(step.done ? 'review' : 'open')}
              <ArrowRight className="size-5 rtl:rotate-180" aria-hidden="true" />
            </Link>
            {(step.id === 'items' || step.id === 'parties') && canImport ? (
              <Link href="/masterdata/import" className={cn(buttonVariants({ variant: 'secondary', size: 'md' }), 'w-full sm:w-auto')}>
                <Upload className="size-5" aria-hidden="true" />{t('importCsv')}
              </Link>
            ) : null}
            {step.confirmable && !step.done && canManage ? (
              <Button variant="secondary" onClick={() => void confirm()} loading={busy} className="w-full sm:w-auto">{t('confirm')}</Button>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </li>
  );
}

/** The plant setup checklist. Each step is ticked from the real data; confirm covers steps that start with usable defaults. */
export function SetupAssistant() {
  const t = useTranslations('setup');
  const user = useSessionUser();
  const canManage = allows(user, { permission: 'settings.manage' });
  const canImport = allows(user, { permission: 'masterdata.manage' });
  const query = useQuery({ queryKey: setupKey, queryFn: fetchSetup, refetchOnWindowFocus: true });
  const header = <PageHeader title={t('title')} description={t('description')} />;
  if (query.isPending) return <div className="flex flex-col gap-4">{header}<Skeleton className="h-28 w-full" /><Skeleton className="h-28 w-full" /><Skeleton className="h-28 w-full" /></div>;
  if (query.isError) return <div className="flex flex-col gap-4">{header}<EmptyState title={t('loadError')} action={<Button onClick={() => void query.refetch()}>{t('retry')}</Button>} /></div>;
  const status = query.data;
  return (
    <div className="flex flex-col gap-4">
      {header}
      <div className="rounded-xl border border-border bg-card p-4">
        <p className="mb-2 font-medium" role="status">{status.complete ? t('complete') : t('progress', { done: status.doneCount, total: status.total })}</p>
        <ProgressBar value={status.doneCount} max={status.total} label={t('progressLabel')} tone={status.complete ? 'success' : undefined} />
        {status.complete ? (
          <Link href="/dashboard" className={cn(buttonVariants({ variant: 'primary', size: 'md' }), 'mt-3 w-full sm:w-auto')}>{t('toDashboard')}</Link>
        ) : null}
      </div>
      <ol className="flex flex-col gap-3">
        {status.steps.map((step, index) => (
          <StepCard key={step.id} step={step} index={index} isNext={status.next === step.id} canManage={canManage} canImport={canImport} />
        ))}
      </ol>
    </div>
  );
}
