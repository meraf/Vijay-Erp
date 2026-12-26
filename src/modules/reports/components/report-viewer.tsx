'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileSpreadsheet, FileText, Save, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Button, Card, DataTable, DateField, FilterBar, Input, PageHeader, Select, toast, type DataColumn, type SortState } from '@/components/ui';
import { useSessionUser } from '@/modules/auth/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { PrintButton } from '@/modules/print/client';
import { activeFilterCount, cleanPreset } from '../lib/query';
import { LookupFilter } from './lookup-filter';
import { deletePreset, exportUrl, fetchPresets, fetchReport, reportKeys, savePreset, type FilterField, type Preset } from './report-client';

type Values = Record<string, string>;
type Row = { id: string; cells: string[] };
const ANY = '__any__';

/** One report: filter bar built from its schema, sortable paged table, totals, presets, Excel / PDF / CSV / Print. */
export function ReportViewer({ reportId, canPrint }: { reportId: string; canPrint: boolean }) {
  const t = useTranslations();
  const r = useTranslations('reports');
  const errorText = useApiErrorText();
  const user = useSessionUser();
  const queryClient = useQueryClient();

  const [draft, setDraft] = useState<Values>({});
  const [applied, setApplied] = useState<Values>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sort, setSort] = useState<SortState | null>(null);
  const [presetName, setPresetName] = useState('');
  const [presetId, setPresetId] = useState(ANY);

  const query = useMemo(() => ({ ...applied, page: String(page), pageSize: String(pageSize), ...(sort ? { sort: sort.id, dir: sort.dir } : {}) }), [applied, page, pageSize, sort]);
  const data = useQuery({ queryKey: reportKeys.view(reportId, query), queryFn: () => fetchReport(reportId, query), placeholderData: keepPreviousData });
  const presets = useQuery({ queryKey: reportKeys.presets(reportId), queryFn: () => fetchPresets(reportId) });

  const fields = data.data?.fields ?? [];
  const view = data.data?.view;
  const title = data.data ? t(data.data.report.titleKey as never) : '';

  const label = (f: FilterField) => (t.has(`reports.filters.${f.key}` as never) ? t(`reports.filters.${f.key}` as never) : f.key);
  const valueLabel = (v: string) => (t.has(`reports.values.${v}` as never) ? t(`reports.values.${v}` as never) : v);

  const save = useMutation({
    mutationFn: () => savePreset(reportId, presetName.trim(), cleanPreset(fields, draft)),
    onSuccess: (saved) => {
      setPresetName('');
      setPresetId(saved.id);
      void queryClient.invalidateQueries({ queryKey: reportKeys.presets(reportId) });
      toast({ tone: 'success', title: r('viewer.presetSaved') });
    },
    onError: (e) => toast({ tone: 'danger', title: errorText(e).message }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deletePreset(reportId, id),
    onSuccess: () => {
      setPresetId(ANY);
      void queryClient.invalidateQueries({ queryKey: reportKeys.presets(reportId) });
      toast({ tone: 'success', title: r('viewer.presetDeleted') });
    },
    onError: (e) => toast({ tone: 'danger', title: errorText(e).message }),
  });

  const apply = (values: Values) => { setApplied(values); setPage(1); };
  const loadPreset = (id: string) => {
    setPresetId(id);
    const preset = (presets.data ?? []).find((p: Preset) => p.id === id);
    if (!preset) return;
    const values = cleanPreset(fields, preset.filters);
    setDraft(values);
    apply(values);
  };
  const reset = () => { setDraft({}); apply({}); setPresetId(ANY); };

  const columns: DataColumn<Row>[] = (view?.columns ?? []).map((c, i) => ({
    id: c.key,
    header: t(c.titleKey as never),
    cell: (row) => row.cells[i] ?? '',
    sortable: true,
    align: c.type === 'quantity' || c.type === 'money' || c.type === 'integer' ? 'end' : 'start',
    mobile: i === 0 ? 'title' : 'show',
  }));
  const rows: Row[] = (view?.cells ?? []).map((cells, i) => ({ id: `${view!.page}-${i}`, cells }));
  const cleaned = cleanPreset(fields, applied);

  const control = (f: FilterField) => {
    const value = draft[f.key] ?? '';
    const set = (v: string) => setDraft((d) => ({ ...d, [f.key]: v }));
    if (f.kind === 'lookup') return <LookupFilter lookup={f.lookup} value={value} onChange={set} label={label(f)} />;
    if (f.kind === 'date') return <DateField value={value || null} onChange={(v) => set(v ?? '')} aria-label={label(f)} />;
    if (f.kind === 'enum' || f.kind === 'boolean') {
      const options = f.kind === 'enum' ? f.options.map((o) => ({ value: o, label: valueLabel(o) })) : [{ value: 'true', label: r('viewer.yes') }, { value: 'false', label: r('viewer.no') }];
      return <Select value={value || ANY} onValueChange={(v) => set(v === ANY ? '' : v)} aria-label={label(f)} options={[{ value: ANY, label: r('viewer.any') }, ...options]} />;
    }
    return <Input value={value} onChange={(e) => set(e.target.value)} inputMode={f.kind === 'number' ? 'numeric' : undefined} maxLength={f.kind === 'text' ? f.max ?? 100 : 64} aria-label={label(f)} onKeyDown={(e) => { if (e.key === 'Enter') apply(draft); }} />;
  };

  const has = (format: 'xlsx' | 'csv' | 'pdf') => view?.formats.includes(format) ?? false;
  const missing = view?.missing ?? [];
  const exportButtons = (
    <div className="flex flex-wrap gap-2">
      {has('xlsx') ? <Button variant="secondary" asChild><a href={exportUrl(reportId, 'xlsx', cleaned)}><FileSpreadsheet className="size-5" aria-hidden />{r('viewer.excel')}</a></Button> : null}
      {has('pdf') ? <Button variant="secondary" asChild><a href={exportUrl(reportId, 'pdf', cleaned)}><FileText className="size-5" aria-hidden />{r('viewer.pdf')}</a></Button> : null}
      {has('csv') ? <Button variant="secondary" asChild><a href={exportUrl(reportId, 'csv', cleaned)}><Download className="size-5" aria-hidden />{r('viewer.csv')}</a></Button> : null}
      {has('pdf') ? <PrintButton canPrint={canPrint && Boolean(user)} title={title} documentUrl={exportUrl(reportId, 'pdf', cleaned)} entityType="report" entityId={reportId} userId={user?.id ?? ''} label={r('viewer.print')} /> : null}
    </div>
  );

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4">
      <PageHeader title={title || r('viewer.loading')} breadcrumbs={[{ label: r('index.title'), href: '/reports' }]} actions={view && !missing.length ? exportButtons : null} />

      <FilterBar activeCount={activeFilterCount(applied)} onReset={reset}
        actions={<Button onClick={() => apply(draft)} loading={data.isFetching}>{r('viewer.apply')}</Button>}>
        {fields.map((f) => (
          <label key={f.key} className="flex min-w-[10rem] flex-1 flex-col gap-1.5 text-sm font-medium">
            {label(f)}
            {control(f)}
          </label>
        ))}
      </FilterBar>

      <Card className="flex flex-col gap-3 p-3 sm:flex-row sm:items-end">
        <label className="flex flex-1 flex-col gap-1.5 text-sm font-medium">
          {r('viewer.presets')}
          <Select value={presetId} onValueChange={(v) => (v === ANY ? setPresetId(ANY) : loadPreset(v))} aria-label={r('viewer.presets')}
            options={[{ value: ANY, label: r('viewer.noPreset') }, ...(presets.data ?? []).map((p) => ({ value: p.id, label: p.name }))]} />
        </label>
        {presetId !== ANY ? (
          <Button variant="secondary" onClick={() => remove.mutate(presetId)} loading={remove.isPending}><Trash2 className="size-5" aria-hidden />{r('viewer.deletePreset')}</Button>
        ) : null}
        <label className="flex flex-1 flex-col gap-1.5 text-sm font-medium">
          {r('viewer.presetName')}
          <Input value={presetName} maxLength={60} onChange={(e) => setPresetName(e.target.value)} />
        </label>
        <Button variant="secondary" disabled={!presetName.trim()} loading={save.isPending} onClick={() => save.mutate()}><Save className="size-5" aria-hidden />{r('viewer.savePreset')}</Button>
      </Card>

      {missing.length ? (
        <p role="status" className="rounded-md border border-border bg-muted p-3 text-sm">{r('viewer.choose', { filters: fields.filter((x) => missing.includes(x.key)).map(label).join(', ') })}</p>
      ) : null}
      {view?.pdfTooLong ? <p role="status" className="rounded-md border border-border bg-muted p-3 text-sm">{r('viewer.pdfLimit', { limit: view.pdfLimit, count: view.total })}</p> : null}
      {view?.truncated ? <p role="status" className="rounded-md border border-border bg-muted p-3 text-sm">{r('viewer.viewLimit', { limit: view.limit })}</p> : null}

      <DataTable<Row>
        label={title || r('viewer.loading')}
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        manual
        loading={data.isPending}
        error={data.isError ? errorText(data.error).message : undefined}
        onRetry={() => void data.refetch()}
        sort={sort}
        onSortChange={(s) => { setSort(s); setPage(1); }}
        page={view?.page ?? page}
        pageSize={pageSize}
        total={Math.min(view?.total ?? 0, view?.limit ?? 5000)}
        onPageChange={setPage}
        onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
        pageSizeOptions={[25, 50, 100, 200]}
      />

      {view?.totals ? (
        <Card className="p-4">
          <h2 className="mb-2 text-sm font-semibold">{r('viewer.totals')}</h2>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-4">
            {view.columns.map((c, i) => (c.total ? (
              <div key={c.key} className="flex items-baseline justify-between gap-3 border-b border-border pb-1">
                <dt className="text-sm text-muted-foreground">{t(c.titleKey as never)}</dt>
                <dd className="font-semibold tabular-nums">{view.totals![i]}</dd>
              </div>
            ) : null))}
          </dl>
          <p className="mt-2 text-xs text-muted-foreground">{r('viewer.totalsAll', { count: view.total })}</p>
        </Card>
      ) : null}
    </div>
  );
}
