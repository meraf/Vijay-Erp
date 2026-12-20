'use client';

import { Plus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, IconButton, Input } from '@/components/ui';
import { cn } from '@/lib/cn';
import { cellTone, type CellState, type GridSample, type LiveGrid } from '../lib/screen-logic';
import { MAX_SAMPLES, PARAM_GROUPS, type FrozenParam } from '../lib/types';
import { LimitText } from './QcShared';
import { useQcName } from './use-qc';

const box: Record<CellState, string> = {
  empty: 'border-border bg-background',
  invalid: 'border-warning bg-warning-soft',
  pass: 'border-success bg-success-soft',
  fail: 'border-danger bg-danger-soft',
  reported: 'border-border bg-muted',
};

function Cell({ param, sampleNo, raw, state, readOnly, onChange }: { param: FrozenParam; sampleNo: number; raw: string; state: CellState; readOnly: boolean; onChange: (value: string) => void }) {
  const t = useTranslations('qc.grid');
  const name = useQcName();
  const label = t('cellLabel', { parameter: name(param), sample: sampleNo });
  const verdict = state === 'empty' ? null : t(`state.${state}` as 'state.pass');
  const common = cn('min-h-11 w-full rounded-lg border-2 px-3 text-base tabular-nums', box[state]);
  let control;
  if (param.valueType === 'computed') {
    control = <div role="status" aria-label={label} className={cn(common, 'flex items-center text-muted-foreground')}>{raw || t('computedEmpty')}</div>;
  } else if (param.valueType === 'pass_fail') {
    control = (
      <div role="group" aria-label={label} className="grid grid-cols-2 gap-2">
        {(['pass', 'fail'] as const).map((v) => (
          <Button key={v} type="button" size="lg" variant={raw.toLowerCase() === v ? (v === 'pass' ? 'primary' : 'danger') : 'outline'} aria-pressed={raw.toLowerCase() === v} disabled={readOnly}
            onClick={() => onChange(raw.toLowerCase() === v ? '' : v)}>{t(`state.${v}`)}</Button>
        ))}
      </div>
    );
  } else {
    control = (
      <Input value={raw} readOnly={readOnly} aria-label={label} aria-invalid={state === 'invalid'} maxLength={60} inputMode={param.valueType === 'numeric' ? 'decimal' : 'text'} autoComplete="off"
        className={common} onChange={(e) => onChange(e.target.value)} />
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs font-medium text-muted-foreground">{t('sample', { n: sampleNo })}</span>
      {control}
      <span className="min-h-4 text-xs font-medium" aria-live="polite">{state === 'invalid' ? t('state.invalid') : verdict && param.valueType !== 'pass_fail' ? verdict : ''}</span>
    </div>
  );
}

/**
 * Values grid: one card per parameter (grouped chemical, mechanical, ...), one cell per sample. Cells turn green or red as the value is typed
 * (colour plus a word, never colour alone); computed parameters fill in by themselves. Stacks to a single column on phones.
 */
export function InspectionGrid({ params, samples, live, readOnly, onChange }: {
  params: readonly FrozenParam[]; samples: readonly GridSample[]; live: LiveGrid; readOnly: boolean; onChange?: (samples: GridSample[]) => void;
}) {
  const t = useTranslations('qc.grid');
  const tg = useTranslations('quality.group');
  const name = useQcName();
  const sorted = [...params].sort((a, b) => a.sort - b.sort);
  const set = (sampleNo: number, key: string, value: string) => onChange?.(samples.map((s) => (s.sampleNo === sampleNo ? { ...s, values: { ...s.values, [key]: value } } : s)));
  const add = () => {
    const used = new Set(samples.map((s) => s.sampleNo));
    let n = 1;
    while (used.has(n) && n <= MAX_SAMPLES) n++;
    if (n <= MAX_SAMPLES) onChange?.([...samples, { sampleNo: n, values: {} }].sort((a, b) => a.sampleNo - b.sampleNo));
  };
  return (
    <div className="flex flex-col gap-5">
      {PARAM_GROUPS.map((g) => {
        const list = sorted.filter((p) => p.group === g);
        if (list.length === 0) return null;
        return (
          <section key={g} aria-label={tg(g)} className="flex flex-col gap-3">
            <h3 className="text-base font-semibold">{tg(g)}</h3>
            {list.map((p) => (
              <div key={p.key} className="rounded-xl border border-border p-3">
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <span className="break-words font-medium">{name(p)}{p.unit ? <span className="text-muted-foreground"> ({p.unit})</span> : null}</span>
                  <span className="text-sm text-muted-foreground"><LimitText p={p} /></span>
                </div>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3">
                  {samples.map((s) => {
                    const cell = live.samples[s.sampleNo]?.cells[p.key] ?? { raw: '', state: 'empty' as CellState };
                    return <Cell key={s.sampleNo} param={p} sampleNo={s.sampleNo} raw={p.valueType === 'computed' ? cell.raw : s.values[p.key] ?? ''} state={cell.state} readOnly={readOnly} onChange={(v) => set(s.sampleNo, p.key, v)} />;
                  })}
                </div>
              </div>
            ))}
          </section>
        );
      })}
      {!readOnly ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="lg" disabled={samples.length >= MAX_SAMPLES} onClick={add}><Plus aria-hidden="true" className="size-5" />{t('addSample')}</Button>
          {samples.length > 1 ? samples.map((s) => (
            <span key={s.sampleNo} className="inline-flex items-center gap-1 rounded-full border border-border ps-3">
              <span className="text-sm">{t('sample', { n: s.sampleNo })}</span>
              <IconButton label={t('removeSample', { n: s.sampleNo })} onClick={() => onChange?.(samples.filter((x) => x.sampleNo !== s.sampleNo))} icon={<X aria-hidden="true" className="size-4" />} />
            </span>
          )) : null}
        </div>
      ) : null}
    </div>
  );
}

export { cellTone };
