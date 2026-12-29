'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Ban } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Textarea } from '@/components/ui';
import { apiFetch } from '@/lib/api/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';

/** Ends a visit that should not have been opened. Nothing reaches stock; the record stays, marked cancelled. */
export function CancelVisit({ id }: { id: string }) {
  const t = useTranslations('weighbridge');
  const errorText = useApiErrorText();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const cancel = useMutation({
    mutationFn: () => apiFetch(`/api/weighbridge/transactions/${id}/cancel`, { method: 'POST', body: { reason: reason.trim() } }),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ['weighbridge'] }); setOpen(false); },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (reason.trim().length >= 3) cancel.mutate();
  };

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}><Ban className="size-5" aria-hidden="true" />{t('actions.cancel')}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="md">
          <form onSubmit={submit} noValidate>
            <DialogHeader><DialogTitle>{t('cancel.title')}</DialogTitle><DialogDescription>{t('cancel.help')}</DialogDescription></DialogHeader>
            <DialogBody className="flex flex-col gap-4">
              <FormField label={t('cancel.reason')} required>
                <Textarea value={reason} rows={3} maxLength={500} onChange={(e) => setReason(e.target.value)} />
              </FormField>
              {cancel.isError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{errorText(cancel.error).message}</p> : null}
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" size="lg" onClick={() => setOpen(false)}>{t('actions.back')}</Button>
              <Button type="submit" variant="danger" size="lg" disabled={reason.trim().length < 3} loading={cancel.isPending}>{t('actions.cancel')}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
