'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type FormEvent } from 'react';
import { Button, Checkbox, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, EmptyState, FormField, IconButton, NumberField, PageHeader, Skeleton, StatusPill, toast, useConfirm } from '@/components/ui';
import { useCan } from '@/modules/auth/client';
import { deleteRule, fetchRules, fetchStock, invKeys, saveRule, type AlertRuleRow } from './inv-client';
import { ItemPicker, useItems } from './pickers';
import { QUANTITY_PATTERN, groupDigits, levelTone, roleChoices, trimZeros } from '../lib/screen-logic';
import { fieldErrorKey, useInvError, useInvName } from './use-inv';

interface RuleForm { itemId: string; minLevel: string; roles: string[]; active: boolean }
const blankForm = (): RuleForm => ({ itemId: '', minLevel: '', roles: ['store_keeper', 'supervisor'], active: true });

export function AlertsScreen() {
  const t = useTranslations('inv.alerts');
  const tr = useTranslations('inv.alerts.roles');
  const ts = useTranslations('inventory.stockStatus');
  const name = useInvName();
  const invError = useInvError();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const canEdit = useCan('inventory.alerts');
  const { items } = useItems();
  const rules = useQuery({ queryKey: invKeys.rules, queryFn: fetchRules });
  const breaches = useQuery({ queryKey: invKeys.stock({ breaches: true }), queryFn: () => fetchStock({ q: '', level: 'attention', sort: 'level', dir: 'desc', page: 1, pageSize: 100 }), refetchInterval: 60_000 });
  const [editing, setEditing] = useState<AlertRuleRow | 'new' | null>(null);
  const [form, setForm] = useState<RuleForm>(blankForm());
  const [isDefault, setIsDefault] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (editing === null) return;
    setErrors({}); setFormError(null);
    if (editing === 'new') { setForm(blankForm()); setIsDefault(false); return; }
    setIsDefault(editing.itemId === null);
    setForm({ itemId: editing.itemId ?? '', minLevel: editing.minLevel ? trimZeros(editing.minLevel) : '', roles: editing.notifyRoles, active: editing.isActive });
  }, [editing]);

  const refresh = () => void qc.invalidateQueries({ queryKey: invKeys.all });
  const save = useMutation({
    mutationFn: () => saveRule({ itemId: isDefault ? null : form.itemId, minLevel: form.minLevel.trim() === '' ? null : form.minLevel.trim(), notifyRoles: form.roles, isActive: form.active }),
    onSuccess: () => { refresh(); setEditing(null); toast({ title: t('saved'), tone: 'success' }); },
    onError: (e) => setFormError(invError.text(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteRule(id),
    onSuccess: () => { refresh(); toast({ title: t('deleted'), tone: 'success' }); },
    onError: (e) => toast({ title: t('deleteFailed'), description: invError.text(e), tone: 'danger' }),
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (!isDefault && !form.itemId) found.itemId = 'item_required';
    if (form.minLevel.trim() !== '' && !QUANTITY_PATTERN.test(form.minLevel.trim())) found.minLevel = 'quantity_invalid';
    setErrors(found);
    if (!Object.keys(found).length) save.mutate();
  }
  async function askDelete(row: AlertRuleRow) {
    if (await confirm({ title: t('deleteTitle', { name: row.itemCode ?? '' }), description: t('deleteBody'), confirmLabel: t('delete'), tone: 'danger' })) remove.mutate(row.id);
  }
  const toggleRole = (key: string, on: boolean) => setForm((f) => ({ ...f, roles: on ? Array.from(new Set([...f.roles, key])) : f.roles.filter((r) => r !== key) }));
  const roleLabel = (key: string) => (tr.has(key as never) ? tr(key as never) : key);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('title')} description={t('description')} actions={canEdit ? <Button onClick={() => setEditing('new')}><Plus aria-hidden="true" className="size-5" />{t('newRule')}</Button> : undefined} />

      <section aria-labelledby="breaches" className="flex flex-col gap-3">
        <h2 id="breaches" className="text-lg font-semibold">{t('breachesTitle')}</h2>
        {breaches.isLoading ? <Skeleton className="h-24 w-full" /> : breaches.isError ? <p role="alert" className="text-sm">{t('loadError')}</p> : !breaches.data?.rows.length ? <EmptyState title={t('noBreaches')} /> : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {breaches.data.rows.map((r) => (
              <li key={r.itemId} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                <div className="min-w-0"><p className="font-mono text-sm font-semibold break-all">{r.code}</p><p className="break-words text-sm">{name(r)}</p></div>
                <div className="text-end text-sm"><p className="font-semibold tabular-nums">{groupDigits(trimZeros(r.onHand))} {r.unit}</p>{r.min ? <p className="text-muted-foreground tabular-nums">{t('minimum', { min: groupDigits(trimZeros(r.min)), unit: r.unit })}</p> : null}<StatusPill tone={levelTone(r.level)}>{ts(r.level)}</StatusPill></div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="rules" className="flex flex-col gap-3">
        <h2 id="rules" className="text-lg font-semibold">{t('rulesTitle')}</h2>
        {rules.isLoading ? <Skeleton className="h-24 w-full" /> : rules.isError ? <p role="alert" className="text-sm">{t('loadError')}</p> : !rules.data?.length ? <EmptyState title={t('noRules')} /> : (
          <ul className="flex flex-col gap-2">
            {rules.data.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold break-words">{r.itemId === null ? t('defaultRule') : `${r.itemCode} · ${r.itemNames ? name({ names: r.itemNames }) : ''}`}</p>
                  <p className="text-sm text-muted-foreground break-words">{r.minLevel ? t('minLine', { min: groupDigits(trimZeros(r.minLevel)), unit: r.baseUnit ?? '' }) : t('noMinimum')} · {r.notifyRoles.length ? r.notifyRoles.map(roleLabel).join(', ') : t('noRoles')}</p>
                </div>
                <StatusPill tone={r.isActive ? 'success' : 'neutral'}>{r.isActive ? t('active') : t('muted')}</StatusPill>
                {canEdit ? (
                  <div className="flex gap-1">
                    <IconButton label={t('edit')} onClick={() => setEditing(r)} icon={<Pencil aria-hidden="true" className="size-5" />} />
                    {r.itemId !== null ? <IconButton label={t('delete')} onClick={() => void askDelete(r)} icon={<Trash2 aria-hidden="true" className="size-5" />} /> : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog open={editing !== null} onOpenChange={(o) => { if (!o) setEditing(null); }}>
        <DialogContent size="lg">
          <form onSubmit={submit} noValidate>
            <DialogHeader><DialogTitle>{isDefault ? t('defaultRule') : t('ruleTitle')}</DialogTitle><DialogDescription>{isDefault ? t('defaultBody') : t('ruleBody')}</DialogDescription></DialogHeader>
            <DialogBody className="flex flex-col gap-4">
              {!isDefault ? (
                <FormField label={t('item')} required error={fieldErrorKey(errors.itemId)}>
                  <ItemPicker value={form.itemId} items={items} invalid={Boolean(errors.itemId)} disabled={editing !== 'new'} onChange={(i) => setForm((f) => ({ ...f, itemId: i?.id ?? '' }))} />
                </FormField>
              ) : null}
              <FormField label={t('minLevel')} hint={t('minLevelHint')} error={fieldErrorKey(errors.minLevel)}>
                <NumberField value={form.minLevel} onValueChange={(v) => setForm((f) => ({ ...f, minLevel: v }))} decimals={3} invalid={Boolean(errors.minLevel)} className="min-h-11" />
              </FormField>
              <FormField label={t('notifyRoles')} hint={t('notifyHint')}>
                <div className="grid gap-1 sm:grid-cols-2">{roleChoices(form.roles).map((key) => <Checkbox key={key} checked={form.roles.includes(key)} onCheckedChange={(on) => toggleRole(key, on)} label={roleLabel(key)} />)}</div>
              </FormField>
              <Checkbox checked={form.active} onCheckedChange={(v) => setForm((f) => ({ ...f, active: v }))} label={t('ruleActive')} description={t('ruleActiveHint')} />
              {formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" size="lg" onClick={() => setEditing(null)}>{t('cancel')}</Button>
              <Button type="submit" size="lg" loading={save.isPending}>{t('save')}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
