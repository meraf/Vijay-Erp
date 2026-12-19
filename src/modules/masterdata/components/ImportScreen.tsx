'use client';

import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Download, FileUp, RotateCcw } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Badge, Button, Card, DataTable, FileDropzone, FormField, PageHeader, SegmentedControl, Select, Spinner, toast, type DataColumn } from '@/components/ui';
import { canCommit, previewCapped, problemRows, readCsvFile, MAX_FILE_BYTES, type ImportStep } from '../lib/screen-logic';
import { MasterdataTabs } from './MasterdataTabs';
import { importCsv, templateUrl, type ImportResult } from './md-client';
import { useMdError } from './use-md';

type Kind = 'items' | 'parties';
type OnExisting = 'update' | 'skip' | 'error';
type Row = ImportResult['rows'][number];

/** Upload -> preview -> fix -> commit. The preview writes nothing; the commit is all-or-nothing on the server. */
export function ImportScreen() {
  const t = useTranslations('masterdata.import');
  const err = useTranslations('masterdata.errors');
  const col = useTranslations('masterdata.csv.columns');
  const c = useTranslations('common.actions');
  const tr = useTranslations();
  const locale = useLocale();
  const mdError = useMdError();

  const [kind, setKind] = useState<Kind>('items');
  const [onExisting, setOnExisting] = useState<OnExisting>('update');
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [onlyProblems, setOnlyProblems] = useState(false);

  const step: ImportStep = result?.committed ? 'done' : result ? 'preview' : 'upload';
  const run = useMutation({
    mutationFn: (v: { commit: boolean; text: string }) => importCsv({ kind, csv: v.text, commit: v.commit, onExisting }),
    onSuccess: (r) => { setResult(r); setProblem(null); if (r.committed) toast({ title: t('done.toast'), tone: 'success' }); },
    onError: (e) => setProblem(mdError(e)),
  });

  const reset = () => { setCsv(null); setFileName(''); setResult(null); setProblem(null); setOnlyProblems(false); };
  async function pick(files: File[]) {
    const file = files[0];
    if (!file) return;
    const read = await readCsvFile(file);
    if (!read.ok) { setProblem(err(read.code)); return; }
    setCsv(read.text); setFileName(file.name); setResult(null); setProblem(null);
    run.mutate({ commit: false, text: read.text });
  }
  const rerun = (commit: boolean) => { if (csv) run.mutate({ commit, text: csv }); };

  const errorText = (e: { field: string; code: string; params?: Record<string, unknown> }) => {
    const message = tr.has(`masterdata.errors.${e.code}` as never) ? tr(`masterdata.errors.${e.code}` as never, (e.params ?? {}) as never) : e.code;
    const field = tr.has(`masterdata.csv.columns.${e.field}` as never) ? col(e.field as never) : e.field;
    return e.field === 'form' || e.field === 'file' ? message : `${field}: ${message}`;
  };
  const rows = result ? (onlyProblems ? problemRows(result) : result.rows) : [];
  const actionTone = { create: 'success', update: 'primary', unchanged: 'neutral', error: 'danger' } as const;
  const columns: DataColumn<Row>[] = [
    { id: 'row', header: t('columns.row'), mobile: 'title', hideable: false, sortable: true, accessor: (r) => r.row, cell: (r) => <span className="font-mono text-sm">{r.row}</span> },
    { id: 'code', header: t('columns.code'), accessor: (r) => r.code, cell: (r) => <span className="font-mono text-sm font-semibold break-all">{r.code}</span> },
    { id: 'action', header: t('columns.action'), accessor: (r) => r.action, cell: (r) => <Badge tone={actionTone[r.action]}>{t(`actions.${r.action}`)}</Badge> },
    { id: 'problems', header: t('columns.problems'), cell: (r) => (r.errors.length ? <ul className="list-disc ps-5 text-sm text-danger">{r.errors.map((e, i) => <li key={i} className="break-words">{errorText(e)}</li>)}</ul> : null) },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('page.title')} description={t('page.description')} />
      <MasterdataTabs />
      {problem ? <div role="alert" className="rounded-lg border border-danger bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{problem}</div> : null}

      {step === 'upload' ? (
        <Card className="flex flex-col gap-5 p-4 sm:p-6">
          <ol className="flex list-inside list-decimal flex-wrap gap-x-6 gap-y-1 text-sm font-medium text-muted-foreground" aria-label={t('steps.label')}>
            <li aria-current="step" className="text-foreground">{t('steps.upload')}</li><li>{t('steps.preview')}</li><li>{t('steps.fix')}</li><li>{t('steps.commit')}</li>
          </ol>
          <FormField label={t('kind')} required>
            <SegmentedControl size="md" value={kind} onValueChange={(v) => setKind(v as Kind)} aria-label={t('kind')} options={[{ value: 'items', label: t('kinds.items') }, { value: 'parties', label: t('kinds.parties') }]} />
          </FormField>
          <FormField label={t('onExisting')} hint={t('onExistingHint')}>
            <Select value={onExisting} onValueChange={(v) => setOnExisting(v as OnExisting)} options={[{ value: 'update', label: t('existing.update') }, { value: 'skip', label: t('existing.skip') }, { value: 'error', label: t('existing.error') }]} />
          </FormField>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => window.location.assign(templateUrl(kind, locale))}><Download aria-hidden="true" className="size-5" />{t('template')}</Button>
          </div>
          <FileDropzone accept={['.csv', 'text/csv']} maxSizeBytes={MAX_FILE_BYTES} maxFiles={1} onFiles={(f) => void pick(f)} onReject={() => setProblem(err('file_too_large'))} disabled={run.isPending} />
          <p className="text-sm text-muted-foreground">{t('hint')}</p>
          {run.isPending ? <div role="status" className="flex items-center gap-2 text-sm"><Spinner />{t('checking')}</div> : null}
        </Card>
      ) : null}

      {step === 'preview' && result ? (
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-3 p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="break-all text-sm"><FileUp aria-hidden="true" className="me-1 inline size-4" />{fileName} · {t(`kinds.${kind}`)}</p>
              <Button variant="outline" size="sm" onClick={reset}><RotateCcw aria-hidden="true" className="size-4" />{t('chooseOther')}</Button>
            </div>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label={t('summary.label')}>
              {(['create', 'update', 'unchanged', 'error'] as const).map((k) => (
                <li key={k} className="rounded-lg border border-border p-3"><div className="text-2xl font-bold tabular-nums">{result.counts[k]}</div><div className="text-sm text-muted-foreground">{t(`actions.${k}`)}</div></li>
              ))}
            </ul>
            {result.fileErrors.length ? (
              <ul role="alert" className="list-disc rounded-lg border border-danger bg-danger-soft py-3 pe-4 ps-8 text-sm text-danger">
                {result.fileErrors.map((e, i) => <li key={i}>{errorText(e)}</li>)}
              </ul>
            ) : null}
            {result.ignoredColumns.length ? <p className="break-words text-sm text-muted-foreground">{t('ignored', { columns: result.ignoredColumns.join(', ') })}</p> : null}
            {result.counts.error > 0 || result.fileErrors.length > 0 ? <p className="text-sm font-medium">{t('fixHint')}</p> : <p className="text-sm font-medium">{t('readyHint')}</p>}
            {previewCapped(result) ? <p className="text-sm text-muted-foreground">{t('capped', { count: result.rows.length })}</p> : null}
          </Card>
          {result.counts.error > 0 ? (
            <SegmentedControl size="md" fullWidth={false} value={onlyProblems ? 'problems' : 'all'} onValueChange={(v) => setOnlyProblems(v === 'problems')} aria-label={t('view')} options={[{ value: 'all', label: t('viewAll') }, { value: 'problems', label: t('viewProblems', { count: result.counts.error }) }]} />
          ) : null}
          <DataTable label={t('tableLabel')} columns={columns} rows={rows} getRowId={(r) => String(r.row)} defaultSort={null} pageSize={25} layout="auto" emptyState={<p className="p-6 text-center text-sm text-muted-foreground">{t('noRows')}</p>} />
          <div className="sticky bottom-0 -mx-1 flex flex-wrap justify-end gap-2 border-t border-border bg-background/95 px-1 py-3 backdrop-blur">
            <Button variant="outline" size="lg" onClick={reset}>{c('cancel')}</Button>
            <Button variant="secondary" size="lg" loading={run.isPending && run.variables?.commit === false} onClick={() => rerun(false)}>{t('recheck')}</Button>
            <Button size="lg" disabled={!canCommit(result)} loading={run.isPending && run.variables?.commit === true} onClick={() => rerun(true)}>{t('commit', { count: result.counts.create + result.counts.update })}</Button>
          </div>
        </div>
      ) : null}

      {step === 'done' && result ? (
        <Card className="flex flex-col items-start gap-4 p-4 sm:p-6">
          <div role="status" className="flex items-start gap-3"><CheckCircle2 aria-hidden="true" className="mt-0.5 size-7 shrink-0 text-success" /><div><p className="text-lg font-semibold">{t('done.title')}</p><p className="text-sm text-muted-foreground">{t('done.body', { created: result.counts.create, updated: result.counts.update, unchanged: result.counts.unchanged })}</p></div></div>
          <Button onClick={reset}>{t('done.again')}</Button>
        </Card>
      ) : null}
    </div>
  );
}
