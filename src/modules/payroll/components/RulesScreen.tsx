'use client';
import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import enComponents from '../../../../messages/en/paycomponents.json';
import { button, Failure, Field, Select } from './shared';

const KINDS = ['earning', 'deduction', 'employer_contribution', 'advance_recovery'];
const CALCS = ['basic', 'hours', 'per_day', 'fixed', 'percent_of', 'slab', 'formula'];
const LANGS = ['en', 'hi', 'am', 'om'] as const;
type Names = Record<string, string>;
/** Shipped components. Only the English name is stored; the other languages come from `paycomponents` messages. */
const STANDARD = {
  basic: ['earning', 'basic', ''], overtime: ['earning', 'hours', 'overtime'], night_allowance: ['earning', 'hours', 'night'],
  weekend_holiday_pay: ['earning', 'hours', 'weekend'], allowance: ['earning', 'fixed', ''], deduction: ['deduction', 'fixed', ''],
  advance_recovery: ['advance_recovery', 'fixed', ''],
} as const;
type StandardKey = keyof typeof STANDARD;
type Row = Record<'key' | 'kind' | 'calc' | 'ref' | 'formula' | 'rate' | 'amount' | 'min' | 'max' | 'slabs', string> & { names: Names; taxable: boolean };
type Stored = Omit<Row, 'slabs'> & { slabs: { upTo: string | null; percent: string }[] | null };
type RuleSet = { id: string; names: Names; versions: { id: string; effectiveFrom: string; components: Stored[] }[] };
const blank = (): Row => ({ key: '', names: {}, kind: 'earning', calc: 'basic', ref: '', formula: '', rate: '', amount: '', min: '', max: '', slabs: '', taxable: true });
/** Slabs are typed as "upTo:percent, :percent"; an empty upTo is the open last band. */
const toSlabs = (text: string) => (text.trim() ? text.split(',').map((p) => { const [upTo, percent] = p.split(':').map((s) => s.trim()); return { upTo: upTo || null, percent: percent ?? '' }; }) : undefined);

