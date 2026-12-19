'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, Undo2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, FormField, Input, PageHeader, Select, Skeleton, toast } from '@/components/ui';
import { ApiError } from '@/lib/api/client';
import { allows, useSessionUser } from '@/modules/auth/client';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';
import { checkFormat, normalizeFormat, previewFormat, RESET_POLICIES, sameFormat, TEMPLATE_TOKENS, type NumberFormatInput, type NumberFormatRow } from '../lib/formats';
import { fetchNumbering, numberingKey, saveFormat, type NumberingState } from './numbering-client';

const toInput = (r: NumberFormatRow): NumberFormatInput => ({ prefix: r.prefix, template: r.template, reset: r.reset });

function FormatCard({ row, timeZone, canManage }: { row: NumberFormatRow; timeZone: string; canManage: boolean }) {
  const t = useTranslations('numbering');
  const all = useTranslations();
  const client = useQueryClient();
  const errorText = useApiErrorText();
  const [draft, setDraft] = useState<NumberFormatInput>(toInput(row));
  const [busy, setBusy] = useState(false);
  const saved = toInput(row);
  const dirty = !sameFormat(normalizeFormat(draft), saved);
  const problem = checkFormat(draft);
  const now = new Date();
  const preview = problem ? null : previewFormat(normalizeFormat(draft), 1, now, timeZone);
  const set = (patch: Partial<NumberFormatInput>) => setDraft((d) => ({ ...d, ...patch }));

  const save = async () => {
    if (problem) { toast({ tone: 'danger', title: t(`errors.${problem}` as never) }); return; }
    setBusy(true);
    try {
      const result = await saveFormat(row.key, normalizeFormat(draft));
      client.setQueryData<NumberingState>(numberingKey, (old) => old && { ...old, formats: old.formats.map((f) => (f.key === result.key ? result : f)) });
      setDraft(toInput(result));
      toast({ tone: 'success', title: t('toast.saved', { name: t(`keys.${row.key}.name` as never) }) });
    } catch (error) {
      const key = error instanceof ApiError ? `numbering.errors.${error.code}` : '';
      toast({ tone: 'danger', title: key && all.has(key as never) ? all(key as never) : errorText(error).message });
    } finally { setBusy(false); }
  };

  return (
    <Card className="min-w-0">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle as="h2" className="break-words">{t(`keys.${row.key}.name` as never)}</CardTitle>
          {dirty ? <Badge tone="warning">{t('unsaved')}</Badge> : null}
        </div>
        <CardDescription>{t(`keys.${row.key}.hint` as never)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={t('fields.prefix')} hint={t('fields.prefixHint')}>
            <Input value={draft.prefix} maxLength={12} disabled={!canManage || busy} onChange={(e) => set({ prefix: e.target.value.toUpperCase() })} autoCapitalize="characters" autoComplete="off" />
          </FormField>
          <FormField label={t('fields.reset')} hint={t('fields.resetHint')}>
            <Select value={draft.reset} disabled={!canManage || busy} onValueChange={(v) => set({ reset: v as NumberFormatInput['reset'] })} options={RESET_POLICIES.map((p) => ({ value: p, label: t(`reset.${p}` as never) }))} />
          </FormField>
        </div>
        <FormField label={t('fields.template')} hint={t('fields.templateHint')} error={problem ? `numbering.errors.${problem}` : null}>
          <Input value={draft.template} maxLength={60} disabled={!canManage || busy} invalid={Boolean(problem)} onChange={(e) => set({ template: e.target.value })} spellCheck={false} autoComplete="off" className="font-mono" />
        </FormField>
        {canManage ? (
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('tokens.label')}>
            {TEMPLATE_TOKENS.map((token) => (
              <Button key={token} type="button" size="sm" variant="secondary" disabled={busy} onClick={() => set({ template: `${draft.template}${token}` })} className="font-mono">{token}</Button>
            ))}
          </div>
        ) : null}
        <div className="grid gap-3 rounded-lg border border-border bg-muted p-3 sm:grid-cols-2" aria-live="polite">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">{t('preview.example')}</p>
            <p className="break-all font-mono text-lg font-semibold">{preview ?? t('preview.invalid')}</p>
          </div>
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">{t('preview.next')}</p>
            <p className="break-all font-mono text-lg font-semibold">{row.nextNumber}</p>
          </div>
        </div>
        {dirty && row.used ? <p role="note" className="text-sm text-muted-foreground">{t('warnUsed')}</p> : null}
        {canManage ? (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void save()} disabled={!dirty || Boolean(problem)} loading={busy}><Save className="size-5" aria-hidden="true" />{t('save')}</Button>
            <Button variant="secondary" onClick={() => setDraft(saved)} disabled={!dirty || busy}><Undo2 className="size-5" aria-hidden="true" />{t('revert')}</Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** Editor of the ten document number formats with a live preview. Saving needs `settings.manage`. */
export function NumberingScreen() {
  const t = useTranslations('numbering');
  const user = useSessionUser();
  const canManage = allows(user, { permission: 'settings.manage' });
  const query = useQuery({ queryKey: numberingKey, queryFn: fetchNumbering });
  const header = <PageHeader title={t('title')} description={t('description')} />;
  if (query.isPending) return <div className="flex flex-col gap-4">{header}<Skeleton className="h-64 w-full" /><Skeleton className="h-64 w-full" /></div>;
  if (query.isError) return <div className="flex flex-col gap-4">{header}<EmptyState title={t('loadError')} action={<Button onClick={() => void query.refetch()}>{t('retry')}</Button>} /></div>;
  return (
    <div className="flex flex-col gap-4">
      {header}
      {!canManage ? <p role="status" className="rounded-lg border border-border bg-muted px-4 py-3 text-sm">{t('readOnly')}</p> : null}
      <div className="grid gap-4 xl:grid-cols-2">
        {query.data.formats.map((row) => <FormatCard key={`${row.key}:${row.prefix}:${row.template}:${row.reset}`} row={row} timeZone={query.data.timeZone} canManage={canManage} />)}
      </div>
    </div>
  );
}
