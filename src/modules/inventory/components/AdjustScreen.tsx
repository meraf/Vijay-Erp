'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useMemo, useState, type FormEvent } from 'react';
import { Button, Card, CardContent, FormField, PageHeader, SegmentedControl, Select, Spinner, Textarea } from '@/components/ui';
import { useOfflineMutation } from '@/modules/offline/client';
import { ADJUST_ROUTE, fetchReasons, invKeys, type PostResult } from './inv-client';
import { PostedPanel, QuantityUnitField, type Outcome } from './MovementShared';
import { ItemPicker, useItems } from './pickers';
import { adjustErrors, adjustPayload, emptyAdjustForm, type AdjustForm } from '../lib/screen-logic';
import { fieldErrorKey, useInvError, useInvName } from './use-inv';

export function AdjustScreen() {
  const t = useTranslations('inv.adjust');
  const invError = useInvError();
  const name = useInvName();
  const { items } = useItems();
  const [form, setForm] = useState<AdjustForm>(emptyAdjustForm());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const item = useMemo(() => items.find((i) => i.id === form.itemId) ?? null, [items, form.itemId]);
  const kind = form.direction === 'in' ? 'adjustment_in' : 'adjustment_out';
  const reasons = useQuery({ queryKey: invKeys.reasons(kind), queryFn: () => fetchReasons(kind), staleTime: 60_000 });
  const set = <K extends keyof AdjustForm>(key: K, value: AdjustForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  const save = useOfflineMutation<ReturnType<typeof adjustPayload>>({
    request: (body) => ({ route: ADJUST_ROUTE, method: 'POST', body, orderKey: 'inventory:movements', entity: { type: 'inventory' }, label: `${t('title')}: ${item?.code ?? ''} ${body.quantity}` }),
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const found = adjustErrors(form, item);
    setErrors(found);
    if (Object.keys(found).length || !item) return;
    try {
      const result = await save.mutateAsync(adjustPayload(form, item));
      setOutcome(result.status === 'sent' ? { status: 'sent', id: result.id, data: result.data as PostResult } : { status: 'queued', id: result.id });
    } catch (error) {
      setFormError(invError.text(error));
    }
  }
  const reset = () => { setForm(emptyAdjustForm()); setErrors({}); setFormError(null); setOutcome(null); };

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
              <FormField label={t('direction')}>
                <SegmentedControl value={form.direction} onValueChange={(v) => setForm((f) => ({ ...f, direction: v as 'in' | 'out', reasonCodeId: '' }))} aria-label={t('direction')} options={[{ value: 'out', label: t('decrease') }, { value: 'in', label: t('increase') }]} />
              </FormField>
              <FormField label={t('quantity')} required error={fieldErrorKey(errors.quantity)}>
                <QuantityUnitField label={t('quantity')} value={form.quantity} unit={form.unit} item={item} invalid={Boolean(errors.quantity)} onValue={(v) => set('quantity', v)} onUnit={(u) => set('unit', u)} />
              </FormField>
              <FormField label={t('reason')} required error={fieldErrorKey(errors.reasonCodeId)}>
                <Select value={form.reasonCodeId} onValueChange={(v) => set('reasonCodeId', v)} placeholder={reasons.isLoading ? undefined : t('reasonPlaceholder')} aria-label={t('reason')} options={(reasons.data ?? []).map((r) => ({ value: r.id, label: name(r) }))} />
                {reasons.isLoading ? <Spinner label={t('loading')} /> : null}
                {reasons.isError ? <p role="alert" className="text-sm">{t('reasonsError')}</p> : null}
              </FormField>
              <FormField label={t('notes')} hint={t('notesHint')} required error={fieldErrorKey(errors.notes)}>
                <Textarea value={form.notes} maxLength={2000} rows={3} onChange={(e) => set('notes', e.target.value)} />
              </FormField>
              {formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}
              <div className="flex flex-wrap gap-3">
                <Button type="submit" size="lg" loading={save.isPending}>{t('submit')}</Button>
                <Button type="button" size="lg" variant="outline" onClick={reset}>{t('clear')}</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
