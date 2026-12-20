'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, Save, Send, ShieldCheck, Undo2, XCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useRef, useState } from 'react';
import { Button, EmptyState, Input, PageHeader, ProgressBar, SegmentedControl, Skeleton, StatusPill, toast, useConfirm } from '@/components/ui';
import { useCan } from '@/modules/auth/client';
import { useOfflineMutation } from '@/modules/offline/client';
import { cancelCount, countAction, fetchCount, invKeys } from './inv-client';
import { summarizeCount } from '../lib/count';
import { changedEntries, countTone, countedError, filterCountLines, groupDigits, lineVariance, trimZeros, type CountFilter } from '../lib/screen-logic';
import { useInvError, useInvName } from './use-inv';

const qty = (v: string) => groupDigits(trimZeros(v));

export function CountDetailScreen({ id }: { id: string }) {
  const t = useTranslations('inv.count');
  const ts = useTranslations('stock_counts.status');
  const tv = useTranslations('stock_counts.variance');
  const name = useInvName();
  const invError = useInvError();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const canCount = useCan('inventory.count');
  const canApprove = useCan('inventory.count_approve');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<CountFilter>('all');
  const [message, setMessage] = useState<string | null>(null);
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});
  const q = useQuery({ queryKey: invKeys.count(id), queryFn: () => fetchCount(id) });

  const refresh = () => { void qc.invalidateQueries({ queryKey: invKeys.all }); };
  const record = useOfflineMutation<{ lineId: string; countedQty: string }[]>({
    request: (entries) => ({ route: `/api/inventory/counts/${id}/record`, method: 'POST', body: entries, orderKey: `inventory:count:${id}`, entity: { type: 'inventory' }, label: t('recordLabel', { n: entries.length }) }),
  });
  const act = useMutation({
    mutationFn: (action: 'start' | 'submit' | 'reopen' | 'approve') => countAction(id, action),
    onSuccess: (result, action) => {
      refresh();
      setMessage(null);
      if (action === 'approve') {
        const r = result as { movements?: unknown[]; drift?: unknown[] };
        toast({ title: t('approved', { n: r.movements?.length ?? 0 }), description: r.drift?.length ? t('driftNote', { n: r.drift.length }) : undefined, tone: r.drift?.length ? 'warning' : 'success' });
      }
    },
    onError: (e) => setMessage(invError.text(e)),
  });
  const cancel = useMutation({ mutationFn: (reason: string) => cancelCount(id, reason), onSuccess: refresh, onError: (e) => setMessage(invError.text(e)) });

  const data = q.data;
  const session = data?.session;
  const lines = useMemo(() => (data?.lines ?? []).map((l) => ({ ...l, draft: drafts[l.id] })), [data, drafts]);
  const shown = useMemo(() => filterCountLines(lines, filter), [lines, filter]);
  const merged = lines.map((l) => ({ snapshotQty: l.snapshotQty, countedQty: l.draft !== undefined && l.draft.trim() !== '' && countedError(l.draft) === null ? l.draft.trim() : l.countedQty }));
  const summary = summarizeCount(merged.map((m) => ({ snapshotQty: m.snapshotQty ?? '0', countedQty: m.countedQty })));
  const pending = changedEntries(lines, drafts);
  const editable = session?.status === 'counting' && canCount;
  const hidden = data?.blindHidden ?? false;

  async function save(): Promise<boolean> {
    if (!pending.length) return true;
    try {
      await record.mutateAsync(pending);
      setDrafts({});
      refresh();
      return true;
    } catch (error) {
      setMessage(invError.text(error));
      return false;
    }
  }
  async function submitCount() {
    if (!(await save())) return;
    act.mutate('submit');
  }
  async function askCancel() {
    const ok = await confirm({ title: t('cancelTitle', { number: session?.number ?? '' }), description: t('cancelBody'), confirmLabel: t('cancelConfirm'), tone: 'danger' });
    if (ok) cancel.mutate(t('cancelReason'));
  }
  const move = (from: number, step: number) => {
    const next = shown[from + step];
    if (next) { const el = inputs.current[next.id]; el?.focus(); el?.select(); }
  };

  if (q.isLoading) return <div className="flex flex-col gap-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-64 w-full" /></div>;
  if (q.isError || !data || !session) return <EmptyState title={t('loadError')} action={<Button onClick={() => void q.refetch()}>{t('retry')}</Button>} />;
  const busy = act.isPending || record.isPending || cancel.isPending;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={session.number}
        description={session.note ?? undefined}
        breadcrumbs={[{ label: t('crumb'), href: '/inventory/counts' }]}
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={countTone(session.status)}>{ts(session.status as never)}</StatusPill>
            {session.blind ? <StatusPill tone="neutral">{t('blind')}</StatusPill> : null}
            {session.status === 'draft' && canCount ? <Button loading={act.isPending} onClick={() => act.mutate('start')}><Play aria-hidden="true" className="size-5" />{t('start')}</Button> : null}
            {editable ? <Button variant="outline" disabled={!pending.length || busy} loading={record.isPending} onClick={() => void save().then((ok) => { if (ok) toast({ title: t('saved'), tone: 'success' }); })}><Save aria-hidden="true" className="size-5" />{t('save', { n: pending.length })}</Button> : null}
            {editable ? <Button disabled={busy || !summary.complete} onClick={() => void submitCount()}><Send aria-hidden="true" className="size-5" />{t('submit')}</Button> : null}
            {session.status === 'review' && canApprove ? <Button loading={act.isPending} onClick={() => act.mutate('approve')}><ShieldCheck aria-hidden="true" className="size-5" />{t('approve')}</Button> : null}
            {session.status === 'review' && canApprove ? <Button variant="outline" disabled={busy} onClick={() => act.mutate('reopen')}><Undo2 aria-hidden="true" className="size-5" />{t('reopen')}</Button> : null}
            {(session.status === 'draft' || session.status === 'counting' || session.status === 'review') && canCount ? <Button variant="danger" disabled={busy} onClick={() => void askCancel()}><XCircle aria-hidden="true" className="size-5" />{t('cancel')}</Button> : null}
          </div>
        )}
      />
      {message ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{message}</p> : null}
      {hidden ? <p role="status" className="rounded-lg border border-border bg-muted p-3 text-sm">{t('blindHidden')}</p> : null}
      <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
        <ProgressBar label={t('progressLabel')} value={summary.counted} max={Math.max(summary.total, 1)} />
        <p className="text-sm">{t('summary', { counted: summary.counted, total: summary.total })}{!hidden && session.status !== 'draft' ? ` · ${tv('over')}: ${summary.over} · ${tv('short')}: ${summary.short} · ${tv('match')}: ${summary.match}` : ''}</p>
        <SegmentedControl value={filter} onValueChange={(v) => setFilter(v as CountFilter)} aria-label={t('filter')} options={[{ value: 'all', label: t('filterAll') }, { value: 'open', label: t('filterOpen') }, ...(hidden ? [] : [{ value: 'differences', label: t('filterDifferences') }])]} />
      </div>
      {!shown.length ? <EmptyState title={t('noLines')} /> : (
        <ul className="flex flex-col gap-2" aria-label={t('gridLabel')}>
          {shown.map((l, index) => {
            const draft = l.draft;
            const value = draft !== undefined ? draft : l.countedQty !== null ? trimZeros(l.countedQty) : '';
            const err = draft !== undefined ? countedError(draft) : null;
            const v = hidden ? null : lineVariance(l.snapshotQty, value === '' || err ? null : value);
            const unit = l.item?.baseUnit ?? '';
            return (
              <li key={l.id} className="grid grid-cols-1 items-center gap-2 rounded-lg border border-border p-3 sm:grid-cols-[minmax(0,1fr)_8rem_10rem_8rem]">
                <div className="min-w-0"><p className="font-mono text-sm font-semibold break-all">{l.item?.code ?? ''}</p><p className="break-words text-sm">{l.item ? name({ names: l.item.names }) : ''}</p></div>
                <p className="text-sm text-muted-foreground sm:text-end">{hidden || l.snapshotQty === null ? '' : `${t('expected')}: ${qty(l.snapshotQty)} ${unit}`}</p>
                <div>
                  <Input
                    ref={(el) => { inputs.current[l.id] = el; }}
                    value={value} inputMode="decimal" disabled={!editable} aria-label={t('countedFor', { code: l.item?.code ?? '' })} invalid={Boolean(err)}
                    className="min-h-12 text-end text-lg tabular-nums"
                    onChange={(e) => setDrafts((d) => ({ ...d, [l.id]: e.target.value.replace(',', '.') }))}
                    onFocus={(e) => e.currentTarget.select()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); move(index, 1); }
                      else if (e.key === 'ArrowUp') { e.preventDefault(); move(index, -1); }
                    }}
                  />
                  {err ? <p role="alert" className="mt-1 text-sm text-danger">{t(`errors.${err}` as never)}</p> : null}
                </div>
                <div className="sm:text-end">{v ? <StatusPill tone={v.kind === 'match' ? 'success' : v.kind === 'over' ? 'info' : 'warning'}>{v.kind === 'match' ? tv('match') : `${v.kind === 'over' ? '+' : ''}${qty(v.variance)} ${unit}`}</StatusPill> : null}</div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
