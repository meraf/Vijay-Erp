'use client';

import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Download, Eraser, FileText, LogIn, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import {
  Button, Card, CardContent, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
  EmptyState, formatBytes, PageHeader, ProgressBar, Skeleton, StatusPill, toast, useConfirm, type StatusTone,
} from '@/components/ui';
import { buttonVariants } from '@/components/ui/button-variants';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useSessionUser } from '@/modules/auth/client';
import { nextQuery } from '@/modules/auth/lib/public-paths';
import { useOutbox } from '../client/hooks';
import { offlineRuntime } from '../client/runtime';
import { OfflineError } from '../client/types';
import {
  buildRows, canDiscard, canEdit, canRetry, errorKey, exportFileName, needsSignIn, parseBody, percent, type OutboxRow,
} from '../lib/status-view';

const statusTone: Record<OutboxRow['status'], StatusTone> = { held: 'neutral', pending: 'info', sending: 'info', failed: 'danger' };

/** Failure text for an OfflineError thrown by an outbox action. */
function useActionError() {
  const t = useTranslations('offline.errors');
  return (error: unknown) => {
    const code = error instanceof OfflineError ? error.code : 'server_error';
    return t.has(code) ? t(code) : t('rejected');
  };
}

export function OutboxView() {
  const t = useTranslations('sync');
  const te = useTranslations('offline.errors');
  const format = useFormatter();
  const confirm = useConfirm();
  const actionError = useActionError();
  const pathname = usePathname();
  const user = useSessionUser();
  const view = useOutbox();
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<OutboxRow | null>(null);
  const [details, setDetails] = useState<string | null>(null);

  const usage = useQuery({
    queryKey: ['outbox-storage'],
    queryFn: () => offlineRuntime().storageUsage(),
    refetchInterval: 30_000,
    networkMode: 'always',
  });

  const rows = useMemo(() => (view ? buildRows(view, user?.id ?? null) : []), [view, user?.id]);
  const summary = view?.summary ?? null;
  const signIn = needsSignIn(summary, rows);
  const failedCount = summary?.failed ?? 0;

  async function run(key: string, action: () => Promise<void>) {
    setBusy(key);
    try {
      await action();
    } catch (error) {
      toast({ title: actionError(error), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  }

  const retry = (row: OutboxRow) => run(row.id, () => offlineRuntime().outbox.retry(row.id));
  const retryAll = () => run('all', () => offlineRuntime().outbox.retryAll());

  async function discard(row: OutboxRow) {
    const go = await confirm({ title: t('confirm.discardTitle'), description: t('confirm.discardBody'), confirmLabel: t('actions.discard'), cancelLabel: t('actions.cancel'), tone: 'danger' });
    if (go) await run(row.id, () => offlineRuntime().outbox.discard(row.id));
  }

  async function exportFailed() {
    await run('export', async () => {
      const json = await offlineRuntime().outbox.exportFailed();
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = exportFileName(new Date());
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    });
  }

  async function clearCache() {
    const go = await confirm({ title: t('confirm.clearCacheTitle'), description: t('confirm.clearCacheBody'), confirmLabel: t('actions.clearCache'), cancelLabel: t('actions.cancel') });
    if (go) await run('cache', async () => { await offlineRuntime().clearCache(); toast({ title: t('cacheCleared'), tone: 'success' }); });
  }

  const when = (ms: number) => format.dateTime(new Date(ms), { dateStyle: 'short', timeStyle: 'short' });

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <>
            <Button variant="primary" size="md" disabled={rows.every((row) => !canRetry(row))} loading={busy === 'all'} onClick={() => void retryAll()}>
              <RefreshCw aria-hidden="true" className="size-5" />{t('actions.retryAll')}
            </Button>
            <Button variant="outline" size="md" disabled={failedCount === 0} loading={busy === 'export'} onClick={() => void exportFailed()}>
              <Download aria-hidden="true" className="size-5" />{t('actions.export')}
            </Button>
          </>
        }
      />

      {signIn ? (
        <div role="alert" className="flex flex-col gap-2 rounded-lg border border-danger/40 bg-danger-soft p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="font-medium">{t('paused')}</p>
          <Link href={`/login${nextQuery(pathname)}`} className={cn(buttonVariants({ variant: 'primary', size: 'md' }), 'shrink-0')}>
            <LogIn aria-hidden="true" className="size-5" />{t('actions.signInAgain')}
          </Link>
        </div>
      ) : null}

      {summary && summary.otherUser > 0 ? <p role="note" className="rounded-lg border border-border bg-muted p-3 text-sm">{t('otherUser', { count: summary.otherUser })}</p> : null}

      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
        <StatusPill tone="info">{t('summary.pending', { count: summary?.pending ?? 0 })}</StatusPill>
        <StatusPill tone={failedCount > 0 ? 'danger' : 'success'}>{t('summary.failed', { count: failedCount })}</StatusPill>
      </div>

      {!view ? (
        <div className="space-y-3" aria-busy="true"><Skeleton className="h-28 w-full" /><Skeleton className="h-28 w-full" /></div>
      ) : rows.length === 0 ? (
        <EmptyState title={t('empty')} icon={<FileText />} />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {rows.map((row) => {
            const key = errorKey(row.errorCode, te.has);
            const progress = row.kind === 'file' && row.status === 'sending' ? percent(view.progress[row.id]) : null;
            const open = details === row.id;
            return (
              <li key={row.id}>
                <Card className={cn('h-full', row.status === 'failed' && 'border-danger/50')}>
                  <CardContent className="flex flex-col gap-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="min-w-0 flex-1 break-words text-base font-semibold">{row.label}</p>
                      <StatusPill tone={statusTone[row.status]} className="whitespace-normal text-start leading-tight">{t(`status.${row.status}`)}</StatusPill>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {when(row.createdAt)} · {t('attempts', { count: row.attempts })}
                      {row.fileName ? ` · ${row.fileName}${row.size !== null ? ` (${formatBytes(row.size)})` : ''}` : ''}
                    </p>
                    {key ? (
                      <p role="alert" className="flex items-start gap-2 text-sm font-medium">
                        <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                        <span className="min-w-0 break-words">{te(key, row.errorParams as never)}</span>
                      </p>
                    ) : null}
                    {progress !== null ? <ProgressBar value={progress} label={t('uploadProgress', { percent: progress })} showValue /> : null}
                    {open ? (
                      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 break-all rounded-md bg-muted p-3 text-xs">
                        <dt className="font-semibold">{t('details.route')}</dt><dd>{row.method ? `${row.method} ` : ''}{row.route}</dd>
                        {row.errorCode ? (<><dt className="font-semibold">{t('details.code')}</dt><dd>{row.errorCode}</dd></>) : null}
                        {row.parentId ? (<><dt className="font-semibold">{t('details.record')}</dt><dd>{row.parentId}</dd></>) : null}
                        {row.body !== null ? (<><dt className="font-semibold">{t('details.payload')}</dt><dd><pre className="whitespace-pre-wrap">{JSON.stringify(row.body, null, 2)}</pre></dd></>) : null}
                      </dl>
                    ) : null}
                    <div className="flex flex-wrap gap-2">
                      <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setDetails(open ? null : row.id)}>{open ? t('actions.hideDetails') : t('actions.showDetails')}</Button>
                      {canRetry(row) ? <Button variant="secondary" size="sm" loading={busy === row.id} onClick={() => void retry(row)}><RefreshCw aria-hidden="true" className="size-4" />{t('actions.retry')}</Button> : null}
                      {canEdit(row) ? <Button variant="secondary" size="sm" onClick={() => setEditing(row)}><Pencil aria-hidden="true" className="size-4" />{t('actions.edit')}</Button> : null}
                      {canDiscard(row) ? <Button variant="danger" size="sm" disabled={busy === row.id} onClick={() => void discard(row)}><Trash2 aria-hidden="true" className="size-4" />{t('actions.discard')}</Button> : null}
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">{usage.data ? t('storageUsage', { used: formatBytes(usage.data.used), total: formatBytes(usage.data.total) }) : t('storageUnknown')}</p>
          <Button variant="outline" size="md" loading={busy === 'cache'} onClick={() => void clearCache()}>
            <Eraser aria-hidden="true" className="size-5" />{t('actions.clearCache')}
          </Button>
        </CardContent>
      </Card>

      {editing ? <EditDialog row={editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function EditDialog({ row, onClose }: { row: OutboxRow; onClose: () => void }) {
  const t = useTranslations('sync');
  const actionError = useActionError();
  const [text, setText] = useState(() => JSON.stringify(row.body, null, 2));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    const parsed = parseBody(text);
    if (!parsed.ok) { setError(t('edit.invalid')); return; }
    setSaving(true);
    setError(null);
    try {
      await offlineRuntime().outbox.edit(row.id, parsed.value);
      onClose();
    } catch (failure) {
      setError(actionError(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('edit.title')}</DialogTitle>
          <DialogDescription>{row.label}</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-2">
          <label htmlFor="outbox-edit-body" className="text-sm font-medium">{t('edit.body')}</label>
          <textarea
            id="outbox-edit-body"
            dir="ltr"
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'outbox-edit-error' : undefined}
            spellCheck={false}
            className="min-h-64 w-full rounded-md border border-input bg-card p-3 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          {error ? <p id="outbox-edit-error" role="alert" className="text-sm font-medium text-danger">{error}</p> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t('actions.cancel')}</Button>
          <Button loading={saving} onClick={() => void save()}>{t('edit.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
