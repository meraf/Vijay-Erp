'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button, Checkbox, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, SegmentedControl, Textarea, toast } from '@/components/ui';
import { useSessionUser } from '@/modules/auth/client';
import { PrintDialog } from '@/modules/print/client';
import type { BatchStatus } from '../lib/types';
import { batKeys, labelsUrl, postLabelsPrinted, postReverseConsumption, postReverseOutput, postStatus, type BatchDetail } from './batches-client';
import { useBatError } from './use-bat';

const OVERRIDE_KINDS: readonly BatchStatus[] = ['on_hold', 'released', 'rejected'];

/** Status change with a reason. Flow moves need no reason; hold, release, reject and reopen do (the server checks both). */
export function StatusDialog({ open, onOpenChange, detail }: { open: boolean; onOpenChange: (o: boolean) => void; detail: BatchDetail }) {
  const t = useTranslations('bat.status');
  const ts = useTranslations('batches.status');
  const qc = useQueryClient();
  const batError = useBatError();
  const { batch, allowedStatuses } = detail;
  const [to, setTo] = useState<BatchStatus | ''>('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const needsReason = to !== '' && !(batch.status === 'draft' && to === 'in_production') && !(batch.status === 'in_production' && to === 'awaiting_qc');
  const change = useMutation({
    mutationFn: () => postStatus(batch.id, { to: to as BatchStatus, ...(reason.trim() ? { reason: reason.trim() } : {}) }),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: batKeys.all }); toast({ title: t('done', { status: ts(to as BatchStatus) }), tone: 'success' }); onOpenChange(false); setTo(''); setReason(''); },
    onError: (e) => setError(batError.text(e)),
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!to) { setError(t('chooseStatus')); return; }
    if (needsReason && reason.trim().length < 3) { setError(t('reasonShort')); return; }
    change.mutate();
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <form onSubmit={submit} noValidate>
          <DialogHeader><DialogTitle>{t('title')}</DialogTitle><DialogDescription>{t('description', { no: batch.batchNo, status: ts(batch.status) })}</DialogDescription></DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            {allowedStatuses.length === 0 ? <p className="text-sm">{t('none')}</p> : (
              <>
                <FormField label={t('newStatus')} required>
                  <SegmentedControl value={to} onValueChange={(v) => setTo(v as BatchStatus)} aria-label={t('newStatus')} fullWidth
                    options={allowedStatuses.map((s) => ({ value: s, label: ts(s) }))} />
                </FormField>
                {to && OVERRIDE_KINDS.includes(to) ? <p className="text-sm text-muted-foreground">{t(`hint.${to as 'on_hold' | 'released' | 'rejected'}`)}</p> : null}
                {needsReason ? <FormField label={t('reason')} required><Textarea value={reason} maxLength={500} rows={3} onChange={(e) => setReason(e.target.value)} /></FormField> : null}
              </>
            )}
            {error ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{error}</p> : null}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>{t('cancel')}</Button>
            {allowedStatuses.length ? <Button type="submit" size="lg" loading={change.isPending}>{t('submit')}</Button> : null}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Correction by reversal (needs a reason). `kind` picks the issue or output endpoint. */
