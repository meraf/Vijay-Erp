'use client';

import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, NumberField, Select, Textarea } from '@/components/ui';
import { useRouter } from '@/i18n/navigation';
import { ItemPicker, useItems } from '@/modules/inventory/components/pickers';
import { localizedName } from '@/modules/masterdata/lib/names';
import { useOfflineMutation } from '@/modules/offline/client';
import { quantityError } from '@/modules/inventory/lib/screen-logic';
import { batKeys, CREATE_ROUTE, fetchBatchSettings, type BatchView } from './batches-client';
import { fe, useBatError } from './use-bat';
import { toast } from '@/components/ui';

interface Form { productItemId: string; plannedQty: string; heatNumber: string; rollingBatchRef: string; shiftKey: string; line: string; notes: string; custom: Record<string, string> }
const EMPTY: Form = { productItemId: '', plannedQty: '', heatNumber: '', rollingBatchRef: '', shiftKey: '', line: '', notes: '', custom: {} };

/** Creates a draft batch. The number is allocated by the server, so a batch created offline shows as pending until it is delivered. */
export function NewBatchDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations('bat.create');
  const locale = useLocale();
  const router = useRouter();
  const batError = useBatError();
  const { items } = useItems(['finished_product']);
  const settings = useQuery({ queryKey: batKeys.settings, queryFn: fetchBatchSettings, staleTime: 5 * 60_000 });
  const [form, setForm] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const fields = useMemo(() => (form.productItemId ? settings.data?.customFields[form.productItemId] ?? [] : []), [settings.data, form.productItemId]);
  const shifts = settings.data?.shifts ?? [];

  const save = useOfflineMutation<Record<string, unknown>>({
    request: (body) => ({ route: CREATE_ROUTE, method: 'POST', body, orderKey: 'batches', entity: { type: 'batches' }, label: `${t('title')}: ${items.find((i) => i.id === form.productItemId)?.code ?? ''}` }),
  });

  function close(next: boolean) { if (!next) { setForm(EMPTY); setErrors({}); setFormError(null); } onOpenChange(next); }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const found: Record<string, string> = {};
    if (!form.productItemId) found.productItemId = 'product_required';
    if (form.plannedQty.trim() && quantityError(form.plannedQty)) found.plannedQty = quantityError(form.plannedQty)!;
    for (const f of fields) if (f.required && !form.custom[f.key]?.trim()) found[`cf:${f.key}`] = 'field_required';
    setErrors(found);
    if (Object.keys(found).length) return;
    const customFields = Object.fromEntries(fields.map((f) => [f.key, (form.custom[f.key] ?? '').trim()]).filter(([, v]) => v !== ''));
    try {
      const result = await save.mutateAsync({
        productItemId: form.productItemId,
        ...(form.plannedQty.trim() ? { plannedQty: form.plannedQty.trim() } : {}),
        ...(form.heatNumber.trim() ? { heatNumber: form.heatNumber.trim() } : {}),
        ...(form.rollingBatchRef.trim() ? { rollingBatchRef: form.rollingBatchRef.trim() } : {}),
        ...(form.shiftKey ? { shiftKey: form.shiftKey } : {}),
        ...(form.line.trim() ? { line: form.line.trim() } : {}),
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
        customFields,
      });
      close(false);
      if (result.status === 'sent') {
        const batch = result.data as BatchView;
        toast({ title: t('created', { no: batch.batchNo }), tone: 'success' });
        router.push(`/batches/${batch.id}`);
      } else {
        toast({ title: t('queued'), description: t('queuedBody'), tone: 'info' });
      }
    } catch (error) {
      setFormError(batError.text(error));
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent size="lg">
        <form onSubmit={submit} noValidate>
          <DialogHeader><DialogTitle>{t('title')}</DialogTitle><DialogDescription>{t('description')}</DialogDescription></DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <FormField label={t('product')} required error={fe(errors.productItemId)}>
              <ItemPicker value={form.productItemId} items={items} invalid={Boolean(errors.productItemId)} onChange={(i) => setForm((f) => ({ ...f, productItemId: i?.id ?? '', custom: {} }))} />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t('plannedQty')} error={fe(errors.plannedQty)}>
                <NumberField value={form.plannedQty} onValueChange={(v) => set('plannedQty', v)} decimals={3} invalid={Boolean(errors.plannedQty)} className="min-h-11" />
              </FormField>
              <FormField label={t('shift')} hint={t('shiftHint')}>
                <Select value={form.shiftKey || 'auto'} onValueChange={(v) => set('shiftKey', v === 'auto' ? '' : v)} aria-label={t('shift')}
                  options={[{ value: 'auto', label: t('shiftAuto') }, ...shifts.map((s) => ({ value: s.key, label: `${s.key} · ${localizedName({ names: s.names }, locale)}` }))]} />
              </FormField>
              <FormField label={t('heat')}><Input value={form.heatNumber} maxLength={40} onChange={(e) => set('heatNumber', e.target.value)} className="min-h-11" /></FormField>
              <FormField label={t('rollingRef')}><Input value={form.rollingBatchRef} maxLength={40} onChange={(e) => set('rollingBatchRef', e.target.value)} className="min-h-11" /></FormField>
              <FormField label={t('line')}><Input value={form.line} maxLength={40} onChange={(e) => set('line', e.target.value)} className="min-h-11" /></FormField>
            </div>
            {fields.length ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {fields.map((f) => (
                  <FormField key={f.key} label={localizedName({ names: f.names }, locale)} required={f.required} error={fe(errors[`cf:${f.key}`])}>
                    <Input type={f.type === 'date' ? 'date' : 'text'} inputMode={f.type === 'number' ? 'decimal' : undefined} maxLength={200} value={form.custom[f.key] ?? ''} className="min-h-11"
                      onChange={(e) => setForm((s) => ({ ...s, custom: { ...s.custom, [f.key]: e.target.value } }))} />
                  </FormField>
                ))}
              </div>
            ) : null}
            <FormField label={t('notes')}><Textarea value={form.notes} maxLength={1000} rows={2} onChange={(e) => set('notes', e.target.value)} /></FormField>
            {formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => close(false)}>{t('cancel')}</Button>
            <Button type="submit" size="lg" loading={save.isPending}>{t('submit')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
