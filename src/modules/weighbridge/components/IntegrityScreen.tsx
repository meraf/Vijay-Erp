'use client';
import { useQuery } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button, Card, CardContent, EmptyState, PageHeader, SegmentedControl, Skeleton, StatusPill } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import { useSessionUser } from '@/modules/auth/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { PrintButton } from '@/modules/print/client';
import type { IntegritySummary } from '../lib/integrity';

const FIELD = 'min-h-11 w-full rounded-md border border-border bg-transparent px-3';
const TONE = { ok: 'success', altered: 'danger', missing: 'warning' } as const;
type Checked = IntegritySummary & { scopeId: string; label: string };

export function IntegrityScreen({ initialId, today, canPrint }: { initialId?: string; today: string; canPrint: boolean }) {
  const t = useTranslations('wb_report.integrity');
  const tw = useTranslations('weighbridge');
  const errorText = useApiErrorText();
  const userId = useSessionUser()?.id ?? '';
  const [mode, setMode] = useState<'visit' | 'range'>('visit');
  const [report, setReport] = useState('');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [run, setRun] = useState<{ query: string; n: number } | null>(initialId ? { query: `id=${encodeURIComponent(initialId)}`, n: 0 } : null);

  const result = useQuery({
    queryKey: ['weighbridge', 'integrity', run?.query, run?.n], enabled: run !== null, retry: false,
    staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false,
    queryFn: () => apiFetch<Checked>(`/api/weighbridge/integrity?${run!.query}`),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const params = new URLSearchParams(mode === 'visit' ? { report: report.trim() } : { from, to });
    setRun({ query: params.toString(), n: (run?.n ?? 0) + 1 });
  };
  const data = result.data;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} />
      <Card><CardContent className="p-4">
        <form onSubmit={submit} className="flex flex-col gap-3">
          <SegmentedControl value={mode} onValueChange={(v) => setMode(v === 'range' ? 'range' : 'visit')} aria-label={t('title')}
            options={[{ value: 'visit', label: t('byVisit') }, { value: 'range', label: t('byRange') }]} />
          <div className="grid gap-3 sm:grid-cols-2">
            {mode === 'visit' ? (
              <label className="space-y-1">{t('reportNo')}<input className={FIELD} value={report} onChange={(e) => setReport(e.target.value)} required maxLength={60} /></label>
            ) : (
              <>
                <label className="space-y-1">{t('from')}<input type="date" className={FIELD} value={from} max={to} onChange={(e) => setFrom(e.target.value)} required /></label>
                <label className="space-y-1">{t('to')}<input type="date" className={FIELD} value={to} min={from} onChange={(e) => setTo(e.target.value)} required /></label>
              </>
            )}
          </div>
          <Button type="submit" loading={result.isFetching} className="self-start"><ShieldCheck className="size-5" aria-hidden />{t('run')}</Button>
        </form>
      </CardContent></Card>

      {result.isFetching ? <Skeleton className="h-40 w-full" />
        : result.isError ? <p role="alert" className="text-danger">{errorText(result.error).message}</p>
        : !data ? <EmptyState title={t('idle')} />
        : (
          <section className="space-y-3" aria-live="polite">
            <div className="flex flex-wrap items-center gap-2">
              {(['ok', 'altered', 'missing'] as const).map((s) => <StatusPill key={s} tone={TONE[s]}>{t(s)}: {data.counts[s]}</StatusPill>)}
              {canPrint && run ? (
                <PrintButton label={t('exportPdf')} title={data.label} userId={userId} entityType="weighbridge_integrity" entityId={data.scopeId}
                  documentUrl={`/api/weighbridge/integrity/pdf?${run.query}`} />
              ) : null}
            </div>
            {!data.results.length ? <EmptyState title={t('none')} /> : (
              <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                {data.results.map((r) => (
                  <li key={`${r.transactionId}-${r.passNo}-${r.slot}`} className="space-y-1 break-words rounded-lg border border-border p-3 text-sm">
                    <Link className="inline-flex min-h-11 items-center font-semibold underline" href={`/weighbridge/transactions/${r.transactionId}`}>{r.reportNo}</Link>
                    <p>{t('passSlot', { pass: r.passNo, slot: tw(`slot.${r.slot}` as never) })}</p>
                    <StatusPill tone={TONE[r.status]}>{t(r.status)}</StatusPill>
                  </li>
                ))}
              </ul>
            )}
            <p className="break-all text-xs text-muted-foreground">{t('digest')}: {data.digest}</p>
          </section>
        )}
    </div>
  );
}
