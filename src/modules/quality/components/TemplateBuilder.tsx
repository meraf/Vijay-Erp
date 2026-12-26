'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, IconButton, Input, Select, Textarea, TranslatableInput, cleanNames, toast } from '@/components/ui';
import { ItemPicker, useItems } from '@/modules/inventory/components/pickers';
import type { Names } from '@/modules/masterdata/lib/names';
import { comparisonsFor, formulaProblem, lineError, linesPayload, moveItem, newLine, type LineDraft } from '../lib/screen-logic';
import { COMPARISONS, type ParameterRow, type TemplateRow, type TemplateVersionRow } from '../lib/types';
import { ParameterDialog } from './ParameterDialog';
import { postTemplate, postTemplateVersion, qcKeys, fetchQualitySettings } from './qc-client';
import { fe, useQcError, useQcName } from './use-qc';

let counter = 0;
const lineKey = () => `l${++counter}`;
const fromVersion = (v: TemplateVersionRow | undefined): LineDraft[] =>
  (v?.parameters ?? []).map((p) => ({ key: lineKey(), parameterId: p.parameterId, comparison: p.comparison, limitMin: p.limitMin ?? '', limitMax: p.limitMax ?? '', expectedText: p.expectedText ?? '' }));

/**
 * Template builder: product, standard text and one line per parameter with its limits. Saving a template that already exists adds a new
 * version (old inspections keep the version they used). Computed lines show whether their formula can be evaluated with the other lines.
 */
