'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button, Checkbox, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, Select, SegmentedControl, Textarea, toast } from '@/components/ui';
import { newId } from '@/lib/ids';
import { fetchBatch } from '@/modules/batches/components/batches-client';
import { PartyPicker, useParties } from '@/modules/inventory/components/pickers';
import { reasonError, selectionBody, selectionError, type BundleMode } from '../lib/screen-logic';
import { fetchInspections, postIssue, postRevoke, postSupersede, qcKeys, type CertificateListRow } from './qc-client';
import { fe, useQcError } from './use-qc';

interface Selection { mode: BundleMode; from: string; to: string; ids: string[] }
const EMPTY: Selection = { mode: 'all', from: '', to: '', ids: [] };

/** Which bundles the certificate covers: all of the batch, an inclusive range of bundle numbers, or a ticked list. */
function SelectionFields({ batchId, value, onChange, error }: { batchId: string | undefined; value: Selection; onChange: (v: Selection) => void; error: string | null }) {
  const t = useTranslations('qc.certificates.dialog');
  const detail = useQuery({ queryKey: qcKeys.bundles(batchId ?? ''), queryFn: () => fetchBatch(batchId!), enabled: Boolean(batchId), staleTime: 30_000 });
  const bundles = (detail.data?.bundles ?? []).filter((b) => !b.voidedAt).sort((a, b) => (a.bundleNo < b.bundleNo ? -1 : 1));
  const opts = bundles.map((b) => ({ value: b.bundleNo, label: b.bundleNo }));
  return (
    <div className="flex flex-col gap-3">
      <FormField label={t('coverage')} hint={t('coverageHint', { count: bundles.length })}>
        <SegmentedControl value={value.mode} onValueChange={(v) => onChange({ ...value, mode: v as BundleMode })} aria-label={t('coverage')} fullWidth
          options={[{ value: 'all', label: t('modeAll') }, { value: 'range', label: t('modeRange') }, { value: 'ids', label: t('modeIds') }]} />
      </FormField>
      {value.mode === 'range' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label={t('from')} error={error && value.mode === 'range' ? fe(error) : undefined}><Select value={value.from || undefined} placeholder={t('pick')} aria-label={t('from')} onValueChange={(v) => onChange({ ...value, from: v })} options={opts} /></FormField>
          <FormField label={t('to')}><Select value={value.to || undefined} placeholder={t('pick')} aria-label={t('to')} onValueChange={(v) => onChange({ ...value, to: v })} options={opts} /></FormField>
        </div>
      ) : null}
      {value.mode === 'ids' ? (
        <div className="flex max-h-56 flex-col overflow-y-auto rounded-lg border border-border px-3" role="group" aria-label={t('modeIds')}>
          {error ? <p role="alert" className="pt-2 text-sm text-danger">{t(`selectionErrors.${error}` as 'selectionErrors.bundles_required')}</p> : null}
          {bundles.map((b) => (
            <Checkbox key={b.id} label={<span className="font-mono">{b.bundleNo}</span>} description={`${b.pieces} · ${b.weightKg} kg`} checked={value.ids.includes(b.id)}
              onCheckedChange={(c) => onChange({ ...value, ids: c ? [...value.ids, b.id] : value.ids.filter((x) => x !== b.id) })} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Customer({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const t = useTranslations('qc.certificates.dialog');
  const { parties } = useParties('customer');
  return <FormField label={t('customer')} hint={t('customerHint')}><PartyPicker value={value} onChange={onChange} parties={parties} placeholder={t('customerNone')} /></FormField>;
}

/** Issues a certificate for an approved inspection (`quality.certificates`). From an inspection page the inspection is fixed; from the register it is picked. */
export function IssueCertificateDialog({ open, onOpenChange, inspectionId, batchId, inspectionNumber }: { open: boolean; onOpenChange: (o: boolean) => void; inspectionId?: string; batchId?: string; inspectionNumber?: string }) {
  const t = useTranslations('qc.certificates.dialog');
  const qc = useQueryClient();
  const err = useQcError();
  const [chosen, setChosen] = useState('');
  const [customer, setCustomer] = useState('');
  const [orderRef, setOrderRef] = useState('');
  const [sel, setSel] = useState<Selection>(EMPTY);
  const [tried, setTried] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const approved = useQuery({ queryKey: qcKeys.inspections({ approved: true }), queryFn: () => fetchInspections({ search: '', status: 'approved', overall: '', limit: 200, offset: 0 }), enabled: !inspectionId });
  const picked = approved.data?.items.find((i) => i.id === (inspectionId ?? chosen));
  const targetId = inspectionId ?? chosen;
  const selError = selectionError(sel.mode, sel);
  const issue = useMutation({
    mutationFn: () => postIssue({ id: newId(), inspectionId: targetId, ...(customer ? { customerPartyId: customer } : {}), ...(orderRef.trim() ? { orderRef: orderRef.trim() } : {}), ...selectionBody(sel.mode, sel) }),
    onSuccess: (c) => { void qc.invalidateQueries({ queryKey: qcKeys.all }); toast({ title: t('issued', { number: (c as { number?: string }).number ?? '' }), tone: 'success' }); onOpenChange(false); },
    onError: (e) => setFormError(err.text(e)),
  });
  function submit(event: FormEvent) {
    event.preventDefault(); setTried(true); setFormError(null);
    if (!targetId || selError) return;
    issue.mutate();
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <form onSubmit={submit} noValidate>
          <DialogHeader><DialogTitle>{t('issueTitle')}</DialogTitle><DialogDescription>{t('issueDescription')}</DialogDescription></DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            {inspectionId ? <p className="break-words"><span className="font-medium">{t('inspection')}:</span> <span className="font-mono">{inspectionNumber}</span></p> : (
              <FormField label={t('inspection')} required error={tried && !chosen ? fe('inspection_required') : undefined}>
                <Select value={chosen || undefined} placeholder={t('pick')} aria-label={t('inspection')} invalid={tried && !chosen} onValueChange={setChosen}
                  options={(approved.data?.items ?? []).map((i) => ({ value: i.id, label: `${i.number} · ${i.batchNo}` }))} />
              </FormField>
            )}
            <Customer value={customer} onChange={setCustomer} />
            <FormField label={t('order')}><Input value={orderRef} maxLength={120} className="min-h-11" onChange={(e) => setOrderRef(e.target.value)} /></FormField>
            <SelectionFields batchId={batchId ?? picked?.batchId} value={sel} onChange={setSel} error={tried ? selError : null} />
            {formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}
          </DialogBody>
          <DialogFooter><Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>{t('cancel')}</Button><Button type="submit" size="lg" loading={issue.isPending}>{t('issue')}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Replaces a certificate by a new version (the old one becomes "replaced"). The reason is mandatory and stays on the record. */
export function SupersedeDialog({ cert, onClose }: { cert: CertificateListRow; onClose: () => void }) {
  const t = useTranslations('qc.certificates.dialog');
  const qc = useQueryClient();
  const err = useQcError();
  const [customer, setCustomer] = useState(cert.customerPartyId ?? '');
  const [orderRef, setOrderRef] = useState(cert.orderRef ?? '');
  const [reason, setReason] = useState('');
  const [sel, setSel] = useState<Selection>(EMPTY);
  const [tried, setTried] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const selError = selectionError(sel.mode, sel);
  const problem = reasonError(reason);
  const run = useMutation({
    mutationFn: () => postSupersede(cert.id, { id: newId(), reason: reason.trim(), ...(customer ? { customerPartyId: customer } : {}), ...(orderRef.trim() ? { orderRef: orderRef.trim() } : {}), ...selectionBody(sel.mode, sel) }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: qcKeys.all }); toast({ title: t('superseded', { number: cert.number }), tone: 'success' }); onClose(); },
    onError: (e) => setFormError(err.text(e)),
  });
  function submit(event: FormEvent) { event.preventDefault(); setTried(true); setFormError(null); if (problem || selError) return; run.mutate(); }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent size="lg">
        <form onSubmit={submit} noValidate>
          <DialogHeader><DialogTitle>{t('supersedeTitle', { number: cert.number })}</DialogTitle><DialogDescription>{t('supersedeDescription')}</DialogDescription></DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <FormField label={t('reason')} required error={tried ? fe(problem) : undefined}><Textarea rows={3} maxLength={500} value={reason} invalid={tried && Boolean(problem)} onChange={(e) => setReason(e.target.value)} /></FormField>
            <Customer value={customer} onChange={setCustomer} />
            <FormField label={t('order')}><Input value={orderRef} maxLength={120} className="min-h-11" onChange={(e) => setOrderRef(e.target.value)} /></FormField>
            <SelectionFields batchId={cert.batchId} value={sel} onChange={setSel} error={tried ? selError : null} />
            {formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}
          </DialogBody>
          <DialogFooter><Button type="button" variant="outline" size="lg" onClick={onClose}>{t('cancel')}</Button><Button type="submit" size="lg" loading={run.isPending}>{t('supersede')}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Revokes a certificate (`quality.revoke`). Final: a revoked certificate never becomes valid again. */
export function RevokeDialog({ cert, onClose }: { cert: CertificateListRow; onClose: () => void }) {
  const t = useTranslations('qc.certificates.dialog');
  const qc = useQueryClient();
  const err = useQcError();
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const problem = reasonError(reason);
  const run = useMutation({
    mutationFn: () => postRevoke(cert.id, reason.trim()),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: qcKeys.all }); toast({ title: t('revoked', { number: cert.number }), tone: 'success' }); onClose(); },
    onError: (e) => setFormError(err.text(e)),
  });
  function submit(event: FormEvent) { event.preventDefault(); setTried(true); setFormError(null); if (problem) return; run.mutate(); }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent size="md">
        <form onSubmit={submit} noValidate>
          <DialogHeader><DialogTitle>{t('revokeTitle', { number: cert.number })}</DialogTitle><DialogDescription>{t('revokeDescription')}</DialogDescription></DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <FormField label={t('reason')} required error={tried ? fe(problem) : undefined}><Textarea rows={3} maxLength={500} value={reason} invalid={tried && Boolean(problem)} onChange={(e) => setReason(e.target.value)} /></FormField>
            {formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}
          </DialogBody>
          <DialogFooter><Button type="button" variant="outline" size="lg" onClick={onClose}>{t('cancel')}</Button><Button type="submit" variant="danger" size="lg" loading={run.isPending}>{t('revoke')}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
