'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, ShieldCheck } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  Button, ConfirmDialog, DataTable, EmptyState, PageHeader, SearchInput, SegmentedControl, Skeleton, StatusPill, formatBytes, type DataColumn,
} from '@/components/ui';
import { ApiError, apiFetch } from '@/lib/api/client';
import type { overview } from '@/modules/backup/server';
import type { BackupItem } from '../../../../scripts/lib/backup-ops.mjs';
import { filterBackups, isOverdue, stateOf, type BackupState } from '../lib/filter';

type Overview = Awaited<ReturnType<typeof overview>>;
const KNOWN = ['busy', 'not_configured', 'server_only', 'not_found', 'verify_failed', 'dump_failed', 'storage_missing', 'write_failed', 'retention_failed'];
const TONE = { verified: 'success', damaged: 'danger', unchecked: 'neutral' } as const;
const EXPORT_COMMANDS = 'pg_dump --format=custom --no-owner "$DATABASE_URL" > rebar.dump\nnode --env-file=.env scripts/storage-copy.mjs --from vercel-blob --to local';

export function BackupsScreen({ canMaintain }: { canMaintain: boolean }) {
  const t = useTranslations('backup');
  const format = useFormatter();
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const [state, setState] = useState<BackupState | 'all'>('all');
  const [asking, setAsking] = useState(false);
  const query = useQuery({
    queryKey: ['backups'],
    queryFn: () => apiFetch<Overview>('/api/system/backups'),
    refetchInterval: (q) => (q.state.data?.mode === 'server' && q.state.data.running ? 3_000 : 30_000),
  });
  const refresh = () => client.invalidateQueries({ queryKey: ['backups'] });
  const run = useMutation({ mutationFn: () => apiFetch('/api/system/backups', { method: 'POST', mutationId: true }), onSettled: refresh });
  const verify = useMutation({
    mutationFn: (name: string) => apiFetch(`/api/system/backups/${encodeURIComponent(name)}/verify`, { method: 'POST', mutationId: true }),
    onSettled: refresh,
  });
  const maintain = useMutation({
    mutationFn: (on: boolean) => apiFetch('/api/system/maintenance', { method: 'POST', body: { on }, mutationId: true }),
    onSettled: refresh,
  });

  const errorText = (code: string, params: Record<string, unknown> = {}) =>
    t(`errors.${KNOWN.includes(code) ? code : 'unknown'}`, { name: String(params.name ?? '') });
  const when = (value: string) => format.dateTime(new Date(value), { dateStyle: 'medium', timeStyle: 'short' });
  const failed = [run, verify, maintain].find((m) => m.error)?.error;

  const header = <PageHeader title={t('title')} description={t('description')} />;
  if (query.isPending) return <main className="space-y-4 p-4" aria-busy="true">{header}<Skeleton className="h-24" /><Skeleton className="h-64" /></main>;
  if (!query.data) {
    return (
      <main className="space-y-4 p-4">
        {header}
        <p role="alert">{t('loadFailed')}</p>
        <Button onClick={() => void query.refetch()}>{t('retry')}</Button>
      </main>
    );
  }
  const data = query.data;

  const maintenance = (
    <section aria-labelledby="maintenance-title" className="space-y-2 rounded-lg border p-4">
      <h2 id="maintenance-title" className="font-semibold">{t('maintenance.title')}</h2>
      <p className="text-sm text-muted-foreground">{t(data.maintenance ? 'maintenance.on' : 'maintenance.off')}</p>
      {canMaintain && (
        <Button variant={data.maintenance ? 'primary' : 'outline'} loading={maintain.isPending} onClick={() => (data.maintenance ? maintain.mutate(false) : setAsking(true))}>
          {t(data.maintenance ? 'maintenance.disable' : 'maintenance.enable')}
        </Button>
      )}
      <ConfirmDialog
        open={asking} onOpenChange={setAsking} tone="danger" title={t('maintenance.confirmTitle')} description={t('maintenance.confirmBody')}
        confirmLabel={t('maintenance.enable')} onConfirm={() => maintain.mutate(true)}
      />
    </section>
  );
  const alert = failed && <p role="alert" className="rounded-lg border border-danger p-3">{errorText(failed instanceof ApiError ? failed.code : 'unknown', failed instanceof ApiError ? failed.params : {})}</p>;

  if (data.mode === 'hosted') {
    return (
      <main className="mx-auto max-w-4xl space-y-4 p-4">
        {header}
        {alert}
        <section className="space-y-3 rounded-lg border p-4">
          <h2 className="font-semibold">{t('hosted.title')}</h2>
          <p>{t('hosted.body')}</p>
          <p>{t('hosted.export')}</p>
          <pre dir="ltr" className="overflow-x-auto rounded bg-muted p-3 text-sm"><code>{EXPORT_COMMANDS}</code></pre>
          <p className="text-sm text-muted-foreground">{t('hosted.guide')}</p>
        </section>
        {maintenance}
      </main>
    );
  }

  const columns: DataColumn<BackupItem>[] = [
    { id: 'createdAt', header: t('col.created'), accessor: (b) => b.createdAt, sortable: true, mobile: 'title', cell: (b) => when(b.createdAt) },
    { id: 'size', header: t('col.size'), accessor: (b) => b.size, sortable: true, sortType: 'number', align: 'end', cell: (b) => formatBytes(b.size) },
    { id: 'state', header: t('col.state'), accessor: (b) => stateOf(b), sortable: true, cell: (b) => <StatusPill tone={TONE[stateOf(b)]}>{t(`state.${stateOf(b)}`)}</StatusPill> },
    { id: 'offsite', header: t('col.offsite'), accessor: (b) => b.offsite ?? '', cell: (b) => t(`offsite.${b.offsite ?? 'none'}`) },
  ];
  const last = data.lastRun;

  return (
    <main className="mx-auto max-w-5xl space-y-4 p-4">
      {header}
      {data.missing.length > 0 && <p role="alert" className="rounded-lg border border-danger p-3">{errorText('not_configured', { name: data.missing.join(', ') })}</p>}
      {last && !last.ok && (
        <p role="alert" className="rounded-lg border border-danger p-3">{t('lastFailed', { date: when(last.at) })} {errorText(last.code ?? 'unknown')}</p>
      )}
      {data.missing.length === 0 && isOverdue(data.items, query.dataUpdatedAt) && <p role="status" className="rounded-lg border border-warning p-3">{t('overdue')}</p>}
      {alert}
      <div className="flex flex-wrap items-center gap-3">
        <Button loading={run.isPending || data.running} disabled={data.missing.length > 0} onClick={() => run.mutate()}>
          {t(data.running ? 'running' : 'runNow')}
        </Button>
        <p className="text-sm text-muted-foreground">{t('keep', data.keep)}</p>
        <p className="text-sm text-muted-foreground">{t(data.offsite ? 'offsiteOn' : 'offsiteOff')}</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchInput value={search} onValueChange={setSearch} label={t('search')} placeholder={t('search')} />
        <SegmentedControl
          aria-label={t('col.state')} value={state} onValueChange={(v) => setState(v as BackupState | 'all')}
          options={(['all', 'verified', 'unchecked', 'damaged'] as const).map((value) => ({ value, label: t(`state.${value}`) }))}
        />
      </div>
      <DataTable
        label={t('title')} columns={columns} rows={filterBackups(data.items, search, state)} getRowId={(b) => b.name}
        defaultSort={{ id: 'createdAt', dir: 'desc' }}
        emptyState={<EmptyState title={t('empty.title')} description={t('empty.body')} />}
        rowActions={(b) => (
          <div className="flex gap-2">
            <Button variant="outline" disabled={data.running || verify.isPending} onClick={() => verify.mutate(b.name)}>
              <ShieldCheck aria-hidden="true" className="size-4" />{t('verify')}
            </Button>
            <Button asChild variant="outline">
              <a href={`/api/system/backups/${encodeURIComponent(b.name)}/download`} download><Download aria-hidden="true" className="size-4" />{t('download')}</a>
            </Button>
          </div>
        )}
      />
      <p className="text-sm text-muted-foreground">{t('drill')}</p>
      {maintenance}
    </main>
  );
}
