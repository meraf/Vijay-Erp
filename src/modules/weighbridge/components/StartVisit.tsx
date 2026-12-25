'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { newId } from '@/lib/ids';
import { ItemPicker, PartyPicker, useItems, useParties } from '@/modules/inventory/components/pickers';
import { useOfflineMutation } from '@/modules/offline/client/hooks';
import { DepartureMatch } from './DepartureMatch';
import { VisitHeader } from './VisitHeader';
import { BUYABLE_ITEM_TYPES, SELLABLE_ITEM_TYPES, TRANSACTION_TYPES, type TransactionType } from '../lib/constants';
import type { OpenValues } from '../lib/schema';

const field = 'min-h-11 w-full rounded-md border bg-transparent px-3';

/** First step of the gate console: direction, party and material. The weighing follows on the visit's own page. */
export function StartVisit() {
  const t = useTranslations('weighbridge');
  const router = useRouter();
  const [type, setType] = useState<TransactionType>('buy');
  const [partyId, setParty] = useState('');
  const [itemId, setItem] = useState('');
  const [driverName, setDriver] = useState('');
  const [driverPhone, setPhone] = useState('');
  const [referenceNo, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [missing, setMissing] = useState(false);
  const { items } = useItems(type === 'buy' ? BUYABLE_ITEM_TYPES : SELLABLE_ITEM_TYPES);
  const { parties } = useParties(type === 'buy' ? 'supplier' : 'customer');
  const partyLabel = t(type === 'buy' ? 'fields.supplier' : 'fields.customer');
  const save = useOfflineMutation<OpenValues>({
    request: (body) => ({ route: '/api/weighbridge/transactions', method: 'POST', body, orderKey: body.id!, label: t('steps.start') }),
    onSaved: (_result, body) => router.push(`/weighbridge/gate/${body.id}`),
  });

  function pick(next: TransactionType) {
    setType(next);
    setParty('');
    setItem('');
  }

  function submit() {
    if (save.isPending || save.isSuccess) return;
    if (!partyId || !itemId) return setMissing(true);
    setMissing(false);
    save.mutate({ id: newId(), type, partyId, itemId, driverName, driverPhone, referenceNo, notes } as OpenValues);
  }

  const error = missing ? t('errors.invalid_input') : save.error ? (t.has(`errors.${save.error.code}`) ? t(`errors.${save.error.code}`) : t('console.failed')) : '';
  const input = (label: string, value: string, set: (v: string) => void, max: number, kind = 'text') => (
    <label className="flex flex-col gap-1">
      <span>{label}</span>
      <input className={field} type={kind} value={value} maxLength={max} onChange={(e) => set(e.target.value)} />
    </label>
  );

  return (
    <div className="space-y-6">
    <VisitHeader step="start" />
    <form className="mx-auto flex max-w-xl flex-col gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
      <h1 className="text-xl font-bold">{t('nav.console')}</h1>
      <p className="text-muted-foreground">{t('hints.start')}</p>
      <div className="grid grid-cols-2 gap-3">
        {TRANSACTION_TYPES.map((k) => (
          <button key={k} type="button" aria-pressed={type === k} onClick={() => pick(k)} className={`min-h-16 rounded-lg border-2 p-2 ${type === k ? 'border-primary font-bold' : 'border-border'}`}>
            <span className="block text-lg">{t(`type.${k}`)}</span>
            <span className="block text-sm">{t(`typeHint.${k}`)}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="visit-party">{partyLabel}</label>
        <PartyPicker id="visit-party" value={partyId} onChange={setParty} parties={parties} placeholder={partyLabel} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="visit-item">{t('fields.material')}</label>
        <ItemPicker id="visit-item" value={itemId} onChange={(i) => setItem(i?.id ?? '')} items={items} />
      </div>
      {input(t('fields.driver'), driverName, setDriver, 120)}
      {input(t('fields.driverPhone'), driverPhone, setPhone, 32, 'tel')}
      {input(t('fields.reference'), referenceNo, setReference, 64)}
      {input(t('fields.notes'), notes, setNotes, 2000)}
      {error ? <p role="alert" className="text-destructive">{error}</p> : null}
      <button type="submit" disabled={save.isPending || save.isSuccess} className="min-h-12 rounded-md bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50">
        {t('actions.continue')}
      </button>
    </form>
    <DepartureMatch />
    </div>
  );
}