export function TemplateBuilder({ open, onOpenChange, template, latest, parameters }: {
  open: boolean; onOpenChange: (open: boolean) => void; template?: TemplateRow; latest?: TemplateVersionRow; parameters: readonly ParameterRow[];
}) {
  const t = useTranslations('qc.builder');
  const tc = useTranslations('quality.comparison');
  const qc = useQueryClient();
  const err = useQcError();
  const name = useQcName();
  const { items } = useItems(['finished_product']);
  const editing = Boolean(template);
  const [names, setNames] = useState<Names>(template?.names ?? { en: '' });
  const [itemId, setItemId] = useState(template?.itemId ?? '');
  // A new template starts from the plant's default standard text until the person types their own.
  const settings = useQuery({ queryKey: qcKeys.settings, queryFn: fetchQualitySettings, staleTime: 60_000, enabled: !editing });
  const [typedStandard, setStandardText] = useState<string | null>(latest?.standardText ?? null);
  const standardText = typedStandard ?? settings.data?.defaultStandardText ?? '';
  const [lines, setLines] = useState<LineDraft[]>(() => fromVersion(latest));
  const [adding, setAdding] = useState(false);
  const [tried, setTried] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const byId = useMemo(() => new Map(parameters.map((p) => [p.id, p])), [parameters]);
  const used = new Set(lines.map((l) => l.parameterId));
  const free = parameters.filter((p) => !used.has(p.id));
  const typedKeys = lines.map((l) => byId.get(l.parameterId)).filter((p): p is ParameterRow => Boolean(p) && p!.valueType !== 'computed').map((p) => p.key);

  const lineProblem = (l: LineDraft): string | null => {
    const p = byId.get(l.parameterId);
    if (!p) return 'parameter_required';
    if (p.valueType === 'computed' && p.formula) { const f = formulaProblem(p.formula, typedKeys); if (f) return 'formula_inputs'; }
    return lineError(p.valueType, l);
  };
  const problems = {
    name: names.en?.trim() ? null : 'name_required',
    item: editing || itemId ? null : 'product_required',
    standard: standardText.trim() ? null : 'standard_required',
    lines: lines.length === 0 ? 'lines_required' : null,
  };
  const anyLineBad = lines.some((l) => lineProblem(l));

  const save = useMutation({
    mutationFn: () => {
      const body = { standardText: standardText.trim(), lines: linesPayload(lines) };
      return editing ? postTemplateVersion(template!.id, body) : postTemplate({ ...body, names: cleanNames(names), itemId });
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: qcKeys.all }); toast({ title: t(editing ? 'savedVersion' : 'created'), tone: 'success' }); onOpenChange(false); },
    onError: (e) => setFormError(err.text(e)),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    setFormError(null);
    if (problems.name || problems.item || problems.standard || problems.lines || anyLineBad) return;
    save.mutate();
  }
  const show = (code: string | null) => (tried ? fe(code) : undefined);
  const patch = (key: string, p: Partial<LineDraft>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl">
        <form onSubmit={submit} noValidate>
          <DialogHeader><DialogTitle>{t(editing ? 'editTitle' : 'newTitle')}</DialogTitle><DialogDescription>{t(editing ? 'editDescription' : 'description')}</DialogDescription></DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            {editing ? <p className="break-words font-medium">{name(template!)}</p> : (
              <FormField label={t('names')} required error={show(problems.name)}><TranslatableInput value={names} invalid={tried && Boolean(problems.name)} onChange={setNames} /></FormField>
            )}
            {editing ? null : (
              <FormField label={t('product')} required error={show(problems.item)}><ItemPicker value={itemId} items={items} invalid={tried && Boolean(problems.item)} onChange={(i) => setItemId(i?.id ?? '')} /></FormField>
            )}
            <FormField label={t('standard')} hint={t('standardHint')} required error={show(problems.standard)}>
              <Textarea value={standardText} rows={2} maxLength={500} invalid={tried && Boolean(problems.standard)} onChange={(e) => setStandardText(e.target.value)} />
            </FormField>

            <section aria-labelledby="qc-lines" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="qc-lines" className="text-base font-semibold">{t('lines')}</h3>
                <Button type="button" variant="outline" size="md" onClick={() => setAdding(true)}><Plus aria-hidden="true" className="size-4" />{t('newParameter')}</Button>
              </div>
              {tried && problems.lines ? <p role="alert" className="text-sm text-danger">{t('linesRequired')}</p> : null}
              {lines.map((l, index) => {
                const p = byId.get(l.parameterId);
                const problem = tried ? lineProblem(l) : null;
                const kind = p?.valueType ?? 'numeric';
                const textual = kind === 'text' || kind === 'pass_fail';
                const needMin = l.comparison === 'min' || l.comparison === 'range' || (l.comparison === 'equals' && !textual);
                const needMax = l.comparison === 'max' || l.comparison === 'range';
                const formulaBad = p?.valueType === 'computed' && p.formula ? formulaProblem(p.formula, typedKeys) : null;
                return (
                  <div key={l.key} className="rounded-xl border border-border p-3">
                    <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                      <FormField label={t('parameter')}>
                        <Select value={l.parameterId} aria-label={t('parameter')}
                          onValueChange={(v) => { const np = byId.get(v); patch(l.key, { ...newLine(l.key, { parameterId: v, valueType: np?.valueType ?? 'numeric' }), key: l.key }); }}
                          options={[...(p ? [p] : []), ...free].map((x) => ({ value: x.id, label: `${name(x)} (${x.key})${x.unit ? ` · ${x.unit}` : ''}` }))} />
                      </FormField>
                      <FormField label={t('comparison')}>
                        <Select value={l.comparison} aria-label={t('comparison')} onValueChange={(v) => patch(l.key, { comparison: v as LineDraft['comparison'] })}
                          options={comparisonsFor(kind).filter((c) => COMPARISONS.includes(c)).map((c) => ({ value: c, label: tc(c) }))} />
                      </FormField>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {needMin ? <FormField label={l.comparison === 'range' ? t('limitMin') : l.comparison === 'equals' ? t('limitEquals') : t('limitMinOnly')}><Input inputMode="decimal" value={l.limitMin} className="min-h-11" maxLength={20} onChange={(e) => patch(l.key, { limitMin: e.target.value })} /></FormField> : null}
                      {needMax ? <FormField label={l.comparison === 'range' ? t('limitMax') : t('limitMaxOnly')}><Input inputMode="decimal" value={l.limitMax} className="min-h-11" maxLength={20} onChange={(e) => patch(l.key, { limitMax: e.target.value })} /></FormField> : null}
                      {textual && l.comparison === 'equals' ? <FormField label={t('expected')}><Input value={l.expectedText} className="min-h-11" maxLength={120} onChange={(e) => patch(l.key, { expectedText: e.target.value })} /></FormField> : null}
                    </div>
                    {p?.valueType === 'computed' && p.formula ? (
                      <p className={`mt-2 break-words text-sm ${formulaBad ? 'text-danger' : 'text-muted-foreground'}`}>
                        <span className="font-mono">{p.formula}</span> · {formulaBad ? t('formulaInputsMissing') : t('formulaInputsOk')}
                      </p>
                    ) : null}
                    {problem ? <p role="alert" className="mt-2 text-sm text-danger">{t(`errors.${problem}` as 'errors.limit_missing')}</p> : null}
                    <div className="mt-2 flex justify-end gap-1">
                      <IconButton label={t('moveUp')} disabled={index === 0} onClick={() => setLines((ls) => moveItem(ls, index, index - 1))} icon={<ArrowUp aria-hidden="true" className="size-5" />} />
                      <IconButton label={t('moveDown')} disabled={index === lines.length - 1} onClick={() => setLines((ls) => moveItem(ls, index, index + 1))} icon={<ArrowDown aria-hidden="true" className="size-5" />} />
                      <IconButton label={t('remove')} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} icon={<Trash2 aria-hidden="true" className="size-5" />} />
                    </div>
                  </div>
                );
              })}
              {free.length > 0 ? (
                <Button type="button" variant="outline" size="lg" onClick={() => { const p = free[0]!; setLines((ls) => [...ls, newLine(lineKey(), { parameterId: p.id, valueType: p.valueType })]); }}>
                  <Plus aria-hidden="true" className="size-5" />{t('addLine')}
                </Button>
              ) : <p className="text-sm text-muted-foreground">{t('noFreeParameters')}</p>}
            </section>
            {formError ? <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-sm">{formError}</p> : null}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>{t('cancel')}</Button>
            <Button type="submit" size="lg" loading={save.isPending}>{t(editing ? 'saveVersion' : 'save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
      {adding ? <ParameterDialog open={adding} onOpenChange={setAdding} all={parameters} /> : null}
    </Dialog>
  );
}
