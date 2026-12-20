'use client';

import { useQuery } from '@tanstack/react-query';
import { Download, Printer, ScanLine } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Button, EmptyState, Input, PageHeader, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger, toCsv } from '@/components/ui';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { useSearchParams } from 'next/navigation';
import { ApiError } from '@/lib/api/client';
import { buildBatchFlow, buildBatchTree, buildLotTree } from '../lib/trace-graph';
import type { BatchTrace, LotTrace } from '../lib/trace-types';
import { cleanScan, EXISTING_ROUTES } from '../lib/screen-logic';
import { batKeys, fetchBatchTrace, fetchLotTrace, fetchWeighbridgeTrace, scanCode } from './batches-client';
import { BatchStatusPill } from './BatchStatusPill';
import { flattenTree, TraceFlow, TraceTree } from './TraceViews';
import { useBatError } from './use-bat';

type Target = { kind: 'batch'; id: string } | { kind: 'lot'; no: string } | { kind: 'wb'; id: string } | null;

/** Trace by scanning or typing a batch, bundle or lot number. URL: ?batch=<id> | ?lot=<no> | ?wb=<weighbridge id>. */
export function TraceScreen() {
  const t = useTranslations('bat.trace');
  const tn = useTranslations();
  const locale = useLocale();
  const batError = useBatError();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => { input.current?.focus(); }, []);

  const target: Target = params.get('batch') ? { kind: 'batch', id: params.get('batch')! } : params.get('lot') ? { kind: 'lot', no: params.get('lot')! } : params.get('wb') ? { kind: 'wb', id: params.get('wb')! } : null;
  const go = (qs: string) => router.replace(`${pathname}?${qs}`);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const code = cleanScan(text);
    if (!code) return;
    setBusy(true); setMessage(null);
    try {
      const batch = await scanCode(code);
      go(`batch=${batch.id}`);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'code_not_found') {
        try {
          const lots = await fetchLotTrace({ lotNo: code });
          if (lots.lots.length) { go(`lot=${encodeURIComponent(code)}`); setBusy(false); return; }
        } catch { /* fall through to the message below */ }
        setMessage(t('notFound'));
      } else setMessage(batError.text(error));
    } finally { setBusy(false); }
  }

  const batch = useQuery({ queryKey: batKeys.trace(target), queryFn: () => fetchBatchTrace((target as { id: string }).id), enabled: target?.kind === 'batch' });
  const lot = useQuery({
    queryKey: batKeys.trace(target), enabled: target?.kind === 'lot' || target?.kind === 'wb',
    queryFn: () => (target?.kind === 'wb' ? fetchWeighbridgeTrace(target.id) : fetchLotTrace({ lotNo: (target as { no: string }).no })),
  });
  const active = target?.kind === 'batch' ? batch : lot;
  const opts = useMemo(() => ({ locale, existingRoutes: EXISTING_ROUTES }), [locale]);
  const batchTrace = batch.data as unknown as BatchTrace | undefined;
  const lotTrace = lot.data as unknown as LotTrace | undefined;
  const roots = useMemo(() => (batchTrace ? [buildBatchTree(batchTrace, opts)] : lotTrace ? buildLotTree(lotTrace, opts) : []), [batchTrace, lotTrace, opts]);
  const flow = useMemo(() => (batchTrace ? buildBatchFlow(batchTrace, opts) : null), [batchTrace, opts]);

  function exportCsv() {
    const headers = [t('csvDepth'), t('csvKind'), t('csvTitle'), t('csvDetail'), t('csvQty')];
    const blob = new Blob([`\uFEFF${toCsv(headers, flattenTree(roots, (k) => tn(k as never)))}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `trace-${batchTrace?.batch.batchNo ?? target?.kind ?? 'lot'}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} breadcrumbs={[{ label: t('crumb'), href: '/batches' }, { label: t('title') }]} />
      <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row print:hidden" role="search">
        <div className="relative flex-1">
          <ScanLine aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={120} autoComplete="off" autoCapitalize="characters" enterKeyHint="search" aria-label={t('scanLabel')} placeholder={t('scanPlaceholder')} className="min-h-12 ps-10 font-mono" />
        </div>
        <Button type="submit" size="lg" loading={busy}>{t('find')}</Button>
      </form>
      {message ? <p role="alert" className="rounded-lg border border-warning bg-warning-soft p-3 text-sm">{message}</p> : null}
      {!target ? <EmptyState title={t('emptyTitle')} description={t('emptyBody')} /> : active.isLoading ? <Skeleton className="h-64 w-full" /> : active.isError ? (
        <EmptyState title={t('loadError')} description={batError.text(active.error)} action={<Button size="lg" onClick={() => void active.refetch()}>{t('retry')}</Button>} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {batchTrace ? (
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/batches/${batchTrace.batch.id}`} className="break-all font-mono text-lg font-semibold underline underline-offset-4">{batchTrace.batch.batchNo}</Link>
                <BatchStatusPill status={batchTrace.batch.status} />
                <span className="text-sm text-muted-foreground">{batchTrace.batch.productCode}{batchTrace.batch.heatNumber ? ` · ${batchTrace.batch.heatNumber}` : ''}</span>
              </div>
            ) : <p className="font-semibold">{t('lotResult', { count: lotTrace?.lots.length ?? 0 })}</p>}
            <div className="flex gap-2 print:hidden">
              <Button variant="outline" size="lg" onClick={exportCsv}><Download aria-hidden="true" className="size-5" />{t('exportCsv')}</Button>
              <Button variant="outline" size="lg" onClick={() => window.print()}><Printer aria-hidden="true" className="size-5" />{t('print')}</Button>
            </div>
          </div>
          {roots.length === 0 ? <EmptyState title={t('noLinks')} /> : (
            <Tabs defaultValue="tree">
              <TabsList aria-label={t('views')} className="print:hidden"><TabsTrigger value="tree">{t('tabTree')}</TabsTrigger>{flow ? <TabsTrigger value="flow">{t('tabFlow')}</TabsTrigger> : null}</TabsList>
              <TabsContent value="tree"><TraceTree roots={roots} /></TabsContent>
              {flow ? <TabsContent value="flow"><TraceFlow flow={flow} rtl={false} /></TabsContent> : null}
            </Tabs>
          )}
        </>
      )}
    </div>
  );
}
