'use client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { Button, toast, useConfirm } from '@/components/ui';
import { ApiError, apiFetch } from '@/lib/api/client';
import type { readAdmin } from '@/modules/sync/server/status';
import type { ConflictAction } from '../conflicts';

type Data = Awaited<ReturnType<typeof readAdmin>>;
type Command = { action: 'pause'; paused: boolean } | { action: 'now' } | { action: 'resolve'; id: string; choice: ConflictAction };

export function SyncScreen({ canManage }: { canManage: boolean }) {
  const t = useTranslations('sync_admin');
  const errors = useTranslations('sync.errors');
  const format = useFormatter();
  const confirm = useConfirm();
  const q = useQuery({ queryKey: ['sync-admin'], queryFn: () => apiFetch<Data>('/api/sync/admin'), refetchInterval: 10_000 });
  const send = useMutation({
    mutationFn: (command: Command) => apiFetch('/api/sync/admin', { method: 'POST', body: command, mutationId: true }),
    onSuccess: (_, command) => {
      if (command.action === 'now') toast({ title: t('requested'), tone: 'success' });
      void q.refetch();
    },
    onError: (error) => {
      const code = error instanceof ApiError ? error.code.replace('sync.errors.', '') : '';
      toast({ title: errors.has(code) ? errors(code) : t('failed'), tone: 'danger' });
      void q.refetch();
    },
  });
  if (q.isPending) return <p role="status" className="p-4">{t('loading')}</p>;
  if (!q.data) return <p role="alert" className="p-4">{t('failed')}</p>;
  const d = q.data;
  const plant = d.role === 'site';
  const when = (v: string) => format.dateTime(new Date(v), { dateStyle: 'medium', timeStyle: 'short' });
  const reason = (stored: string) => {
    const code = stored.replace('sync.errors.', '');
    return errors.has(code) ? errors(code, { local: '?', remote: '?', table: '?' }) : stored;
  };
  const lastError = (() => {
    if (!d.error) return null;
    try {
      const e = JSON.parse(d.error) as { code: string; params?: Record<string, string> };
      const code = e.code.replace('sync.errors.', '');
      return errors.has(code) ? errors(code, e.params) : e.code;
    } catch { return d.error; }
  })();
  const facts = plant
    ? [
      [t('last'), d.status.lastSyncedAt ? when(d.status.lastSyncedAt) : t('never')],
      [t('pending'), String(d.status.pending)],
      [t('lag'), t('minutes', { n: Math.ceil(d.lagSeconds / 60) })],
      [t('filesWaiting'), String(d.filesWaiting)],
      [t('filesFailed'), String(d.filesFailed)],
      [t('schema'), d.schema ?? '-'],
    ]
    : [[t('lastReceived'), d.lastReceived ? when(d.lastReceived) : t('never')]];

  async function decide(id: string, choice: ConflictAction) {
    if (choice !== 'keep_head_office' && !(await confirm({ title: t(`choice.${choice}`), description: t(`confirm.${choice}`), tone: 'danger' }))) return;
    send.mutate({ action: 'resolve', id, choice });
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">{t('title')}</h1>
      <dl className="grid gap-2 sm:grid-cols-2">
        {facts.map(([k, v]) => (<div key={k} className="rounded-lg border p-3"><dt className="text-sm text-muted-foreground">{k}</dt><dd className="break-words font-medium">{v}</dd></div>))}
      </dl>
      {lastError && <p role="alert" className="break-words rounded-lg border border-red-500 p-3">{t('error')} {lastError}</p>}
      {plant && canManage && (
        <div className="flex flex-wrap gap-2">
          <Button className="min-h-11" disabled={!d.enabled || d.paused || send.isPending} onClick={() => send.mutate({ action: 'now' })}>{t('now')}</Button>
          <Button variant="secondary" className="min-h-11" disabled={send.isPending} onClick={() => send.mutate({ action: 'pause', paused: !d.paused })}>{t(d.paused ? 'resume' : 'pause')}</Button>
        </div>
      )}
      {plant && d.problems.length > 0 && (
        <section>
          <h2 className="font-semibold">{t('fileProblems')}</h2>
          <ul>{d.problems.map((p) => (<li key={`${p.source}:${p.id}`} className="border-b py-2 break-all">{t(`source.${p.source}`)} · <code>{p.id}</code><br />{reason(p.error)} · {t('attempts', { n: p.attempts })}</li>))}</ul>
        </section>
      )}
      {plant && (
        <section>
          <h2 className="font-semibold">{t('byTable')}</h2>
          {d.tables.length === 0 ? <p>{t('empty')}</p> : <ul>{d.tables.map((x) => (<li key={x.table} className="flex justify-between gap-2 border-b py-2"><code className="break-all">{x.table}</code><span>{x.pending}</span></li>))}</ul>}
        </section>
      )}
      <section>
        <h2 className="font-semibold">{t('conflicts')}</h2>
        {d.conflicts.length === 0 ? <p>{t('noConflicts')}</p> : (
          <ul className="space-y-3">
            {d.conflicts.map((c) => (
              <li key={c.id} className="space-y-2 rounded-lg border p-3">
                <p className="break-all"><code>{c.table}</code> · <code>{c.rowId}</code> · {when(c.at)}</p>
                <dl className="space-y-1">
                  {c.changes.map((x) => (
                    <div key={x.field} className="break-all">
                      <dt className="text-sm text-muted-foreground"><code>{x.field}</code></dt>
                      <dd>{t('plantValue')} {x.plant || '-'}</dd>
                      <dd>{t('headValue')} {x.headOffice || '-'}</dd>
                    </div>
                  ))}
                </dl>
                {c.resolution ? <p className="text-sm font-medium">{t(`outcome.${c.resolution}`)}</p> : canManage && (
                  <div className="flex flex-wrap gap-2">
                    {c.actions.map((choice) => (<Button key={choice} variant="secondary" className="min-h-11" disabled={send.isPending} onClick={() => void decide(c.id, choice)}>{t(`choice.${choice}`)}</Button>))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
