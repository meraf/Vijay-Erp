'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { SaveStateBadge, useOfflineMutation } from '@/modules/offline/client';
import { formulaOf } from '../lib/net-weight';
import { VisitHeader } from './VisitHeader';
import { reviewState } from '../lib/review';
import type { TransactionDetail } from '../server/detail';
import type { CloseResult } from '../server/close';

const FIELD = 'min-h-11 w-full min-w-0 rounded-md border border-current/20 bg-transparent px-3';
const BUTTON = 'min-h-11 rounded-md border border-current/30 px-4 font-semibold disabled:opacity-40';

async function get<T>(url: string): Promise<T> {
  const body = await (await fetch(url)).json();
  if (!body.ok) throw new Error(body.error.code);
  return body.data as T;
}

export function ReviewClose({ id, canClose, canOverride }: { id: string; canClose: boolean; canOverride: boolean }) {
  const t = useTranslations('weighbridge');
  const tCommon = useTranslations('common');
  const [lines, setLines] = useState<{ batchId: string; weightKg: string }[]>([]);
  const [notes, setNotes] = useState('');
  const [reason, setReason] = useState('');
  const [saved, setSaved] = useState<{ id: string; at: number | null; result: CloseResult | null } | null>(null);

  const visit = useQuery({ queryKey: ['weighbridge', id], queryFn: () => get<TransactionDetail>(`/api/weighbridge/transactions/${id}`) });
  const settings = useQuery({ queryKey: ['weighbridge', 'settings'], queryFn: () => get<{ allocationToleranceKg: string }>('/api/weighbridge/settings') });
  const tx = visit.data;
  const needsAllocation = !!tx && tx.type === 'sell' && tx.item.batchTracked;
  const batches = useQuery({
    queryKey: ['batches', 'released'], enabled: needsAllocation,
    queryFn: () => get<{ rows: { id: string; batchNo: string; productItemId: string }[] }>('/api/batches?status=released&pageSize=100'),
  });

  const errorText = (code: string, params: Record<string, unknown> = {}) => (t.has(`errors.${code}`) ? t(`errors.${code}`, params as never) : code);
  const request = (action: 'close' | 'override', body: unknown) => ({
    route: `/api/weighbridge/transactions/${id}/${action}`, method: 'POST' as const, body,
    orderKey: id, label: `${t(action === 'close' ? 'actions.close' : 'actions.override')} ${tx?.reportNo ?? ''}`,
    entity: { type: 'weighbridge', id },
  });
  const override = useOfflineMutation<string>({ request: (text) => request('override', { reason: text }), onSaved: () => { setReason(''); void visit.refetch(); } });
  const close = useOfflineMutation<void>({
    request: () => request('close', {
      notes: notes || undefined,
      allocations: needsAllocation ? lines.map((l) => ({ ...l, itemId: tx!.item.id })) : undefined,
    }),
    onSaved: (r) => setSaved({ id: r.id, at: r.status === 'sent' ? Date.now() : null, result: r.status === 'sent' ? (r.data as CloseResult) : null }),
  });

  if (visit.error) return <p role="alert" className="p-4">{errorText(visit.error.message)}</p>;
  const arrival = tx?.passes.find((p) => p.passNo === 1);
  const departure = tx?.passes.find((p) => p.passNo === 2);
  if (!tx || !settings.data) return <div aria-busy="true" className="h-48 animate-pulse rounded-lg bg-current/10" />;

  const weights = arrival && departure ? formulaOf(tx.type, { arrivalKg: arrival.weightKg, departureKg: departure.weightKg }) : null;
  const state = reviewState({
    status: tx.status, openFlags: tx.openFlags, needsAllocation, netKg: weights?.netKg ?? '0',
    lines: lines.map((l) => ({ ...l, itemId: tx.item.id })), toleranceKg: settings.data.allocationToleranceKg,
  });
  const done = saved !== null || tx.status === 'closed';
  const options = batches.data?.rows.filter((b) => b.productItemId === tx.item.id) ?? [];
  const edit = (i: number, patch: Partial<(typeof lines)[number]>) => setLines(lines.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  const failed = close.error ?? override.error;

  return (
    <section className="mx-auto max-w-3xl space-y-5 break-words pb-8">
      <VisitHeader id={id} />
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{t('review.title')} {tx.reportNo}</h1>
        {saved && <SaveStateBadge recordId={saved.id} savedAt={saved.at} />}
      </header>

      {weights && (
        <div className="space-y-3 rounded-lg border-2 border-current p-4">
          <dl className="grid gap-3 sm:grid-cols-3">
            {(['gross', 'tare', 'net'] as const).map((k) => (
              <div key={k}>
                <dt className="text-sm">{t(`weight.${k}`)}</dt>
                <dd className="text-3xl font-bold tabular-nums">{weights[`${k}Kg`]} {tCommon('units.kg')}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm">{t(`formula.${tx.type}`, { net: weights.netKg, gross: weights.grossKg, tare: weights.tareKg })}</p>
        </div>
      )}

      {!done && (
        <>
          {tx.openFlags.length === 0 ? <p>{t('review.noFlags')}</p> : (
            <div className="space-y-2">
              <h2 className="font-bold">{t('flags.blocking')}</h2>
              <ul className="space-y-1">{tx.openFlags.map((f, i) => <li key={i} className="rounded-md border border-red-500 p-3">{t(`flags.${f.code}`, f.params)}</li>)}</ul>
              {canOverride && state.overridable.length > 0 && (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input className={FIELD} aria-label={t('fields.reason')} placeholder={t('fields.reason')} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
                  <button type="button" className={BUTTON} disabled={reason.trim().length < 3 || override.isPending} onClick={() => override.mutate(reason)}>{t('actions.override')}</button>
                </div>
              )}
            </div>
          )}

          {needsAllocation && canClose && (
            <fieldset className="space-y-2">
              <legend className="font-bold">{t('allocations.title')}</legend>
              <p className="text-sm">{t('allocations.help')}</p>
              {batches.error && <p role="alert">{errorText(batches.error.message)}</p>}
              {lines.map((l, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[1fr_10rem_auto]">
                  <select className={FIELD} aria-label={t('allocations.batch')} value={l.batchId} onChange={(e) => edit(i, { batchId: e.target.value })}>
                    <option value="">{t('allocations.batch')}</option>
                    {options.map((b) => <option key={b.id} value={b.id}>{b.batchNo}</option>)}
                  </select>
                  <input className={FIELD} inputMode="decimal" aria-label={t('allocations.weight')} placeholder={t('allocations.weight')} value={l.weightKg} onChange={(e) => edit(i, { weightKg: e.target.value })} />
                  <button type="button" className={BUTTON} onClick={() => setLines(lines.filter((_, n) => n !== i))}>{t('allocations.remove')}</button>
                </div>
              ))}
              <button type="button" className={BUTTON} onClick={() => setLines([...lines, { batchId: '', weightKg: '' }])}>{t('allocations.add')}</button>
              {state.check?.ok && <p>{t('allocations.sum', { sum: state.check.sumKg, net: weights!.netKg })}</p>}
              {state.check && !state.check.ok && <p role="alert">{t.has(`errors.${state.check.code}`) && t(`errors.${state.check.code}`, state.check.params)}</p>}
            </fieldset>
          )}

          {canClose && (
            <>
              <textarea className={`${FIELD} py-2`} rows={3} maxLength={2000} aria-label={t('fields.notes')} placeholder={t('fields.notes')} value={notes} onChange={(e) => setNotes(e.target.value)} />
              <button type="button" className={`${BUTTON} w-full bg-current/10 text-lg`} disabled={!state.canClose || close.isPending} onClick={() => close.mutate()}>{t('actions.close')}</button>
            </>
          )}
        </>
      )}

      {failed && <p role="alert" className="rounded-md border border-red-500 p-3">{errorText(failed.code, failed.params)}</p>}
      {saved?.result && (
        <div role="status">
          <p className="font-bold">{t('review.closed')}</p>
          {saved.result.movements.length > 0 && <p>{t('review.stock')}: {saved.result.movements.map((m) => m.number).join(', ')}</p>}
        </div>
      )}
    </section>
  );
}
