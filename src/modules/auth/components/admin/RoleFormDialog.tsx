'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, Textarea, TranslatableInput } from '@/components/ui';
import type { Names } from '@/modules/masterdata/lib/names';
import { roleCreateSchema, roleUpdateSchema } from '../../lib/admin-schemas';
import { suggestRoleKey } from '../../lib/admin-rules';
import type { RoleRow } from '../../lib/admin-types';

export interface RoleFormValues { key: string; names: Names; description: string }

const clean = (names: Names) => Object.fromEntries(Object.entries(names).filter(([, v]) => typeof v === 'string' && v.trim() !== '')) as Record<string, string>;

/** Create a custom role (key is suggested from the English name) or edit the names and description of one. */
export function RoleFormDialog({ open, onOpenChange, role, onSubmit }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: RoleRow | null;
  onSubmit: (values: { key: string; names: Record<string, string>; description: string }) => Promise<boolean>;
}) {
  const t = useTranslations('roles.form');
  const c = useTranslations('common.actions');
  const tr = useTranslations();
  const [names, setNames] = useState<Names>({});
  const [key, setKey] = useState('');
  const [keyTouched, setKeyTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<{ key?: string; name?: string; description?: string }>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNames(role?.names ?? {});
    setKey(role?.key ?? '');
    setKeyTouched(false);
    setDescription(role?.description ?? '');
    setErrors({});
  }, [open, role]);

  const changeNames = (next: Names) => {
    setNames(next);
    if (!role && !keyTouched) setKey(suggestRoleKey(next.en ?? ''));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    const payload = { key, names: clean(names), description };
    const parsed = role ? roleUpdateSchema.safeParse(payload) : roleCreateSchema.safeParse({ ...payload, permissions: [] });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        const path = issue.path[0];
        const slot = path === 'key' ? 'key' : path === 'names' ? 'name' : 'description';
        next[slot] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setBusy(true);
    const ok = await onSubmit(payload);
    setBusy(false);
    if (ok) onOpenChange(false);
  }

  const message = (m?: string) => (m && tr.has(m as never) ? tr(m as never) : m);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{role ? t('editTitle') : t('createTitle')}</DialogTitle>
            <DialogDescription>{role ? t('editDescription') : t('createDescription')}</DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <FormField label={t('names')} hint={t('namesHint')} error={message(errors.name)} required>
              <TranslatableInput value={names} onChange={changeNames} invalid={Boolean(errors.name)} />
            </FormField>
            <FormField label={t('key')} hint={role ? undefined : t('keyHint')} error={message(errors.key)} required>
              <Input value={key} disabled={role !== null} onChange={(e) => { setKey(e.target.value); setKeyTouched(true); }} autoCapitalize="none" autoComplete="off" spellCheck={false} />
            </FormField>
            <FormField label={t('description')} error={message(errors.description)} showOptional>
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={300} />
            </FormField>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>{c('cancel')}</Button>
            <Button type="submit" size="lg" loading={busy}>{role ? c('saveChanges') : c('create')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
