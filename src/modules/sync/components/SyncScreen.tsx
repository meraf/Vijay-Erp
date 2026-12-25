'use client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import type { readOverview } from '@/modules/sync/server/status';

export function SyncScreen({ canManage }: { canManage: boolean }) {
  const t = useTranslations('sync_admin');
  const format = useFormatter();
  const q = useQuery({ queryKey: ['sync-admin'], queryFn: () => apiFetch<Awaited<ReturnType<typeof readOverview>>>('/api/sync/admin'), refetchInterval: 10_000 });
  const pause = useMutation({
    mutationFn: (paused: boolean) => apiFetch('/api/sync/admin', { method: 'POST', body: JSON.stringify({ paused }), headers: { 'content-type': 'application/json' } }),
    onSuccess: () => q.refetch(),
  });
  if (q.isPending) return <p role="status" className="p-4">{t('loading')}</p>;
  if (!q.data) return <p role="alert" className="p-4">{t('failed')}</p>;
  const d = q.data;
  const when = (v: string) => format.dateTime(new Date(v), { dateStyle: 'medium', timeStyle: 'short' });
  const facts = [
    [t('last'), d.status.lastSyncedAt ? when(d.status.lastSyncedAt) : t('never')],
    [t('pending'), String(d.status.pending)],
    [t('lag'), t('minutes', { n: Math.ceil(d.lagSeconds / 60) })],
    [t('schema'), d.schema ?? '-'],
  ];
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">{t('title')}</h1>
      <dl className="grid gap-2 sm:grid-cols-2">
        {facts.map(([k, v]) => (<div key={k} className="rounded-lg border p-3"><dt className="text-sm opacity-70">{k}</dt><dd className="font-medium break-words">{v}</dd></div>))}
      </dl>
      {d.error && <p role="alert" className="rounded-lg border border-red-500 p-3">{t('error')} <code className="break-all">{d.error}</code></p>}
      {canManage && <button type="button" className="min-h-11 rounded-lg border px-4" disabled={pause.isPending} onClick={() => pause.mutate(!d.paused)}>{t(d.paused ? 'resume' : 'pause')}</button>}
      {pause.isError && <p role="alert">{t('failed')}</p>}
      <h2 className="font-semibold">{t('byTable')}</h2>
      {d.tables.length === 0 ? <p>{t('empty')}</p> : <ul>{d.tables.map((x) => (<li key={x.table} className="flex justify-between border-b py-2"><code>{x.table}</code><span>{x.pending}</span></li>))}</ul>}
      <h2 className="font-semibold">{t('conflicts')}</h2>
      {d.conflicts.length === 0 ? <p>{t('noConflicts')}</p> : <ul>{d.conflicts.map((c) => (<li key={c.id} className="border-b py-2 break-all"><code>{c.table}</code> · <code>{c.rowId}</code> · {when(c.at)}</li>))}</ul>}
    </main>
  );
}
