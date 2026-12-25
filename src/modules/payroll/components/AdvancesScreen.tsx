'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import { useOfflineMutation } from '@/modules/offline/client/hooks';
import { button, Failure, Field, Select } from './shared';

type Person = { id: string; code: string; names: Record<string, string> };
type Advance = { id: string; employeeId: string; amount: string; balance: string; issuedOn: string };

/** `people` comes from the server page, so this screen does not need the profiles permission. */
export function AdvancesScreen({ people }: { people: Person[] }) {
  const t = useTranslations('payroll');
  const locale = useLocale();
  const [form, setForm] = useState({ employeeId: '', amount: '', perPeriod: '', issuedOn: '' });
  const list = useQuery({ queryKey: ['payroll', 'advances'], queryFn: () => apiFetch<Advance[]>('/api/payroll/advances') });
  const save = useOfflineMutation<typeof form>({
    request: (body) => ({ route: '/api/payroll/advances', method: 'POST', body, label: t('advances') }),
    onSaved: () => { setForm({ employeeId: '', amount: '', perPeriod: '', issuedOn: '' }); void list.refetch(); },
  });
  const set = (k: keyof typeof form) => (v: string) => { setForm({ ...form, [k]: v }); save.reset(); };
  const name = (id: string) => { const p = people.find((x) => x.id === id); return p ? `${p.code} ${p.names[locale] || p.names.en}` : id; };
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-xl font-bold">{t('advances')}</h1>
      <div className="grid gap-2 sm:grid-cols-2">
        <Select label={t('employee')} value={form.employeeId} onChange={set('employeeId')} options={[['', '—'], ...people.map((p): [string, string] => [p.id, name(p.id)])]} />
        <Field label={t('amount')} value={form.amount} onChange={set('amount')} />
        <Field label={t('perPeriod')} value={form.perPeriod} onChange={set('perPeriod')} />
        <Field label={t('issuedOn')} type="date" value={form.issuedOn} onChange={set('issuedOn')} />
      </div>
      <Failure error={save.error ?? list.error} />
      {save.isSuccess && <p role="status">{t('saved')}</p>}
      <button type="button" className={button} disabled={save.isPending || !form.employeeId || !form.amount || !form.perPeriod || !form.issuedOn} onClick={() => save.mutate(form)}>{t('save')}</button>
      <ul className="space-y-1">{list.data?.map((a) => <li key={a.id} className="rounded-md border p-2">{name(a.employeeId)} · {a.issuedOn} · {a.amount} · {t('balance')}: {a.balance}</li>)}</ul>
    </div>
  );
}
