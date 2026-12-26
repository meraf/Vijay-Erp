'use client';

import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button, Combobox, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, FormField, Input, Select, Textarea, type ComboboxOption } from '@/components/ui';
import { useOfflineMutation } from '@/modules/offline/client/hooks';
import { VEHICLE_TYPES, type VehicleType } from '../lib/constants';
import { plateKey } from '../lib/match';
import type { VehicleRow } from '../server/vehicles';
import { useRegistrySaved, useWeighbridgeError } from './registry-client';

const NONE = 'none';
interface Body { id?: string; createOnly: boolean; plate: string; vehicleType: VehicleType | null; defaultPartyId: string | null; notes: string }

/** Add (`vehicle` null) or edit. Mount it only while open, so the fields start from the row every time. */
export function VehicleFormDialog({ vehicle, parties, onClose }: { vehicle: VehicleRow | null; parties: ComboboxOption[]; onClose: () => void }) {
  const t = useTranslations('vehicles');
  const c = useTranslations('common.actions');
  const errorText = useWeighbridgeError();
  const saved = useRegistrySaved();
  const [plate, setPlate] = useState(vehicle?.plateDisplay ?? '');
  const [type, setType] = useState<string>(vehicle?.vehicleType ?? NONE);
  const [partyId, setParty] = useState<string | null>(vehicle?.defaultPartyId ?? null);
  const [notes, setNotes] = useState(vehicle?.notes ?? '');
  const [plateError, setPlateError] = useState(false);
  const save = useOfflineMutation<Body>({
    request: (body) => ({ route: '/api/weighbridge/vehicles', method: 'POST', body, orderKey: `vehicle:${plateKey(body.plate)}`, entity: { type: 'weighbridge' }, label: t(vehicle ? 'edit' : 'add') }),
    onSaved: (result) => { saved(result, t('saved')); onClose(); },
  });

  // An inactive usual party is not in the pick list; keep showing it until the user changes it.
  const options = vehicle?.defaultPartyId && !parties.some((p) => p.value === vehicle.defaultPartyId)
    ? [...parties, { value: vehicle.defaultPartyId, label: vehicle.partyCode ?? vehicle.defaultPartyId }]
    : parties;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (save.isPending) return;
    const valid = /^[A-Z0-9]{2,20}$/.test(plateKey(plate));
    setPlateError(!valid);
    if (!valid) return;
    save.mutate({ id: vehicle?.id, createOnly: !vehicle, plate: plate.trim(), vehicleType: type === NONE ? null : (type as VehicleType), defaultPartyId: partyId, notes });
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <form onSubmit={submit} noValidate>
          <DialogHeader><DialogTitle>{t(vehicle ? 'edit' : 'add')}</DialogTitle></DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            {save.error ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{errorText(save.error)}</p> : null}
            <FormField label={t('plate')} hint={vehicle ? t('plateHint') : undefined} error={plateError ? 'weighbridge.errors.plate_invalid' : undefined} required>
              <Input value={plate} maxLength={32} autoCapitalize="characters" autoComplete="off" spellCheck={false} disabled={Boolean(vehicle && vehicle.visits > 0)} onChange={(e) => setPlate(e.target.value.toUpperCase())} />
            </FormField>
            <FormField label={t('type')}>
              <Select value={type} onValueChange={setType} options={[{ value: NONE, label: t('notSet') }, ...VEHICLE_TYPES.map((v) => ({ value: v, label: t(`types.${v}`) }))]} />
            </FormField>
            <FormField label={t('defaultParty')}>
              <Combobox value={partyId} onValueChange={(v) => setParty(v)} options={options} />
            </FormField>
            <FormField label={t('notes')}>
              <Textarea value={notes} rows={3} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
            </FormField>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={onClose}>{c('cancel')}</Button>
            <Button type="submit" size="lg" loading={save.isPending}>{t('save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