export function RulesScreen({ canEdit }: { canEdit: boolean }) {
  const t = useTranslations('payroll');
  const shipped = useTranslations('paycomponents');
  const locale = useLocale();
  const rules = useQuery({ queryKey: ['payroll', 'rules'], queryFn: () => apiFetch<RuleSet[]>('/api/payroll/rules') });
  const [setId, setSetId] = useState('');
  const [names, setNames] = useState<Names>({});
  const [from, setFrom] = useState('');
  const [list, setList] = useState<Row[]>([blank()]);
  const [sample, setSample] = useState({ payType: 'monthly', baseRate: '10000', payableDays: '26', periodDays: '30', hoursPerDay: '8', overtime: '0' });
  const body = () => list.map((c, i) => ({ ...c, slabs: toSlabs(c.slabs), sort: (i + 1) * 10 }));
  const calc = useMutation({ mutationFn: () => apiFetch<{ gross: string; deductions: string; net: string; steps: { key: string; amount: string }[] }>('/api/payroll/preview', { body: { ...sample, overtimeMinutes: Number(sample.overtime), components: body() } }) });
  const save = useMutation({
    mutationFn: () => apiFetch<{ ruleSetId: string }>('/api/payroll/rules', { mutationId: true, body: { ruleSetId: setId, names: setId ? undefined : names, effectiveFrom: from, components: body() } }),
    onSuccess: (r) => { setSetId(r.ruleSetId); void rules.refetch(); },
  });
  const load = (id: string, versionId?: string) => {
    setSetId(id);
    const versions = rules.data?.find((s) => s.id === id)?.versions ?? [];
    const v = versions.find((x) => x.id === versionId) ?? versions[0];
    setList(v ? v.components.map((c) => ({ ...blank(), ...Object.fromEntries(Object.entries(c).filter(([, x]) => x !== null)), slabs: (c.slabs ?? []).map((s) => `${s.upTo ?? ''}:${s.percent}`).join(', ') })) : [blank()]);
    save.reset(); calc.reset();
  };
  const change = (i: number, patch: Partial<Row>) => { setList(list.map((c, n) => (n === i ? { ...c, ...patch } : c))); save.reset(); };
  const addStandard = (value: string) => {
    if (!value) return;
    const key = value as StandardKey;
    const [kind, how, ref] = STANDARD[key];
    const row: Row = { ...blank(), key, names: { en: enComponents[key] }, kind, calc: how, ref };
    // An untouched empty row is replaced, not left behind to fail the save.
    setList([...list.filter((c) => c.key || c.names.en), row]);
    save.reset();
  };
  const current = rules.data?.find((s) => s.id === setId);
  const opts = (values: string[], group: string): [string, string][] => values.map((v) => [v, t(`${group}.${v}`)]);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="text-xl font-bold">{t('rules')}</h1>
      <Failure error={rules.error} />
      <Select label={t('ruleSet')} value={setId} onChange={(id) => load(id)} options={[['', t('newRuleSet')], ...(rules.data ?? []).map((s): [string, string] => [s.id, s.names[locale] || s.names.en!])]} />
      {!setId && <div className="grid gap-2 sm:grid-cols-2">{LANGS.map((l) => <Field key={l} label={`${t('name')} (${l})`} value={names[l] ?? ''} onChange={(v) => setNames({ ...names, [l]: v })} />)}</div>}
      {!!current?.versions.length && <div className="flex flex-wrap gap-2">{current.versions.map((v) => <button key={v.id} type="button" className={button} onClick={() => load(setId, v.id)}>{v.effectiveFrom}</button>)}</div>}
      {list.map((c, i) => (
        <fieldset key={i} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-4">
          <Field label={t('key')} value={c.key} onChange={(key) => change(i, { key })} />
          {LANGS.map((l) => <Field key={l} label={`${t('name')} (${l})`} value={c.names[l] ?? ''} onChange={(v) => change(i, { names: { ...c.names, [l]: v } })} />)}
          <Select label={t('kind')} value={c.kind} onChange={(kind) => change(i, { kind })} options={opts(KINDS, 'kinds')} />
          <Select label={t('calc')} value={c.calc} onChange={(x) => change(i, { calc: x })} options={opts(CALCS, 'calcs')} />
          {['hours', 'percent_of', 'slab'].includes(c.calc) && <Field label={t('ref')} value={c.ref} onChange={(ref) => change(i, { ref })} />}
          {['hours', 'per_day', 'percent_of'].includes(c.calc) && <Field label={t('rate')} value={c.rate} onChange={(rate) => change(i, { rate })} />}
          {c.calc === 'fixed' && <Field label={t('amount')} value={c.amount} onChange={(amount) => change(i, { amount })} />}
          {c.calc === 'slab' && <Field label={t('slabs')} value={c.slabs} onChange={(slabs) => change(i, { slabs })} />}
          {c.calc === 'formula' && <Field label={t('formula')} value={c.formula} onChange={(formula) => change(i, { formula })} />}
          <Field label={t('min')} value={c.min} onChange={(min) => change(i, { min })} />
          <Field label={t('max')} value={c.max} onChange={(max) => change(i, { max })} />
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={c.taxable} onChange={(e) => change(i, { taxable: e.target.checked })} />{t('taxable')}</label>
          <button type="button" className={button} onClick={() => setList(list.filter((_, n) => n !== i))}>{t('remove')}</button>
        </fieldset>
      ))}
      <button type="button" className={button} onClick={() => setList([...list, blank()])}>{t('addComponent')}</button>
      <Select label={t('standard.add')} value="" onChange={addStandard}
        options={[['', t('choose')], ...(Object.keys(STANDARD) as StandardKey[]).filter((k) => !list.some((c) => c.key === k)).map((k): [string, string] => [k, shipped(k)])]} />
      {canEdit && (
        <>
          <h2 className="font-bold">{t('preview')}</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            <Select label={t('payType')} value={sample.payType} onChange={(payType) => setSample({ ...sample, payType })} options={opts(['hourly', 'daily', 'monthly'], 'payTypes')} />
            {(['baseRate', 'payableDays', 'periodDays', 'hoursPerDay', 'overtime'] as const).map((k) => <Field key={k} label={t(k)} value={sample[k]} onChange={(v) => setSample({ ...sample, [k]: v })} />)}
          </div>
          <button type="button" className={button} disabled={calc.isPending} onClick={() => calc.mutate()}>{t('calculate')}</button>
          <Failure error={calc.error} />
          {calc.data && <ul className="rounded-md border p-3">{calc.data.steps.map((s) => <li key={s.key}>{s.key}: {s.amount}</li>)}<li className="font-bold">{t('gross')}: {calc.data.gross} · {t('deductions')}: {calc.data.deductions} · {t('net')}: {calc.data.net}</li></ul>}
          <Field label={t('effectiveFrom')} type="date" value={from} onChange={setFrom} />
          <Failure error={save.error} />
          {save.isSuccess && <p role="status">{t('saved')}</p>}
          <button type="button" className={button} disabled={save.isPending || !from} onClick={() => save.mutate()}>{t('saveVersion')}</button>
        </>
      )}
    </div>
  );
}
