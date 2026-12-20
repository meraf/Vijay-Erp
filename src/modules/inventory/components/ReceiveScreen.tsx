'use client';

import { Paperclip, ShieldAlert, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState, type FormEvent } from 'react';
import { Button, Card, CardContent, FileDropzone, FormField, IconButton, Input, PageHeader, Spinner, Textarea, toast } from '@/components/ui';
import { uploadFile } from '@/modules/files/components/files-client';
import { useCan } from '@/modules/auth/client';
import { useConnectivity, useOfflineMutation } from '@/modules/offline/client';
import { RECEIVE_ROUTE, type PostResult } from './inv-client';
import { PostedPanel, QuantityUnitField, type Outcome } from './MovementShared';
import { ItemPicker, PartyPicker, useItems, useParties } from './pickers';
import { emptyReceiveForm, receiveErrors, receivePayload, scrapNeedsOverride, scrapOverrideApplies, type ReceiveForm } from '../lib/screen-logic';
import { fieldErrorKey, useInvError } from './use-inv';

const MAX_FILES = 5;

export function ReceiveScreen() {
  const t = useTranslations('inv.receive');
  const invError = useInvError();
  const canOverride = useCan('inventory.override_weighbridge');
  const { status } = useConnectivity();
  const { items, loading } = useItems(['raw_material', 'scrap', 'finished_product', 'consumable']);
  const { parties } = useParties('supplier');
  const [form, setForm] = useState<ReceiveForm>(emptyReceiveForm());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [uploads, setUploads] = useState<{ id: string; name: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const item = useMemo(() => items.find((i) => i.id === form.itemId) ?? null, [items, form.itemId]);
  const blocked = scrapNeedsOverride(item, canOverride);
  const needsReason = scrapOverrideApplies(item, canOverride);
  const set = <K extends keyof ReceiveForm>(key: K, value: ReceiveForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  const save = useOfflineMutation<ReturnType<typeof receivePayload>>({
    request: (body) => ({ route: RECEIVE_ROUTE, method: 'POST', body, orderKey: 'inventory:movements', entity: { type: 'inventory' }, label: `${t('title')}: ${item?.code ?? ''} ${body.quantity}` }),
  });

  async function onFiles(files: File[]) {
    setUploading(true);
    try {
      for (const file of files) {
        const saved = await uploadFile('inventory-attachment', file);
        setUploads((u) => [...u, { id: saved.id, name: file.name }]);
        setForm((f) => ({ ...f, attachments: [...f.attachments, saved.id] }));
      }
    } catch (error) {
      toast({ title: t('attachmentFailed'), description: invError.text(error), tone: 'danger' });
    } finally {
      setUploading(false);
    }
  }
  const dropFile = (id: string) => {
    setUploads((u) => u.filter((x) => x.id !== id));
    setForm((f) => ({ ...f, attachments: f.attachments.filter((a) => a !== id) }));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const found = receiveErrors(form, item, canOverride);
    setErrors(found);
    if (Object.keys(found).length || !item || blocked) return;
    try {
      const result = await save.mutateAsync(receivePayload(form, item));
      setOutcome(result.status === 'sent' ? { status: 'sent', id: result.id, data: result.data as PostResult } : { status: 'queued', id: result.id });
    } catch (error) {
      setFormError(invError.text(error));
    }
  }
  const reset = () => { setForm(emptyReceiveForm()); setUploads([]); setErrors({}); setFormError(null); setOutcome(null); };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} />
      {outcome ? <PostedPanel outcome={outcome} onAgain={reset} /> : (
        <Card>
          <CardContent className="p-4 sm:p-6">
            <form onSubmit={submit} noValidate className="flex flex-col gap-4">
              <FormField label={t('item')} required error={fieldErrorKey(errors.itemId)}>
                <ItemPicker value={form.itemId} items={items} invalid={Boolean(errors.itemId)} onChange={(i) => setForm((f) => ({ ...f, itemId: i?.id ?? '', unit: i?.baseUnit ?? '' }))} />
              </FormField>
              {loading ? <Spinner label={t('loading')} /> : null}
              {blocked ? (
                <div role="alert" className="flex items-start gap-3 rounded-lg border border-warning bg-warning-soft p-3 text-sm">
                  <ShieldAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                  <div><p className="font-semibold">{t('scrapBlockedTitle')}</p><p>{t('scrapBlockedBody')}</p></div>
                </div>
              ) : null}
              <FormField label={t('quantity')} required error={fieldErrorKey(errors.quantity)}>
                <QuantityUnitField label={t('quantity')} value={form.quantity} unit={form.unit} item={item} invalid={Boolean(errors.quantity)} disabled={blocked} onValue={(v) => set('quantity', v)} onUnit={(u) => set('unit', u)} />
              </FormField>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label={t('supplier')}>
                  <PartyPicker value={form.partyId} parties={parties} placeholder={t('supplierPlaceholder')} onChange={(v) => set('partyId', v)} disabled={blocked} />
                </FormField>
                <FormField label={t('supplierLot')} hint={t('supplierLotHint')}>
                  <Input value={form.supplierLotNo} maxLength={64} disabled={blocked} onChange={(e) => set('supplierLotNo', e.target.value)} className="min-h-11" />
                </FormField>
              </div>
              {needsReason ? (
                <FormField label={t('overrideReason')} hint={t('overrideHint')} required error={fieldErrorKey(errors.overrideReason)}>
                  <Textarea value={form.overrideReason} maxLength={500} rows={2} onChange={(e) => set('overrideReason', e.target.value)} />
                </FormField>
              ) : null}
              <FormField label={t('notes')}>
                <Textarea value={form.notes} maxLength={2000} rows={2} disabled={blocked} onChange={(e) => set('notes', e.target.value)} />
              </FormField>
              <FormField label={t('attachments')} hint={status === 'online' ? t('attachmentsHint') : t('attachmentsOffline')}>
                <div className="flex flex-col gap-2">
                  <FileDropzone accept={['image/jpeg', 'image/png', 'image/webp', 'application/pdf']} maxSizeBytes={3_500_000} maxFiles={MAX_FILES} existingCount={uploads.length} multiple capture="environment" disabled={blocked || uploading || status !== 'online'} onFiles={(f) => void onFiles(f)} onReject={() => toast({ title: t('attachmentRejected'), tone: 'warning' })} />
                  {uploading ? <Spinner label={t('uploading')} /> : null}
                  {uploads.map((u) => (
                    <div key={u.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                      <span className="flex min-w-0 items-center gap-2"><Paperclip aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{u.name}</span></span>
                      <IconButton type="button" variant="ghost" label={t('removeAttachment', { name: u.name })} onClick={() => dropFile(u.id)} icon={<X aria-hidden="true" className="size-4" />} />
                    </div>
                  ))}
                </div>
              </FormField>
              {formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}
              <div className="flex flex-wrap gap-3">
                <Button type="submit" size="lg" loading={save.isPending} disabled={blocked || uploading}>{t('submit')}</Button>
                <Button type="button" size="lg" variant="outline" onClick={reset}>{t('clear')}</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
