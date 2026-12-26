'use client';

import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button, Checkbox, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, FormField, Input } from '@/components/ui';
import { newId } from '@/lib/ids';
import { useOfflineMutation } from '@/modules/offline/client/hooks';
import type { DriverRow } from '../server/vehicles';
import { useRegistrySaved, useWeighbridgeError } from './registry-client';

interface Body { id?: string; name: string; phone: string; idNote: string; isActive: boolean }

/** Add (`driver` null) or edit. Mount it only while open. */
export function DriverFormDialog({ driver, onClose }: { driver: DriverRow | null; onClose: () => void }) {
  const t = useTranslations('vehicles.drivers');
  const c = useTranslations('common.actions');
  const errorText = useWeighbridgeError();
  const saved = useRegistrySaved();
  const [key] = useState(() => driver?.id ?? newId());
  const [name, setName] = useState(driver?.name ?? '');
  const [phone, setPhone] = useState(driver?.phone ?? '');
  const [idNote, setIdNote] = useState(driver?.idNote ?? '');
  const [isActive, setActive] = useState(driver?.isActive ?? true);
  const [missing, setMissing] = useState(false);
  const save = useOfflineMutation<Body>({
    request: (body) => ({ route: '/api/weighbridge/drivers', method: 'POST', body, orderKey: `driver:${key}`, entity: { type: 'weighbridge' }, label: t(driver ? 'edit' : 'add') }),
    onSaved: (result) => { saved(result, t('saved')); onClose(); },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (save.isPending) return;
    setMissing(!name.trim());
    if (!name.trim()) return;
    save.mutate({ id: driver?.id, name: name.trim(), phone: phone.trim(), idNote: idNote.trim(), isActive });
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <form onSubmit={submit} noValidate>
          <DialogHeader><DialogTitle>{t(driver ? 'edit' : 'add')}</DialogTitle></DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            {save.error ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{errorText(save.error)}</p> : null}
            <FormField label={t('name')} error={missing ? 'common.validation.required' : undefined} required>
              <Input value={name} maxLength={120} autoComplete="off" onChange={(e) => setName(e.target.value)} />
            </FormField>
            <FormField label={t('phone')}>
              <Input type="tel" inputMode="tel" value={phone} maxLength={32} autoComplete="off" onChange={(e) => setPhone(e.target.value)} />
            </FormField>
            <FormField label={t('idNote')}>
              <Input value={idNote} maxLength={120} autoComplete="off" onChange={(e) => setIdNote(e.target.value)} />
            </FormField>
            <Checkbox label={t('active')} description={t('activeHint')} checked={isActive} onCheckedChange={setActive} />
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
