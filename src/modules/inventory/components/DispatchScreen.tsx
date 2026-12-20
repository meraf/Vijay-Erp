'use client';

import { useQuery } from '@tanstack/react-query';
import { OctagonAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState, type FormEvent } from 'react';
import { Button, Card, CardContent, Checkbox, FormField, Input, NumberField, PageHeader, Spinner, Textarea } from '@/components/ui';
import { useOfflineMutation } from '@/modules/offline/client';
import { DISPATCH_ROUTE, fetchLots, invKeys, type PostResult } from './inv-client';
import { PostedPanel, QuantityUnitField, type Outcome } from './MovementShared';
import { ItemPicker, PartyPicker, useItems, useParties } from './pickers';
import { dispatchErrors, dispatchPayload, emptyDispatchForm, groupDigits, picksTotal, type DispatchForm } from '../lib/screen-logic';
import { fieldErrorKey, useInvError, type Violation } from './use-inv';

export function DispatchScreen() {
  const t = useTranslations('inv.dispatch');
  const invError = useInvError();
  const { items, loading } = useItems(['raw_material', 'scrap', 'finished_product', 'consumable']);
  const { parties } = useParties('customer');
  const [form, setForm] = useState<DispatchForm>(emptyDispatchForm());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const item = useMemo(() => items.find((i) => i.id === form.itemId) ?? null, [items, form.itemId]);
  const set = <K extends keyof DispatchForm>(key: K, value: DispatchForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  const lotQuery = { itemId: form.itemId, onlyOpen: true, page: 1, pageSize: 100 };
  const lots = useQuery({ queryKey: invKeys.lots(lotQuery), queryFn: () => fetchLots(lotQuery), enabled: Boolean(form.itemId) && form.useLots });
  const lotRows = lots.data?.rows ?? [];

  const save = useOfflineMutation<ReturnType<typeof dispatchPayload>>({
    request: (body) => ({ route: DISPATCH_ROUTE, method: 'POST', body, orderKey: 'inventory:movements', entity: { type: 'inventory' }, label: `${t('title')}: ${item?.code ?? ''} ${body.quantity}` }),
  });

  const setPick = (lotId: string, quantity: string) => setForm((f) => ({ ...f, picks: [...f.picks.filter((p) => p.lotId !== lotId), { lotId, quantity }] }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    setBlocked([]);
    const found = dispatchErrors(form, item, lotRows);
    setErrors(found);
    if (Object.keys(found).length || !item) return;
    try {
      const result = await save.mutateAsync(dispatchPayload(form, item, lotRows));
      setOutcome(result.status === 'sent' ? { status: 'sent', id: result.id, data: result.data as PostResult } : { status: 'queued', id: result.id });
    } catch (error) {
      const list: Violation[] = invError.violationsOf(error);
      if (list.length) setBlocked(invError.violations(list));
      setFormError(invError.text(error));
    }
  }
  const reset = () => { setForm(emptyDispatchForm()); setErrors({}); setFormError(null); setBlocked([]); setOutcome(null); };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} />
      {outcome ? <PostedPanel outcome={outcome} onAgain={reset} /> : (
        <Card>
          <CardContent className="p-4 sm:p-6">
            <form onSubmit={submit} noValidate className="flex flex-col gap-4">
              <FormField label={t('item')} required error={fieldErrorKey(errors.itemId)}>
                <ItemPicker value={form.itemId} items={items} invalid={Boolean(errors.itemId)} onChange={(i) => setForm((f) => ({ ...f, itemId: i?.id ?? '', unit: i?.baseUnit ?? '', picks: [], useLots: i?.batchTracked ? true : f.useLots }))} />
              </FormField>
              {loading ? <Spinner label={t('loading')} /> : null}
              {item?.batchTracked ? <p className="rounded-lg border border-border bg-muted p-3 text-sm">{t('batchHint')}</p> : null}
              <Checkbox checked={form.useLots} disabled={!item || item.batchTracked} onCheckedChange={(v) => setForm((f) => ({ ...f, useLots: v === true, picks: [] }))} label={t('chooseLots')} />
              {form.useLots ? (
                <FormField label={t('lots')} hint={t('lotsHint', { unit: item?.baseUnit ?? '' })} error={fieldErrorKey(errors.picks)}>
                  <div className="flex flex-col gap-2">
                    {lots.isLoading ? <Spinner label={t('loading')} /> : null}
                    {lots.isError ? <p role="alert" className="text-sm">{t('lotsError')}</p> : null}
                    {!lots.isLoading && !lotRows.length ? <p className="text-sm text-muted-foreground">{t('noLots')}</p> : null}
                    {lotRows.map((lot) => (
                      <div key={lot.id} className="grid grid-cols-1 items-center gap-2 rounded-lg border border-border p-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
                        <div className="min-w-0 text-sm">
                          <p className="font-mono font-semibold">{lot.lotNo}</p>
                          <p className="text-muted-foreground">{t('lotLine', { remaining: groupDigits(lot.qtyRemaining), unit: lot.baseUnit })}{lot.supplierLotNo ? ` · ${lot.supplierLotNo}` : ''}</p>
                        </div>
                        <NumberField value={form.picks.find((p) => p.lotId === lot.id)?.quantity ?? ''} onValueChange={(v) => setPick(lot.id, v)} unit={lot.baseUnit} aria-label={t('lotQuantity', { lot: lot.lotNo })} className="min-h-11" />
                      </div>
                    ))}
                    <p className="text-sm font-semibold">{t('picked', { total: groupDigits(picksTotal(form.picks)), unit: item?.baseUnit ?? '' })}</p>
                  </div>
                </FormField>
              ) : (
                <FormField label={t('quantity')} required error={fieldErrorKey(errors.quantity)}>
                  <QuantityUnitField label={t('quantity')} value={form.quantity} unit={form.unit} item={item} invalid={Boolean(errors.quantity)} onValue={(v) => set('quantity', v)} onUnit={(u) => set('unit', u)} />
                </FormField>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label={t('customer')}>
                  <PartyPicker value={form.partyId} parties={parties} placeholder={t('customerPlaceholder')} onChange={(v) => set('partyId', v)} />
                </FormField>
                <FormField label={t('vehicle')} hint={t('vehicleHint')}>
                  <Input value={form.vehicle} maxLength={32} autoCapitalize="characters" onChange={(e) => set('vehicle', e.target.value)} className="min-h-11" />
                </FormField>
              </div>
              <FormField label={t('notes')}>
                <Textarea value={form.notes} maxLength={2000} rows={2} onChange={(e) => set('notes', e.target.value)} />
              </FormField>
              {blocked.length ? (
                <div role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">
                  <p className="flex items-center gap-2 font-semibold"><OctagonAlert aria-hidden="true" className="size-5 shrink-0" />{t('blockedTitle')}</p>
                  <ul className="mt-2 list-disc ps-6">{blocked.map((line, i) => <li key={i} className="break-words">{line}</li>)}</ul>
                </div>
              ) : formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}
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
