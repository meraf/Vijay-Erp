'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, IconButton, Input, SegmentedControl, Textarea, TranslatableInput } from '@/components/ui';
import { issuesToErrors, partyCreateSchema, partyPatchSchema } from '../lib/schemas';
import { emptyPartyForm, partyPatch, partyPayload, partyToForm, type PartyForm } from '../lib/screen-logic';
import { PARTY_TYPES, type PartyRecord, type PartyType } from '../lib/types';
import { createParty, patchParty } from './md-client';
import { fieldErrorKey, useMdError } from './use-md';

/** Create or edit a supplier/customer. Phones: one per line. Tax ids: label + value rows. */
export function PartyFormDialog({ open, onOpenChange, party, defaultType, onSaved }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  party: PartyRecord | null;
  defaultType: PartyType;
  onSaved: (saved: PartyRecord, created: boolean) => void;
}) {
  const t = useTranslations('parties.form');
  const ty = useTranslations('masterdata.partyTypes');
  const c = useTranslations('common.actions');
  const mdError = useMdError();
  const [form, setForm] = useState<PartyForm>(emptyPartyForm(defaultType));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(party ? partyToForm(party) : emptyPartyForm(defaultType));
    setErrors({});
    setFormError(null);
  }, [open, party, defaultType]);

  const set = <K extends keyof PartyForm>(key: K, value: PartyForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setTax = (i: number, patch: Partial<{ label: string; value: string }>) => set('taxIds', form.taxIds.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const payload = partyPayload(form);
    const patch = party ? partyPatch(party, form) : null;
    const parsed = party ? partyPatchSchema.safeParse(patch) : partyCreateSchema.safeParse(payload);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const e of issuesToErrors(parsed.error)) next[e.field] ??= e.code;
      setErrors(next);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const saved = party ? await patchParty(party.id, patch ?? {}) : await createParty(payload);
      onSaved(saved, !party);
      onOpenChange(false);
    } catch (error) {
      setFormError(mdError(error));
    } finally {
      setBusy(false);
    }
  }
  const err = (field: string) => fieldErrorKey(errors[field]);
  const nothingChanged = party !== null && Object.keys(partyPatch(party, form)).length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{party ? t('editTitle') : t('createTitle')}</DialogTitle>
            <DialogDescription>{party ? t('editDescription') : t('createDescription')}</DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            {formError ? <div role="alert" className="rounded-lg border border-danger bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{formError}</div> : null}
            <FormField label={t('type')} required>
              <SegmentedControl size="md" value={form.type} onValueChange={(v) => set('type', v as PartyType)} aria-label={t('type')} options={PARTY_TYPES.map((v) => ({ value: v, label: ty(v) }))} />
            </FormField>
            <FormField label={t('code')} hint={party ? t('codeLocked') : t('codeHint')} error={err('code')} required>
              <Input value={form.code} disabled={party !== null} maxLength={40} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => set('code', e.target.value)} />
            </FormField>
            <FormField label={t('names')} hint={t('namesHint')} error={err('names')} required>
              <TranslatableInput value={form.names} onChange={(v) => set('names', v)} invalid={Boolean(errors.names)} />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t('contactPerson')} error={err('contactPerson')} showOptional>
                <Input value={form.contactPerson} maxLength={120} onChange={(e) => set('contactPerson', e.target.value)} />
              </FormField>
              <FormField label={t('email')} error={err('email')} showOptional>
                <Input type="email" inputMode="email" autoComplete="off" value={form.email} maxLength={200} onChange={(e) => set('email', e.target.value)} />
              </FormField>
            </div>
            <FormField label={t('phones')} hint={t('phonesHint')} error={err('phones')} showOptional>
              <Textarea value={form.phones} rows={2} inputMode="tel" onChange={(e) => set('phones', e.target.value)} />
            </FormField>
            <FormField label={t('address')} error={err('address')} showOptional>
              <Textarea value={form.address} rows={2} maxLength={500} onChange={(e) => set('address', e.target.value)} />
            </FormField>
            <FormField label={t('taxIds')} hint={t('taxIdsHint')} error={err('taxIds')} showOptional>
              <div className="flex flex-col gap-2">
                {form.taxIds.map((x, i) => (
                  <div key={i} className="grid grid-cols-[1fr_auto] items-start gap-2 sm:grid-cols-[10rem_1fr_auto]">
                    <Input className="col-span-2 sm:col-span-1" value={x.label} maxLength={40} placeholder={t('taxLabel')} aria-label={t('taxLabel')} onChange={(e) => setTax(i, { label: e.target.value })} />
                    <Input value={x.value} maxLength={60} placeholder={t('taxValue')} aria-label={t('taxValue')} onChange={(e) => setTax(i, { value: e.target.value })} />
                    <IconButton label={c('remove')} icon={<Trash2 aria-hidden="true" className="size-5" />} onClick={() => set('taxIds', form.taxIds.filter((_, j) => j !== i))} />
                  </div>
                ))}
                {form.taxIds.length < 10 ? <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => set('taxIds', [...form.taxIds, { label: '', value: '' }])}><Plus aria-hidden="true" className="size-4" />{t('addTaxId')}</Button> : null}
              </div>
            </FormField>
            <FormField label={t('notes')} error={err('notes')} showOptional>
              <Textarea value={form.notes} rows={3} maxLength={2000} onChange={(e) => set('notes', e.target.value)} />
            </FormField>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>{c('cancel')}</Button>
            <Button type="submit" size="lg" loading={busy} disabled={nothingChanged}>{party ? c('saveChanges') : c('create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
