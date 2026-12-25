'use client';
import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import { button, Failure, Field, Select } from './shared';

export type Person = { id: string; code: string; names: Record<string, string>; effectiveFrom: string | null; payType: string | null; baseRate: string | null; hasBank: boolean | null };

export function ProfilesScreen({ canBank }: { canBank: boolean }) {
  const t = useTranslations('payroll');
  const locale = useLocale();
  const people = useQuery({ queryKey: ['payroll', 'profiles'], queryFn: () => apiFetch<Person[]>('/api/payroll/profiles') });
  const rules = useQuery({ queryKey: ['payroll', 'rules'], queryFn: () => apiFetch<{ id: string; names: Record<string, string> }[]>('/api/payroll/rules') });
  const [picked, setPicked] = useState<string[]>([]);
  const [form, setForm] = useState({ effectiveFrom: '', payType: 'monthly', baseRate: '', ruleSetId: '', overrides: '', bankDetails: '' });
  const set = (k: keyof typeof form) => (v: string) => { setForm({ ...form, [k]: v }); save.reset(); };
  const save = useMutation({
    mutationFn: () => {
      // Overrides are typed as "component_key=amount, other_key=amount".
      const overrides = Object.fromEntries(form.overrides.split(',').filter((p) => p.includes('=')).map((p) => { const [k, v] = p.split('=').map((s) => s.trim()); return [k!, { amount: v! }]; }));
      return apiFetch('/api/payroll/profiles', { mutationId: true, body: { ...form, overrides, employeeIds: picked, bankDetails: picked.length === 1 ? form.bankDetails : '' } });
    },
    onSuccess: () => { setForm((f) => ({ ...f, bankDetails: '' })); void people.refetch(); },
  });
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-xl font-bold">{t('profiles')}</h1>
      <Failure error={people.error} />
      <button type="button" className={button} onClick={() => setPicked(picked.length ? [] : (people.data ?? []).map((p) => p.id))}>{t('selectAll')}</button>
      <ul className="max-h-80 overflow-auto rounded-md border">
        {people.data?.map((p) => (
          <li key={p.id}>
            <label className="flex min-h-11 items-center gap-2 px-3">
              <input type="checkbox" checked={picked.includes(p.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))} />
              <span className="flex-1">{p.code} {p.names[locale] || p.names.en}</span>
              <span className="text-sm">{p.baseRate ? `${t(`payTypes.${p.payType}`)} ${p.baseRate} (${p.effectiveFrom})${p.hasBank ? ` · ${t('hasBank')}` : ''}` : t('noProfile')}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={t('effectiveFrom')} type="date" value={form.effectiveFrom} onChange={set('effectiveFrom')} />
        <Select label={t('payType')} value={form.payType} onChange={set('payType')} options={['hourly', 'daily', 'monthly'].map((v): [string, string] => [v, t(`payTypes.${v}`)])} />
        <Field label={t('baseRate')} value={form.baseRate} onChange={set('baseRate')} />
        <Select label={t('ruleSet')} value={form.ruleSetId} onChange={set('ruleSetId')} options={[['', '—'], ...(rules.data ?? []).map((s): [string, string] => [s.id, s.names[locale] || s.names.en!])]} />
        <Field label={t('overrides')} value={form.overrides} onChange={set('overrides')} />
        {canBank && picked.length === 1 && <Field label={t('bankDetails')} value={form.bankDetails} onChange={set('bankDetails')} />}
      </div>
      <Failure error={save.error} />
      {save.isSuccess && <p role="status">{t('saved')}</p>}
      <button type="button" className={button} disabled={save.isPending || !picked.length || !form.effectiveFrom || !form.baseRate || !form.ruleSetId} onClick={() => save.mutate()}>{t('saveProfiles', { count: picked.length })}</button>
    </div>
  );
}
