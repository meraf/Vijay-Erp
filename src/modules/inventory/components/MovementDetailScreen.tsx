'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Undo2 } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button, Card, CardContent, CardHeader, CardTitle, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, EmptyState, FormField, KeyValueGrid, PageHeader, Select, Skeleton, StatusPill, Textarea, toast } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { useCan } from '@/modules/auth/client';
import { fileUrl } from '@/modules/files/components/files-client';
import { fetchMovement, fetchReasons, invKeys, reverseMovement } from './inv-client';
import { canReverse, groupDigits, sourceLabelKey, trimZeros } from '../lib/screen-logic';
import { useInvError, useInvName } from './use-inv';

const asDate = (text: string) => new Date(text.includes('T') || text.endsWith('Z') ? text : text.replace(' ', 'T') + 'Z');

export function MovementDetailScreen({ id }: { id: string }) {
  const t = useTranslations('inv.movement');
  const tk = useTranslations('inventory.kinds');
  const tsrc = useTranslations('inv.source');
  const name = useInvName();
  const invError = useInvError();
  const format = useFormatter();
  const qc = useQueryClient();
  const canReverseRight = useCan('inventory.reverse');
  const canWeighbridge = useCan('weighbridge.view');
  const tw = useTranslations('wb_report');
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonCodeId, setReasonCodeId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const q = useQuery({ queryKey: invKeys.movement(id), queryFn: () => fetchMovement(id) });
  const reasons = useQuery({ queryKey: invKeys.reasons('reversal'), queryFn: () => fetchReasons('reversal'), enabled: open, staleTime: 60_000 });
  const reverse = useMutation({
    mutationFn: () => reverseMovement(id, { reason: reason.trim(), reasonCodeId: reasonCodeId || undefined }),
    onSuccess: (m) => { void qc.invalidateQueries({ queryKey: invKeys.all }); setOpen(false); setReason(''); toast({ title: t('reversed', { number: m.number }), tone: 'success' }); },
    onError: (e) => setFormError(invError.text(e)),
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (reason.trim().length < 3) { setFormError(t('reasonRequired')); return; }
    setFormError(null);
    reverse.mutate();
  }

  if (q.isLoading) return <div className="flex flex-col gap-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-64 w-full" /></div>;
  if (q.isError || !q.data) return <EmptyState title={t('loadError')} action={<Button onClick={() => void q.refetch()}>{t('retry')}</Button>} />;
  const { movement: m, reversedBy, reversalOfNumber, siblings, lot, audit, attachments } = q.data;
  const qty = (v: string) => groupDigits(trimZeros(v));
  const when = (v: string) => format.dateTime(asDate(v), { dateStyle: 'medium', timeStyle: 'short' });
  const srcKey = sourceLabelKey(m.sourceType);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={m.number}
        description={`${tk(m.kind as never)} · ${m.itemCode} · ${name({ names: m.itemNames })}`}
        breadcrumbs={[{ label: t('crumb'), href: `/inventory/stock/${m.itemId}` }]}
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            {canWeighbridge && m.sourceType === 'weighbridge_transaction' && m.sourceId ? <Link className="inline-flex min-h-11 items-center gap-2 rounded-md border border-border px-4 font-semibold" href={`/weighbridge/transactions/${m.sourceId}`}><FileText aria-hidden="true" className="size-5" />{tw('openFromMovement')}</Link> : null}
            {reversedBy ? <StatusPill tone="warning">{t('reversedBy', { number: reversedBy.number })}</StatusPill> : null}
            {m.reversalOf ? <StatusPill tone="neutral">{t('reversalOf', { number: reversalOfNumber ?? '' })}</StatusPill> : null}
            {canReverseRight && canReverse(m, reversedBy) ? <Button variant="danger" onClick={() => { setFormError(null); setOpen(true); }}><Undo2 aria-hidden="true" className="size-5" />{t('reverse')}</Button> : null}
          </div>
        )}
      />
      <Card>
        <CardContent className="p-4 sm:p-6">
          <KeyValueGrid columns={2} items={[
            { label: t('fields.quantity'), value: `${m.direction === 1 ? '+' : '−'}${qty(m.qtyBase)} ${m.baseUnit}` },
            { label: t('fields.entered'), value: `${qty(m.enteredQty)} ${m.enteredUnit}` },
            { label: t('fields.date'), value: when(m.occurredAt) },
            { label: t('fields.party'), value: m.partyNames ? `${m.partyCode} · ${name({ names: m.partyNames })}` : '—' },
            { label: t('fields.supplierLot'), value: m.supplierLotNo ?? '—' },
            { label: t('fields.lot'), value: m.lotNo ?? '—' },
            { label: t('fields.reason'), value: m.reasonNames ? name({ names: m.reasonNames }) : '—' },
            { label: t('fields.source'), value: srcKey && m.sourceType ? `${tsrc(m.sourceType as never)}${m.sourceId ? ` · ${m.sourceId}` : ''}` : '—' },
            { label: t('fields.notes'), value: m.notes ?? '—' },
            { label: t('fields.createdBy'), value: `${m.createdByName ?? '—'} · ${when(m.createdAt)}` },
          ]} />
        </CardContent>
      </Card>
      {lot ? (
        <Card>
          <CardHeader><CardTitle>{t('lotTitle')}</CardTitle></CardHeader>
          <CardContent className="text-sm">{t('lotLine', { lot: lot.lotNo, received: qty(lot.qtyReceived), remaining: qty(lot.qtyRemaining), unit: m.baseUnit })}</CardContent>
        </Card>
      ) : null}
      {siblings.length ? (
        <Card>
          <CardHeader><CardTitle>{t('siblingsTitle')}</CardTitle></CardHeader>
          <CardContent><ul className="flex flex-col gap-2 text-sm">{siblings.map((s) => <li key={s.id}><Link className="font-mono font-semibold underline-offset-4 hover:underline" href={`/inventory/movements/${s.id}`}>{s.number}</Link> · {s.lotNo ?? ''} · {qty(s.qtyBase)} {m.baseUnit}</li>)}</ul></CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader><CardTitle>{t('attachmentsTitle')}</CardTitle></CardHeader>
        <CardContent>
          {attachments.length ? (
            <ul className="flex flex-col gap-2">{attachments.map((a, i) => (
              <li key={a.id}><a className="inline-flex min-h-11 items-center gap-2 underline-offset-4 hover:underline" href={fileUrl(a.key)} target="_blank" rel="noopener noreferrer"><FileText aria-hidden="true" className="size-5" />{t('attachment', { n: i + 1 })} · {a.mime}</a></li>
            ))}</ul>
          ) : <p className="text-sm text-muted-foreground">{t('noAttachments')}</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{t('auditTitle')}</CardTitle></CardHeader>
        <CardContent>
          {audit.length ? (
            <ol className="flex flex-col gap-3">{audit.map((a) => (
              <li key={a.id} className="rounded-lg border border-border p-3 text-sm">
                <p className="font-semibold break-words">{a.actorLabel} · {when(a.at)}</p>
                <p className="break-words text-muted-foreground">{a.action}{a.reason ? ` · ${a.reason}` : ''}</p>
              </li>
            ))}</ol>
          ) : <p className="text-sm text-muted-foreground">{t('noAudit')}</p>}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="md">
          <form onSubmit={submit} noValidate>
            <DialogHeader><DialogTitle>{t('reverseTitle', { number: m.number })}</DialogTitle><DialogDescription>{t('reverseBody')}</DialogDescription></DialogHeader>
            <DialogBody className="flex flex-col gap-4">
              <FormField label={t('reasonCode')}>
                <Select value={reasonCodeId} onValueChange={setReasonCodeId} placeholder={t('reasonCodePlaceholder')} aria-label={t('reasonCode')} options={(reasons.data ?? []).map((r) => ({ value: r.id, label: name(r) }))} />
              </FormField>
              <FormField label={t('reason')} required>
                <Textarea value={reason} rows={3} maxLength={500} onChange={(e) => setReason(e.target.value)} />
              </FormField>
              {formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" size="lg" onClick={() => setOpen(false)}>{t('cancel')}</Button>
              <Button type="submit" variant="danger" size="lg" loading={reverse.isPending}>{t('confirmReverse')}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