export function ReverseDialog({ open, onOpenChange, kind, targetId, label }: { open: boolean; onOpenChange: (o: boolean) => void; kind: 'consumption' | 'output'; targetId: string; label: string }) {
  const t = useTranslations('bat.reverse');
  const qc = useQueryClient();
  const batError = useBatError();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const run = useMutation({
    mutationFn: () => (kind === 'consumption' ? postReverseConsumption(targetId, reason.trim()) : postReverseOutput(targetId, reason.trim())),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: batKeys.all }); await qc.invalidateQueries({ queryKey: ['inventory'] }); toast({ title: t('done'), tone: 'success' }); setReason(''); onOpenChange(false); },
    onError: (e) => setError(batError.text(e)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <form onSubmit={(e) => { e.preventDefault(); setError(null); if (reason.trim().length < 3) { setError(t('reasonShort')); return; } run.mutate(); }} noValidate>
          <DialogHeader><DialogTitle>{t(kind === 'consumption' ? 'titleIssue' : 'titleOutput')}</DialogTitle><DialogDescription>{label}</DialogDescription></DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">{t('explain')}</p>
            <FormField label={t('reason')} required><Textarea value={reason} maxLength={500} rows={3} onChange={(e) => setReason(e.target.value)} /></FormField>
            {error ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{error}</p> : null}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>{t('cancel')}</Button>
            <Button type="submit" size="lg" variant="danger" loading={run.isPending}>{t('submit')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Scope = 'batch' | 'all' | 'selected';
/**
 * Labels: PDF (any language, 1 or 2 copies through the print dialog) or a ZPL file for label printers. Opening or downloading does not
 * count as printing; the person confirms afterwards, which updates the "printed" counters through the API.
 */
export function LabelsDialog({ open, onOpenChange, detail, initialSelected }: { open: boolean; onOpenChange: (o: boolean) => void; detail: BatchDetail; initialSelected?: string[] }) {
  const t = useTranslations('bat.labels');
  const tl = useTranslations('labels');
  const qc = useQueryClient();
  const batError = useBatError();
  const user = useSessionUser();
  const bundles = detail.bundles.filter((b) => !b.voidedAt);
  const [scope, setScope] = useState<Scope>(initialSelected?.length ? 'selected' : bundles.length ? 'all' : 'batch');
  const [selected, setSelected] = useState<string[]>(initialSelected ?? []);
  const [format, setFormat] = useState<'pdf' | 'zpl'>('pdf');
  const [printing, setPrinting] = useState(false);
  const [pending, setPending] = useState(false);
  const bundlesParam = scope === 'all' ? 'all' : scope === 'selected' ? selected.join(',') : undefined;
  const nothing = scope === 'selected' && selected.length === 0;
  const url = labelsUrl(detail.batch.id, { format, batch: scope === 'batch', bundles: bundlesParam });
  const confirm = useMutation({
    mutationFn: () => postLabelsPrinted(detail.batch.id, { batch: scope === 'batch', bundleIds: scope === 'all' ? bundles.map((b) => b.id) : scope === 'selected' ? selected : [] }),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: batKeys.detail(detail.batch.id) }); toast({ title: t('markedDone'), tone: 'success' }); setPending(false); },
    onError: (e) => toast({ title: t('markedFailed'), description: batError.text(e), tone: 'danger' }),
  });
  const toggle = (id: string, on: boolean) => setSelected((s) => (on ? [...new Set([...s, id])] : s.filter((x) => x !== id)));
  const title = scope === 'batch' ? tl('title.batch') : tl('title.bundle');

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent size="lg">
          <DialogHeader><DialogTitle>{t('title')}</DialogTitle><DialogDescription>{t('description', { no: detail.batch.batchNo })}</DialogDescription></DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <FormField label={t('scope')}>
              <SegmentedControl value={scope} onValueChange={(v) => setScope(v as Scope)} aria-label={t('scope')} fullWidth
                options={[{ value: 'batch', label: t('scopeBatch') }, { value: 'all', label: t('scopeAll', { count: bundles.length }), disabled: bundles.length === 0 }, { value: 'selected', label: t('scopeSelected'), disabled: bundles.length === 0 }]} />
            </FormField>
            {scope === 'selected' ? (
              <fieldset className="max-h-56 overflow-y-auto rounded-lg border border-border p-3">
                <legend className="px-1 text-sm font-semibold">{t('pickBundles', { count: selected.length })}</legend>
                <div className="grid gap-1 sm:grid-cols-2">
                  {bundles.map((b) => <Checkbox key={b.id} checked={selected.includes(b.id)} onCheckedChange={(on) => toggle(b.id, on)} label={<span className="font-mono text-sm">{b.bundleNo}</span>} />)}
                </div>
                <div className="mt-2 flex gap-2">
                  <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(bundles.map((b) => b.id))}>{t('selectAll')}</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setSelected([])}>{t('clear')}</Button>
                </div>
              </fieldset>
            ) : null}
            <FormField label={t('format')}>
              <SegmentedControl value={format} onValueChange={(v) => setFormat(v as 'pdf' | 'zpl')} aria-label={t('format')} fullWidth options={[{ value: 'pdf', label: tl('formats.pdf') }, { value: 'zpl', label: tl('formats.zpl') }]} />
            </FormField>
            {format === 'zpl' ? <p role="note" className="rounded-lg border border-warning bg-warning-soft p-3 text-sm">{tl('zplNote')}</p> : null}
            {pending ? (
              <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
                <span>{t('didPrint')}</span>
                <Button type="button" size="md" loading={confirm.isPending} onClick={() => confirm.mutate()}>{t('markPrinted')}</Button>
              </div>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>{t('close')}</Button>
            {format === 'pdf' ? (
              <Button type="button" size="lg" disabled={nothing || !user} onClick={() => { setPrinting(true); setPending(true); }}><Printer aria-hidden="true" className="size-5" />{t('print')}</Button>
            ) : (
              <Button size="lg" asChild disabled={nothing}>
                <a href={`${url}&disposition=attachment`} download onClick={() => setPending(true)}><Download aria-hidden="true" className="size-5" />{t('downloadZpl')}</a>
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {printing && user ? (
        <PrintDialog open={printing} onOpenChange={setPrinting} title={title} documentUrl={url} entityType="production_batch" entityId={detail.batch.id} fileName={`${detail.batch.batchNo}-labels.pdf`} userId={user.id} />
      ) : null}
    </>
  );
}
